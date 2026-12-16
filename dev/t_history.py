"""History can't grow forever: past 2000 lines, the oldest go when the app starts."""
from harness import *
data = dict(seed)
for i in range(2050): data[f'history/h{i:05}'] = dict(ts=f'2026-01-01T00:00:{i % 60:02}.{i:05}Z', action='update', collection='topics', docId='t1', summary=f'old {i}', group=f'g{i}', before=None, after=None)
with sync_playwright() as pw:
    br = browser(pw); pg = br.new_page()
    pg.add_init_script(mockOf(data)); pg.goto('http://127.0.0.1:8123/index.html'); pg.wait_for_selector('.ev')
    n = lambda: pg.evaluate("Object.keys(window.__D).filter(k=>k.startsWith('history/')).length")
    for _ in range(100):
        if n() <= 2000: break
        pg.wait_for_timeout(100)
    ok('trimmed to 2000', n() == 2000, n())
    ok('the newest are kept', pg.evaluate("'history/h02049' in window.__D && !('history/h00000' in window.__D)"))
    finish(); br.close()
