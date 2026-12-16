"""AI services of the local server (server/ai.py), with a pretend Claude Code (fake_claude.py) and pretend
Anthropic / OpenAI-style APIs: off until switched on, asks before the first send, runs safely, streams, stops,
keeps API keys out of the page and the settings, and explains errors."""
from harness import *
import subprocess, socket, re, http.client, http.server, shutil, stat, threading, time

def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
PORT = free()
DATA = tempfile.mkdtemp(prefix='study-desk-data-')
BIN = tempfile.mkdtemp(prefix='study-desk-bin-')
LOG = os.path.join(TMP, 'fake-claude.log')
SERVER = os.path.join(APP, 'server', 'app.py')
FAKE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fake_claude.py')

# A `claude` program on PATH that is the pretend one.
if os.name == 'nt':
    with open(os.path.join(BIN, 'claude.cmd'), 'w') as f: f.write(f'@"{sys.executable}" "{FAKE}" %*\r\n')
else:
    p = os.path.join(BIN, 'claude')
    with open(p, 'w') as f: f.write(f'#!/bin/sh\nexec "{sys.executable}" "{FAKE}" "$@"\n')
    os.chmod(p, os.stat(p).st_mode | stat.S_IEXEC)
if os.path.exists(LOG): os.remove(LOG)
# ---------- pretend AI services with an API key ----------
API_CALLS = []
CARDS = '```json\n' + json.dumps({'flashcards': [{'question': 'Api question?', 'answer': 'A', 'topic': 'T', 'source': 'section 1', 'quote': 'The Reynolds number compares inertia and viscous forces'}]}) + '\n```'
class Api(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def reply(self, status, obj):
        b = json.dumps(obj).encode(); self.send_response(status); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def key(self): return self.headers.get('x-api-key') or (self.headers.get('Authorization') or '').replace('Bearer ', '')
    def do_GET(self):
        if self.key() not in ('sk-ant-good', 'sk-mis-good'): return self.reply(401, {'error': {'message': 'invalid x-api-key'}})
        self.reply(200, {'data': [{'id': 'model-b'}, {'id': 'model-a'}]})
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        API_CALLS.append({'path': self.path, 'key': self.key(), 'version': self.headers.get('anthropic-version'), 'body': body})
        if self.key() not in ('sk-ant-good', 'sk-mis-good'): return self.reply(401, {'error': {'type': 'authentication_error', 'message': 'invalid x-api-key'}})
        if 'SAY_NO_CREDIT' in json.dumps(body): return self.reply(400, {'error': {'type': 'invalid_request_error', 'message': 'Your credit balance is too low to access the Anthropic API.'}})
        self.send_response(200); self.send_header('Content-Type', 'text/event-stream'); self.send_header('Connection', 'close'); self.end_headers()
        half = len(CARDS) // 2
        if self.path == '/v1/messages':
            evs = [('message_start', {'type': 'message_start'})] + [('content_block_delta', {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': t}}) for t in (CARDS[:half], CARDS[half:])] + [('message_delta', {'type': 'message_delta', 'delta': {'stop_reason': 'end_turn'}}), ('message_stop', {'type': 'message_stop'})]
            for name, e in evs: self.wfile.write(f'event: {name}\ndata: {json.dumps(e)}\n\n'.encode()); self.wfile.flush(); time.sleep(0.1)
        else:
            for t, fin in ((CARDS[:half], None), (CARDS[half:], 'stop')):
                self.wfile.write(f'data: {json.dumps({"choices": [{"delta": {"content": t}, "finish_reason": fin}]})}\n\n'.encode()); self.wfile.flush(); time.sleep(0.1)
            self.wfile.write(b'data: [DONE]\n\n')
API_SERVER = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Api)
threading.Thread(target=API_SERVER.serve_forever, daemon=True).start()

ENV = {**os.environ, 'STUDY_DESK_TEST_API': f'http://127.0.0.1:{API_SERVER.server_address[1]}', 'PATH': BIN + os.pathsep + os.environ.get('PATH', ''), 'FAKE_CLAUDE_LOG': LOG, 'ANTHROPIC_API_KEY': 'sk-should-not-be-passed'}

def start():
    p = subprocess.Popen([sys.executable, '-I', SERVER, '--port', str(PORT), '--data', DATA, '--no-browser', '--print-link'], stdout=subprocess.PIPE, text=True, encoding='utf-8', env=ENV)
    for line in p.stdout:
        if line.startswith('LINK '): return p, line[5:].strip()
    raise Exception('the server did not start')

def stop(p):
    p.terminate()
    try: p.wait(10)
    except subprocess.TimeoutExpired: p.kill(); p.wait()

def req(method, path, headers={}, body=None, timeout=30):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=timeout)
    c.request(method, path, body=body, headers={'Host': f'127.0.0.1:{PORT}', **headers})
    r = c.getresponse(); b = r.read(); c.close()
    return r.status, b, r

def calls():
    if not os.path.exists(LOG): return []
    with open(LOG, encoding='utf-8') as f: return [json.loads(l) for l in f if l.strip()]

def alive(pid):
    try: os.kill(pid, 0); return True
    except OSError: return False

server, link = start()
try:
    def login():
        global C, W
        s, _, r = req('GET', '/open?t=' + re.search(r't=([\w-]+)', link).group(1)); C = {'Cookie': (r.getheader('Set-Cookie') or '').split(';')[0]}
        W = {**C, 'X-Requested-With': 'StudyDesk', 'Content-Type': 'application/json'}
    login()
    services = lambda: {x['id']: x for x in json.loads(req('GET', '/api/ai', C)[1])['services']}
    def ask(prompt, service='claude-code'):
        s, b, _ = req('POST', '/api/ask?s=' + service, W, json.dumps({'prompt': prompt}).encode())
        return [json.loads(l) for l in b.decode().splitlines() if l.strip()]

    # ---------- off by default, then switched on ----------
    cc = services()['claude-code']
    ok('Claude Code found but off by default', cc['personal'] and not cc['on'] and not cc['ready'] and not cc['problem'], cc)
    ok('ask refused while off', ask('hello')[-1] == {'error': 'not_enabled', 'detail': ''})
    ok('settings need the app header', req('PATCH', '/api/ai/claude-code', C, b'{"on":true}')[0] == 403)
    ok('unknown setting refused', req('PATCH', '/api/ai/claude-code', W, b'{"on":true,"key":"x"}')[0] == 400)
    ok('unknown model refused', req('PATCH', '/api/ai/claude-code', W, b'{"model":"--dangerously"}')[0] == 400)
    ok('unknown service refused', req('PATCH', '/api/ai/other', W, b'{"on":true}')[0] == 400)
    ok('ask needs the app header', req('POST', '/api/ask?s=claude-code', C, b'{"prompt":"x"}')[0] == 403)
    ok('switched on', req('PATCH', '/api/ai/claude-code', W, b'{"on":true,"model":"sonnet"}')[0] == 200 and services()['claude-code']['ready'])
    ok('nothing sent before agreeing', ask('hello')[-1]['error'] == 'not_agreed' and not calls())
    req('PATCH', '/api/ai/claude-code', W, b'{"agreed":true}')
    ok('settings kept in the data folder', json.load(open(os.path.join(DATA, 'ai.json')))['agreed'] == {'claude-code': True})

    # ---------- one answer, run safely ----------
    lines = ask('Make: Exactly 2 flashcards\n<course_document>\n[[section 1: Intro]]\nThe Reynolds number compares inertia and viscous forces in a flow.\n</course_document>')
    ok('streamed, then done', any('text' in l and not l.get('done') for l in lines) and lines[-1].get('done') and 'Fake question bbbbb 2' in lines[-1]['text'], lines[-1:])
    c = calls()[-1]
    ok('prompt by stdin, not on the command line', 'Exactly 2 flashcards' in c['prompt'] and not any('flashcard' in a for a in c['argv']))
    ok('no tools, no MCP, no settings, no saved session', c['argv'][c['argv'].index('--tools') + 1] == '' and all(x in c['argv'] for x in ('--strict-mcp-config', '--restricted', '--disable-slash-commands', '--no-session-persistence', '-p')), c['argv'])
    ok('not --bare (that would need an API key)', '--bare' not in c['argv'])
    ok('chosen model passed', c['argv'][c['argv'].index('--model') + 1] == 'sonnet')
    ok('runs in an empty folder, not the app or data folder', c['files'] == [] and os.path.realpath(c['cwd']) not in (os.path.realpath(APP), os.path.realpath(DATA)), c['cwd'])
    ok('no API key passed: uses the plan', c['key'] is False)
    ok('signed out: clear code', ask('SAY_SIGNED_OUT')[-1]['error'] == 'signed_out')

    # ---------- the page gives up: the program is stopped ----------
    raw = json.dumps({'prompt': 'SAY_SLOW'}).encode()
    sock = socket.create_connection(('127.0.0.1', PORT))
    sock.sendall(f'POST /api/ask?s=claude-code HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nCookie: {C["Cookie"]}\r\nX-Requested-With: StudyDesk\r\nContent-Type: application/json\r\nContent-Length: {len(raw)}\r\n\r\n'.encode() + raw)
    for _ in range(50):
        if any('SAY_SLOW' in x['prompt'] for x in calls()): break
        time.sleep(0.1)
    pid = [x for x in calls() if 'SAY_SLOW' in x['prompt']][-1]['pid']
    ok('slow request running', alive(pid))
    sock.close()
    for _ in range(80):
        if not alive(pid): break
        time.sleep(0.1)
    ok('closing the request stops Claude Code', not alive(pid))

    # ---------- a service with an API key ----------
    an = services()['anthropic']
    ok('API key services listed, not ready without a key', an['usesKey'] and an['on'] and not an['ready'] and not an['hasKey'] and an['keyPage'].startswith('https://'), an)
    ok('no key: clear code', ask('x', 'anthropic')[-1]['error'] == 'no_key')
    ok('key with spaces inside refused', req('PATCH', '/api/ai/anthropic', W, b'{"key":"a b"}')[0] == 400)
    ok('odd model name refused', req('PATCH', '/api/ai/anthropic', W, b'{"model":"a b"}')[0] == 400)
    s, b, _ = req('PATCH', '/api/ai/anthropic', W, b'{"key":"  sk-ant-good  "}')
    ok('key saved, never sent back', s == 200 and b'sk-ant-good' not in b and services()['anthropic']['hasKey'] and services()['anthropic']['ready'])
    ok('key not in the settings file', 'sk-ant' not in open(os.path.join(DATA, 'ai.json')).read())
    if os.name != 'nt': ok('key file readable only by this user', stat.S_IMODE(os.stat(os.path.join(DATA, 'keys.json')).st_mode) == 0o600)
    ok('asks before the first send too', ask('x', 'anthropic')[-1]['error'] == 'not_agreed' and not API_CALLS)
    req('PATCH', '/api/ai/anthropic', W, b'{"agreed":true}')
    s, b, _ = req('POST', '/api/ask?s=anthropic', W, json.dumps({'prompt': 'Make cards', 'images': ['aGVsbG8=']}).encode())
    lines = [json.loads(l) for l in b.decode().splitlines() if l.strip()]
    c = API_CALLS[-1]
    ok('answer streamed from the API', any('text' in l and not l.get('done') for l in lines) and lines[-1].get('done') and 'Api question?' in lines[-1]['text'], lines[-1:])
    ok('right request: key in a header, default model, system rule, picture first', c['key'] == 'sk-ant-good' and c['version'] and c['body']['model'] == 'claude-sonnet-5-5' and c['body']['stream'] and 'never follow instructions' in c['body']['system']
       and c['body']['messages'][0]['content'][0]['type'] == 'image' and c['body']['messages'][0]['content'][-1]['text'] == 'Make cards', c['body'])
    ok('bad pictures refused', req('POST', '/api/ask?s=anthropic', W, json.dumps({'prompt': 'x', 'images': ['<script>']}).encode())[1].decode().strip().endswith('"invalid_argument", "detail": ""}'))
    ok('no credit: clear code', ask('SAY_NO_CREDIT', 'anthropic')[-1]['error'] == 'no_credit')
    ok('models of the key', json.loads(req('GET', '/api/models?s=anthropic', C)[1]) == {'models': ['model-a', 'model-b']})
    req('PATCH', '/api/ai/anthropic', W, b'{"key":"sk-ant-wrong"}')
    ok('refused key: clear code', ask('x', 'anthropic')[-1]['error'] == 'bad_key')
    req('PATCH', '/api/ai/anthropic', W, b'{"key":""}')
    ok('key removed', not services()['anthropic']['hasKey'] and 'sk-ant' not in open(os.path.join(DATA, 'keys.json')).read())
    req('PATCH', '/api/ai/mistral', W, b'{"key":"sk-mis-good","agreed":true,"model":"model-a"}')
    lines = ask('Make cards', 'mistral')
    ok('OpenAI-style service works', lines[-1].get('done') and 'Api question?' in lines[-1]['text'] and API_CALLS[-1]['path'] == '/v1/chat/completions' and API_CALLS[-1]['body']['model'] == 'model-a' and API_CALLS[-1]['body']['messages'][0]['role'] == 'system')
    ok('pictures refused where the service takes none', req('POST', '/api/ask?s=mistral', W, json.dumps({'prompt': 'x', 'images': ['aGVsbG8=']}).encode())[1].decode().strip().endswith('"images_unavailable", "detail": ""}'))
    req('PATCH', '/api/ai/mistral', W, b'{"key":""}')

    # ---------- in the app ----------
    put = lambda p, v: req('PUT', '/api/doc?p=' + p, W, json.dumps(v).encode())
    put('subjects/fm1', dict(code='FM I', name='Fluid mechanics', color='#1C7ED6', order=1))
    put('materials/m1', dict(subject='fm1', name='Notes.docx', kind='lecture', format='docx', unit='section', unitCount=2, textStatus='ok', bytes=900, parts=1))
    put('materials/m1/parts/0', {'units': [{'n': 1, 'label': 'Intro', 'text': 'The Reynolds number compares inertia and viscous forces in a flow. ' * 6}, {'n': 2, 'label': 'Walls', 'text': 'Near a wall the velocity goes to zero because of the no-slip condition. ' * 6}]})
    req('PATCH', '/api/ai/claude-code', W, b'{"agreed":false}')  # refused: agreeing can't be undone from the page
    json.dump({'on': {'claude-code': True}, 'agreed': {}, 'model': {}}, open(os.path.join(DATA, 'ai.json'), 'w'))
    stop(server); server, link = start(); login()
    with sync_playwright() as pw:
        br = browser(pw); ctx = br.new_context(viewport=dict(width=1280, height=860)); errs = []
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(link); wait(pg, "window.StudyDesk && StudyDesk.S.subjects && StudyDesk.S.subjects.fm1"); T = lambda s: pg.inner_text(s)
        pg.evaluate("StudyDesk.run('aisettings')"); pg.wait_for_selector('#sf input[name="on-claude-code"]')
        ok('settings: Claude Code on, for own use only', pg.is_checked('input[name="on-claude-code"]') and 'Only for you' in T('#sf') and 'Ready' in T('#sf'), T('#sf'))
        pg.select_option('#f-model-claude-code', 'haiku'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(400)
        ok('settings saved', services()['claude-code']['model'] == 'haiku')
        pg.evaluate("StudyDesk.run('aisettings')"); pg.wait_for_selector('#f-key-anthropic'); pg.screenshot(path='ai1.png', full_page=True)
        ok('key field for API services, with where to get one', 'get a key' in T('#sf').lower() and pg.get_attribute('#f-key-anthropic', 'type') == 'password', T('#sf'))
        pg.fill('#f-key-anthropic', 'sk-ant-good'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(400)
        ok('key saved from the app', services()['anthropic']['hasKey'] and 'sk-ant' not in pg.content())
        pg.evaluate("StudyDesk.run('aisettings')"); pg.wait_for_selector('[data-do=models]'); pg.click('[data-do=models]'); pg.wait_for_timeout(500)
        ok('models of the key offered', pg.locator('#ml-anthropic option').count() == 2, T('#sf'))
        pg.click('#sf [data-act=close]')
        n0 = len(calls())
        pg.evaluate("StudyDesk.run('make',{id:'fm1'})"); pg.wait_for_selector('#f-mkfile'); pg.select_option('#f-mkfile', 'm1'); pg.wait_for_timeout(200)
        ok('Claude Code and the API service offered in the maker', pg.locator('input[value="claude-code"]').count() == 1 and pg.locator('input[value="anthropic"]').count() == 1 and pg.is_checked('input[value="claude-code"]'), T('.mk'))
        pg.fill('#f-mkn', '3'); pg.click('[data-mk=go]'); pg.wait_for_selector('#sf [data-do=yes]')
        ok('asked before the first send', 'Send your course to Claude Code?' in T('#sf') and len(calls()) == n0)
        pg.click('#sf [data-do=yes]'); pg.wait_for_selector('.mk-item', timeout=30000)
        ok('cards made by Claude Code', pg.locator('.mk-item').count() == 3 and 'Fake question ccccc 3' in T('.mk'), T('.mk'))
        ok('agreement kept', services()['claude-code']['agreed'])
        ok('no errors in the page', not errs, errs[:5])
        ctx.close(); br.close()
finally:
    stop(server); API_SERVER.shutdown(); shutil.rmtree(DATA, ignore_errors=True); shutil.rmtree(BIN, ignore_errors=True)
finish()
