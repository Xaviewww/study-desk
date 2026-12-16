"""AI services of the local server (server/ai.py), with a pretend Claude Code (fake_claude.py):
off until switched on, asks before the first send, runs safely, streams, stops, and explains errors."""
from harness import *
import subprocess, socket, re, http.client, shutil, stat, time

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
ENV = {**os.environ, 'PATH': BIN + os.pathsep + os.environ.get('PATH', ''), 'FAKE_CLAUDE_LOG': LOG, 'ANTHROPIC_API_KEY': 'sk-should-not-be-passed'}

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
        n0 = len(calls())
        pg.evaluate("StudyDesk.run('make',{id:'fm1'})"); pg.wait_for_selector('#f-mkfile'); pg.select_option('#f-mkfile', 'm1'); pg.wait_for_timeout(200)
        ok('Claude Code offered in the maker', pg.locator('input[value="claude-code"]').count() == 1 and pg.is_checked('input[value="claude-code"]'), T('.mk'))
        pg.fill('#f-mkn', '3'); pg.click('[data-mk=go]'); pg.wait_for_selector('#sf [data-do=yes]')
        ok('asked before the first send', 'Send your course to Claude Code?' in T('#sf') and len(calls()) == n0)
        pg.click('#sf [data-do=yes]'); pg.wait_for_selector('.mk-item', timeout=30000)
        ok('cards made by Claude Code', pg.locator('.mk-item').count() == 3 and 'Fake question ccccc 3' in T('.mk'), T('.mk'))
        ok('agreement kept', services()['claude-code']['agreed'])
        ok('no errors in the page', not errs, errs[:5])
        ctx.close(); br.close()
finally:
    stop(server); shutil.rmtree(DATA, ignore_errors=True); shutil.rmtree(BIN, ignore_errors=True)
finish()
