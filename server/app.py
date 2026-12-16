"""Study Desk on your own computer: python server/app.py

A small web server that only this computer can reach. It serves the app and gives it what claude.ai gave it before:
a database (SQLite, one file) and a store for PDFs and pictures (a folder). See docs/plateforme.md for the contract.
Only the Python standard library is used: nothing to install.

Options: --port N (default 8765), --data FOLDER (default: see data_dir()), --no-browser.
Safety: listens on 127.0.0.1 only; every request must carry the cookie given for the secret link opened at start,
and come with the right Host (and Origin, when the browser sends one). Without that, any web page open in the
browser could read the data."""
import argparse, http.cookies, http.server, importlib.util, json, os, queue, re, secrets, socket, sqlite3, sys, threading, time, urllib.parse, webbrowser

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC = ('index.html', 'css/', 'js/', 'vendor/')  # what the browser may load; never dev/, server/ or the data
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'}
ASSET_TYPES = {'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'}  # the same list as js/lib/backup.js
MAX_DOC = 256 * 1024  # the limit the app was written for on claude.ai
MAX_ASSET = 200 * 1024 * 1024
CSP = ("default-src 'self'; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; "
       "connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
COOKIE = 'sd_session'
MAX_PROMPT = 32 * 1024 * 1024  # a prompt with up to 20 page pictures


def _load(name):
    """A module next to this file. Imported by path, so the server also starts with python -I."""
    spec = importlib.util.spec_from_file_location(name, os.path.join(os.path.dirname(os.path.abspath(__file__)), name + '.py'))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


ai_module = _load('ai')


def data_dir():
    """Where the data lives: STUDY_DESK_DATA if set, else the usual place for app data on this system."""
    if os.environ.get('STUDY_DESK_DATA'): return os.environ['STUDY_DESK_DATA']
    if os.name == 'nt': return os.path.join(os.environ.get('APPDATA') or os.path.expanduser('~'), 'StudyDesk')
    if sys.platform == 'darwin': return os.path.expanduser('~/Library/Application Support/StudyDesk')
    return os.path.join(os.environ.get('XDG_DATA_HOME') or os.path.expanduser('~/.local/share'), 'study-desk')


class ApiError(Exception):
    def __init__(self, code, status=400): super().__init__(code); self.code, self.status = code, status


class Store:
    """Documents in SQLite (one row per path such as "cards/k-001") and files in a folder."""
    def __init__(self, folder):
        self.folder, self.files = folder, os.path.join(folder, 'files')
        os.makedirs(self.files, exist_ok=True)
        self.lock = threading.Lock()
        self.sql = sqlite3.connect(os.path.join(folder, 'study-desk.sqlite3'), check_same_thread=False, isolation_level=None)
        self.sql.execute('PRAGMA journal_mode=WAL')
        self.sql.execute('PRAGMA synchronous=FULL')
        self.sql.execute('CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, parent TEXT NOT NULL, data TEXT NOT NULL)')
        self.sql.execute('CREATE INDEX IF NOT EXISTS docs_parent ON docs (parent)')
        self.sql.execute('CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, type TEXT NOT NULL, bytes INTEGER NOT NULL)')

    @staticmethod
    def check(path, doc=True):
        """A path is collection/id(/collection/id…): an even number of parts for a document, odd for a collection."""
        parts = path.split('/')
        if not path or len(parts) > 6 or any(not re.fullmatch(r'[\w\-.~:@+]{1,180}', p) or set(p) == {'.'} for p in parts) or (len(parts) % 2 == 0) != doc:
            raise ApiError('invalid_argument')
        return path.rsplit('/', 1)[0] if doc else path

    def collection(self, name):
        self.check(name, doc=False)
        with self.lock: rows = self.sql.execute('SELECT path, data FROM docs WHERE parent=? ORDER BY path', (name,)).fetchall()
        return [{'id': p.rsplit('/', 1)[1], 'data': json.loads(d)} for p, d in rows]

    def get(self, path):
        self.check(path)
        with self.lock: row = self.sql.execute('SELECT data FROM docs WHERE path=?', (path,)).fetchone()
        return json.loads(row[0]) if row else None

    def set(self, path, value):
        parent = self.check(path)
        if not isinstance(value, dict): raise ApiError('invalid_argument')
        text = json.dumps(value, ensure_ascii=False, separators=(',', ':'))
        if len(text.encode()) > MAX_DOC: raise ApiError('invalid_argument')
        with self.lock: self.sql.execute('INSERT INTO docs (path, parent, data) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET data=excluded.data', (path, parent, text))
        return parent

    def update(self, path, fields):
        parent = self.check(path)
        if not isinstance(fields, dict): raise ApiError('invalid_argument')
        with self.lock:
            self.sql.execute('BEGIN IMMEDIATE')
            try:
                row = self.sql.execute('SELECT data FROM docs WHERE path=?', (path,)).fetchone()
                if not row: raise ApiError('not_found', 404)
                text = json.dumps({**json.loads(row[0]), **fields}, ensure_ascii=False, separators=(',', ':'))
                if len(text.encode()) > MAX_DOC: raise ApiError('invalid_argument')
                self.sql.execute('UPDATE docs SET data=? WHERE path=?', (text, path))
                self.sql.execute('COMMIT')
            except BaseException:
                self.sql.execute('ROLLBACK'); raise
        return parent

    def delete(self, path):
        parent = self.check(path)
        with self.lock: self.sql.execute('DELETE FROM docs WHERE path=?', (path,))
        return parent

    # ---------- files ----------
    def file(self, i): return os.path.join(self.files, i)

    def upload(self, body, kind):
        if kind not in ASSET_TYPES: raise ApiError('unsupported_type')
        i = secrets.token_hex(16)
        tmp = self.file(i + '.part')
        with open(tmp, 'wb') as f: f.write(body); f.flush(); os.fsync(f.fileno())
        os.replace(tmp, self.file(i))
        with self.lock: self.sql.execute('INSERT INTO assets (id, type, bytes) VALUES (?, ?, ?)', (i, kind, len(body)))
        return i

    def assets(self):
        with self.lock: return [{'id': i, 'type': t, 'bytes': b} for i, t, b in self.sql.execute('SELECT id, type, bytes FROM assets ORDER BY id')]

    def asset(self, i):
        if not re.fullmatch(r'\w{1,64}', i): return None
        with self.lock: row = self.sql.execute('SELECT type FROM assets WHERE id=?', (i,)).fetchone()
        return (row[0], self.file(i)) if row and os.path.exists(self.file(i)) else None

    def remove(self, i):
        if not re.fullmatch(r'\w{1,64}', i): raise ApiError('invalid_argument')
        with self.lock: self.sql.execute('DELETE FROM assets WHERE id=?', (i,))
        try: os.remove(self.file(i))
        except FileNotFoundError: pass


class Hub:
    """Tells every open window which collection changed, so a second tab stays up to date."""
    def __init__(self): self.subs = set()
    def join(self):
        q = queue.Queue(); self.subs.add(q); return q
    def leave(self, q): self.subs.discard(q)
    def send(self, collection, client):
        for q in list(self.subs): q.put({'c': collection, 'from': client})


def make_handler(store, hub, token, port, ai):
    hosts = {f'127.0.0.1:{port}', f'localhost:{port}'}
    origins = {'http://' + h for h in hosts}

    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        server_version = 'StudyDesk'
        sys_version = ''

        def log_message(self, *a): pass  # nothing about the data goes into a log

        # ---------- answers ----------
        def send(self, status, body=b'', kind='application/json', headers=()):
            self.send_response(status)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Content-Security-Policy', CSP)
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
            self.send_header('Cache-Control', 'no-store')
            for k, v in headers: self.send_header(k, v)
            self.end_headers()
            if self.command != 'HEAD': self.wfile.write(body)

        def json(self, value, status=200): self.send(status, json.dumps(value, ensure_ascii=False).encode())
        def error(self, code, status=400): self.json({'code': code}, status)

        def page(self, status, text):
            self.send(status, f'<!doctype html><meta charset="utf-8"><title>Study Desk</title><p style="font:16px sans-serif;margin:2em">{text}</p>'.encode(), 'text/html; charset=utf-8')

        # ---------- who is asking ----------
        def refused(self):
            """Why this request may not go on, or None. Host stops DNS rebinding; Origin and Sec-Fetch-Site stop other sites."""
            if self.headers.get('Host') not in hosts: return 'Wrong address.'
            origin = self.headers.get('Origin')
            if origin and origin not in origins: return 'Not allowed from another site.'
            if self.headers.get('Sec-Fetch-Site') not in (None, 'same-origin', 'none'): return 'Not allowed from another site.'
            jar = http.cookies.SimpleCookie(self.headers.get('Cookie') or '')
            if COOKIE in jar and secrets.compare_digest(jar[COOKIE].value, token): return None
            return 'Study Desk can only be opened from its launcher (python server/app.py, or “Study Desk.bat” on Windows).'

        def body(self):
            n = int(self.headers.get('Content-Length') or 0)
            if n > MAX_ASSET: raise ApiError('too_large', 413)
            return self.rfile.read(n) if n else b''

        def route(self):
            url = urllib.parse.urlsplit(self.path)
            q = dict(urllib.parse.parse_qsl(url.query))
            if url.path == '/open' and self.command == 'GET':
                # The secret link opened at start: trade it for a cookie, then forget it from the address bar.
                if self.headers.get('Host') not in hosts: return self.page(403, 'Wrong address.')
                if not secrets.compare_digest(q.get('t', ''), token): return self.page(403, 'This link is out of date. Start Study Desk again to get a new one.')
                return self.send(303, headers=(('Location', '/'), ('Set-Cookie', f'{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict')))
            why = self.refused()
            if why: return self.error('forbidden', 403) if url.path.startswith('/api/') else self.page(403, why)
            try:
                if url.path.startswith('/api/'): return self.api(url.path[5:], q)
                if url.path.startswith('/_blob/'): return self.blob(urllib.parse.unquote(url.path[7:]))
                if self.command in ('GET', 'HEAD'): return self.static(url.path)
                self.error('not_found', 404)
            except ApiError as e:
                self.error(e.code, e.status)

        do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = lambda self: self.route()

        # ---------- the app's files ----------
        def static(self, path):
            full = os.path.realpath(os.path.join(APP, urllib.parse.unquote(path).lstrip('/') or 'index.html'))
            rel = os.path.relpath(full, APP).replace(os.sep, '/')
            if not full.startswith(APP + os.sep) or not rel.startswith(STATIC) or not os.path.isfile(full): return self.page(404, 'Not found.')
            with open(full, 'rb') as f: self.send(200, f.read(), TYPES.get(os.path.splitext(full)[1].lower(), 'application/octet-stream'))

        def blob(self, i):
            a = store.asset(i)
            if not a: return self.send(404, b'', 'text/plain')
            with open(a[1], 'rb') as f: data = f.read()
            # A stored picture may be an SVG from someone else's deck: it must never run as a page of this site.
            self.send(200, data, a[0], (('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'"),))

        # ---------- the services: db, assets, events ----------
        def api(self, name, q):
            m, client = self.command, self.headers.get('X-Client', '')
            if m != 'GET' and self.headers.get('X-Requested-With') != 'StudyDesk': raise ApiError('forbidden', 403)
            if name == 'collection' and m == 'GET': return self.json({'docs': store.collection(q.get('c', ''))})
            if name == 'doc':
                p = q.get('p', '')
                if m == 'GET': d = store.get(p); return self.json({'exists': d is not None, 'data': d})
                if m in ('PUT', 'PATCH'):
                    try: value = json.loads(self.body() or b'null')
                    except ValueError: raise ApiError('invalid_argument')
                    parent = store.set(p, value) if m == 'PUT' else store.update(p, value)
                elif m == 'DELETE': parent = store.delete(p)
                else: raise ApiError('not_found', 404)
                hub.send(parent, client)
                return self.json({'ok': True})
            if name == 'assets' and m == 'GET': return self.json({'assets': store.assets()})
            if name == 'assets' and m == 'POST':
                return self.json({'id': store.upload(self.body(), (self.headers.get('Content-Type') or '').split(';')[0].strip().lower())})
            if name.startswith('assets/') and m == 'DELETE': store.remove(name[7:]); return self.json({'deleted': True})
            if name == 'events' and m == 'GET': return self.events()
            if name == 'ai' and m == 'GET': return self.json(ai.describe())
            if name.startswith('ai/') and name.count('/') == 1 and m == 'PATCH':
                try: return self.json(ai.change(name[3:], json.loads(self.body() or b'null')))
                except (ValueError, ai_module.AiError): raise ApiError('invalid_argument')
            if name == 'models' and m == 'GET':
                try: return self.json(ai.models(q.get('s', '')))
                except ai_module.AiError as e: raise ApiError(e.code)
            if name == 'ask' and m == 'POST': return self.ask(q.get('s', ''))
            raise ApiError('not_found', 404)

        def ask(self, service):
            """Streams one answer as lines of JSON: {"text": so far}…, then {"done": true, "text", "truncated"} or {"error": code}.
            An empty line every second shows the page is still there: once it is gone, the request is stopped."""
            n = int(self.headers.get('Content-Length') or 0)
            if n > MAX_PROMPT: raise ApiError('prompt_too_large', 413)
            try:
                o = json.loads(self.rfile.read(n) or b'null')
                prompt, images = o['prompt'], o.get('images') or []
            except (ValueError, KeyError, TypeError):
                raise ApiError('invalid_argument')
            self.send_response(200)
            for k, v in (('Content-Type', 'application/x-ndjson; charset=utf-8'), ('Cache-Control', 'no-store'), ('X-Content-Type-Options', 'nosniff'), ('Connection', 'close')):
                self.send_header(k, v)
            self.end_headers()
            self.close_connection = True
            lock, gone, last = threading.Lock(), threading.Event(), [0.0, '']

            def line(value):
                if gone.is_set(): return
                try:
                    with lock: self.wfile.write(json.dumps(value, ensure_ascii=False).encode() + b'\n'); self.wfile.flush()
                except OSError: gone.set()

            def on_text(text):
                if time.monotonic() - last[0] > 0.3: last[0] = time.monotonic(); line({'text': text})

            def cancelled():
                if time.monotonic() - last[0] > 1: last[0] = time.monotonic(); line({})
                return gone.is_set()
            try:
                text, truncated = ai.ask(service, prompt, images, on_text, cancelled)
                line({'done': True, 'text': text, 'truncated': truncated})
            except ai_module.AiError as e:
                line({'error': e.code, 'detail': e.detail})

        def events(self):
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Connection', 'close')
            self.end_headers()
            self.close_connection = True
            q = hub.join()
            try:
                self.wfile.write(b': hello\n\n'); self.wfile.flush()
                while True:
                    try: e = q.get(timeout=20); self.wfile.write(b'data: ' + json.dumps(e).encode() + b'\n\n')
                    except queue.Empty: self.wfile.write(b': ping\n\n')
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError): pass
            finally: hub.leave(q)

    return Handler


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != 'nt'  # on Windows this would let a second program share the port; elsewhere it only allows a quick restart

    def handle_error(self, request, address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)): super().handle_error(request, address)


def running(folder):
    """The link of a copy that is already running with this data, if any."""
    try:
        with open(os.path.join(folder, 'server.json'), encoding='utf-8') as f: s = json.load(f)
        with socket.create_connection(('127.0.0.1', s['port']), timeout=1): return f"http://127.0.0.1:{s['port']}/open?t={s['token']}"
    except (OSError, ValueError, KeyError): return None


def serve(port=8765, folder=None, browser=True, ready=None):
    folder = folder or data_dir()
    os.makedirs(folder, exist_ok=True)
    link = running(folder)
    if link:
        print('Study Desk is already running. Opening it.')
        if browser: webbrowser.open(link)
        return
    token = secrets.token_urlsafe(32)
    store, hub = Store(folder), Hub()
    try: srv = Server(('127.0.0.1', port), make_handler(store, hub, token, port, ai_module.Ai(folder)))
    except OSError: sys.exit(f'Port {port} is used by another program. Close it, or start with --port 8766.')
    info = os.path.join(folder, 'server.json')
    with open(info, 'w', encoding='utf-8') as f: json.dump({'port': port, 'token': token, 'pid': os.getpid()}, f)
    try: os.chmod(info, 0o600)
    except OSError: pass
    link = f'http://127.0.0.1:{port}/open?t={token}'
    print(f'Study Desk is running. Your data: {folder}\nKeep this window open while you use it; close it to stop.', flush=True)
    if browser: threading.Timer(0.3, webbrowser.open, (link,)).start()
    if ready: ready(link)
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        srv.server_close()
        try: os.remove(info)
        except OSError: pass


if __name__ == '__main__':
    a = argparse.ArgumentParser(description='Study Desk on this computer')
    a.add_argument('--port', type=int, default=8765)
    a.add_argument('--data', help='folder for the database and files')
    a.add_argument('--no-browser', action='store_true')
    a.add_argument('--print-link', action='store_true', help='print the secret link (for tests)')
    o = a.parse_args()
    serve(o.port, o.data, not o.no_browser, (lambda link: print('LINK ' + link, flush=True)) if o.print_link else None)
