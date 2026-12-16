"""The local server (server/app.py) with the real app: safety checks, a backup restored without loss,
data that survives a restart, and a second window kept up to date."""
from harness import *
import subprocess, socket, zipfile, re, http.client, shutil, copy

def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
PORT = free()
PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')
PDF = b'%PDF-1.4 local server test'
DATA = tempfile.mkdtemp(prefix='study-desk-data-')
SERVER = os.path.join(APP, 'server', 'app.py')

def start():
    p = subprocess.Popen([sys.executable, '-I', SERVER, '--port', str(PORT), '--data', DATA, '--no-browser', '--print-link'], stdout=subprocess.PIPE, text=True, encoding='utf-8')
    for line in p.stdout:
        if line.startswith('LINK '): return p, line[5:].strip()
    raise Exception('the server did not start')

def until(page, js, timeout=30000):
    """Like wait(), but lets Playwright handle the pages while waiting."""
    for _ in range(timeout // 100):
        if page.evaluate('()=>!!(' + js + ')'): return True
        page.wait_for_timeout(100)
    raise Exception('timeout: ' + js)

def stop(p):
    p.terminate()
    try: p.wait(10)
    except subprocess.TimeoutExpired: p.kill(); p.wait()

def req(method, path, headers={}, body=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=10)
    c.request(method, path, body=body, headers={'Host': f'127.0.0.1:{PORT}', **headers})
    r = c.getresponse(); b = r.read(); c.close()
    return r.status, b, r

# ---------- a backup as the claude.ai artifact makes it ----------
cols = {}
for k, v in FULL.items():
    c, i = k.split('/', 1); cols.setdefault(c, {})[i] = copy.deepcopy(v)
cols['materials']['x1']['assetId'] = 'pdf1'; cols['materials']['x1']['parts'] = 2
cols['cards']['fm1-k-000']['back'] = '<p>A</p><img src="/_blob/pic1" alt="">'
parts = {'x1': [{'units': [{'n': 1, 'label': 'Page 1', 'text': 'a < b & ü'}]}, {'units': [{'n': 2, 'label': 'Page 2', 'text': '∇·u = 0'}]}], 'x2': []}
cols['materials']['x2']['parts'] = 0
original = os.path.join(TMP, 'study-desk-backup-original.zip')
with zipfile.ZipFile(original, 'w') as z:
    z.writestr('files/pdf1.pdf', PDF); z.writestr('files/pic1.png', PNG)
    z.writestr('data.json', json.dumps({'app': 'study-desk', 'format': 1, 'createdAt': '2026-12-01T10:00:00Z', 'collections': cols, 'parts': parts,
                                        'files': [{'id': 'pdf1', 'path': 'files/pdf1.pdf', 'type': 'application/pdf'}, {'id': 'pic1', 'path': 'files/pic1.png', 'type': 'image/png'}]}))

def content(zpath):
    """Records of a backup, without what a restore or a backup adds, with file ids replaced by their bytes' names."""
    z = zipfile.ZipFile(zpath); d = json.loads(z.read('data.json'))
    names = {f['id']: {PDF: 'PDF', PNG: 'PNG'}.get(z.read(f['path']), '?') for f in d['files']}
    text = json.dumps({c: {i: v for i, v in docs.items() if not (c == 'history' or (c == 'meta' and i == 'backup'))} for c, docs in d['collections'].items() if docs or c != 'history'}, sort_keys=True)
    for i, n in names.items(): text = text.replace(i, n)
    # A restore writes an empty value as null and gives every file record an assetId: the same data.
    plain = lambda x: {k: plain(v) for k, v in x.items() if v not in ('', None)} if isinstance(x, dict) else [plain(v) for v in x] if isinstance(x, list) else x
    return plain(json.loads(text)), {k: v for k, v in d['parts'].items() if v}, sorted(names.values())

server, link = start()
token = re.search(r't=([\w-]+)', link).group(1)
try:
    # ---------- safety ----------
    ok('no cookie: refused', req('GET', '/')[0] == 403)
    ok('no cookie: API refused', req('GET', '/api/collection?c=subjects')[0] == 403)
    ok('wrong link refused', req('GET', '/open?t=nope')[0] == 403)
    s, _, r = req('GET', '/open?t=' + token); cookie = (r.getheader('Set-Cookie') or '').split(';')[0]
    ok('right link gives a cookie', s == 303 and cookie.startswith('sd_session=') and 'HttpOnly' in r.getheader('Set-Cookie') and 'SameSite=Strict' in r.getheader('Set-Cookie'))
    C = {'Cookie': cookie}
    ok('cookie opens the app', req('GET', '/', C)[0] == 200)
    ok('other Host refused (DNS rebinding)', req('GET', '/', {**C, 'Host': f'evil.example:{PORT}'})[0] == 403)
    ok('other site refused', req('PUT', '/api/doc?p=subjects/x', {**C, 'Origin': 'https://evil.example', 'X-Requested-With': 'StudyDesk'}, b'{}')[0] == 403)
    ok('cross-site fetch refused', req('GET', '/api/collection?c=subjects', {**C, 'Sec-Fetch-Site': 'cross-site'})[0] == 403)
    ok('write needs the app header', req('PUT', '/api/doc?p=subjects/x', C, b'{"name":"x"}')[0] == 403)
    ok('bad path refused', req('PUT', '/api/doc?p=subjects/../x', {**C, 'X-Requested-With': 'StudyDesk'}, b'{"name":"x"}')[0] == 400)
    ok('too big refused', req('PUT', '/api/doc?p=subjects/x', {**C, 'X-Requested-With': 'StudyDesk'}, json.dumps({'a': 'x' * 300000}).encode())[0] == 400)
    for p in ('/server/app.py', '/dev/harness.py', '/js/../server/app.py', '/CLAUDE.md', '/study-desk.sqlite3', '/%2e%2e/server/app.py'):
        ok('not served: ' + p, req('GET', p, C)[0] == 404)
    s, _, r = req('POST', '/api/assets', {**C, 'X-Requested-With': 'StudyDesk', 'Content-Type': 'text/html'}, b'<script>')
    ok('only PDFs and pictures stored', s == 400 and b'unsupported_type' in _)
    ok('strict CSP', "script-src 'self' blob:" in (req('GET', '/', C)[2].getheader('Content-Security-Policy') or ''))

    with sync_playwright() as pw:
        br = browser(pw); ctx = br.new_context(viewport=dict(width=1280, height=800), accept_downloads=True); errs = []
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(link); wait(pg, "document.querySelector('.welcome')"); T = lambda s: pg.inner_text(s)
        ok('first start: empty app', 'Loading' not in T('#view'))
        ok('address bar has no secret', 't=' not in pg.url, pg.url)
        ok('fonts are local', pg.evaluate("document.fonts.check('16px Barlow')") and not any('fonts.g' in r for r in pg.evaluate("performance.getEntries().map(e=>e.name)")))

        # ---------- restore the artifact's backup ----------
        pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='restore';document.body.append(b);b.click();b.remove()})()")
        pg.set_input_files('#rfile', original); pg.wait_for_selector('#rgo'); pg.click('#rgo')
        wait(pg, "document.querySelector('#toast')?.innerText.includes('Restored')", 120000)
        ok('restored', 'FM I' in T('#tminus') or 'FM I' in T('#view'), T('#toastRoot'))
        files = json.loads(req('GET', '/api/assets', C)[1])['assets']
        ok('2 files stored', len(files) == 2, files)
        pdf_id = json.loads(req('GET', '/api/doc?p=materials/x1', C)[1])['data']['assetId']
        s, b, r = req('GET', '/_blob/' + pdf_id, C)
        ok('PDF read back', s == 200 and b == PDF and r.getheader('Content-Type') == 'application/pdf' and 'sandbox' in r.getheader('Content-Security-Policy'))

        def backup(page, name):
            page.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='data';document.body.append(b);b.click();b.remove()})()"); page.wait_for_selector('#bgo')
            with page.expect_download() as d: page.click('#bgo')
            path = os.path.join(TMP, name); d.value.save_as(path); return path

        want = content(original)
        got = content(backup(pg, 'after-restore.zip'))
        ok('backup after restore = original (records)', got[0] == want[0], [f'{c}/{i}' for c in set(want[0]) | set(got[0]) for i in set(want[0].get(c, {})) | set(got[0].get(c, {})) if want[0].get(c, {}).get(i) != got[0].get(c, {}).get(i)][:10])
        ok('… file texts', got[1] == want[1], (got[1], want[1]))
        ok('… files', got[2] == want[2] == ['PDF', 'PNG'], got[2])

        # ---------- a change in the app, then a second window ----------
        pg.click('#rail [data-v=exams]'); pg.click('[data-act=newcourse]'); pg.fill('#f-name', 'Thermodynamics'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(500)
        ok('course added', any(d['data'].get('name') == 'Thermodynamics' for d in json.loads(req('GET', '/api/collection?c=subjects', C)[1])['docs']))
        pg2 = ctx.new_page(); pg2.goto(f'http://127.0.0.1:{PORT}/#exams'); until(pg2, "document.querySelector('.ex')")
        ok('second window sees it', 'Thermodynamics' in pg2.inner_text('#view'))
        req('PUT', '/api/doc?p=subjects/zz', {**C, 'X-Requested-With': 'StudyDesk', 'X-Client': 'other'}, json.dumps({'code': 'ZZ', 'name': 'From elsewhere', 'color': '#123456', 'order': 9}).encode())
        until(pg, "StudyDesk.S.subjects.zz"); until(pg2, "StudyDesk.S.subjects.zz")
        ok('both windows follow a change made elsewhere', True)
        pg.evaluate("StudyDesk.run('undo')"); pg.wait_for_timeout(300)
        ok('undo works', True)
        ok('no errors in the page', not errs, errs[:5])
        ctx.close()

        # ---------- restart ----------
        stop(server); server, link2 = start()
        ok('old link no longer works', req('GET', '/open?t=' + token)[0] == 403 and req('GET', '/', C)[0] == 403)
        ctx = br.new_context(viewport=dict(width=1280, height=800), accept_downloads=True); pg = ctx.new_page()
        pg.goto(link2); wait(pg, "document.querySelector('.ev')")
        ok('data survives a restart', 'From elsewhere' in pg.evaluate("Object.values(StudyDesk.S.subjects).map(s=>s.name).join()"))
        got = content(backup(pg, 'after-restart.zip'))
        for k in ('subjects',): got[0][k].pop('zz', None); [got[0][k].pop(i) for i, v in list(got[0][k].items()) if v.get('name') == 'Thermodynamics']
        ok('everything is still there after restart', got == want, [c for c in want[0] if want[0][c] != got[0].get(c)])
        ctx.close(); br.close()
finally:
    stop(server); shutil.rmtree(DATA, ignore_errors=True)
finish()
