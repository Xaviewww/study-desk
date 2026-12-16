from harness import *
with sync_playwright() as pw:
    br=browser(pw)
    pg=br.new_page(viewport=dict(width=440,height=860),device_scale_factor=2); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    pg.add_init_script(mock.replace("localStorage.getItem('D')||'null')||","localStorage.getItem('D')||'null')||").replace('"exams/e2": {','"exams/e2": {"status": "Postponed to next semester", "_": "').replace('"_": ""','"_": "", "')) if False else pg.add_init_script(mock+";window.__D['exams/e2'].status='Postponed to next semester';")
    pg.goto('http://127.0.0.1:8123/index.html#exams'); pg.wait_for_selector('.ex'); T=lambda s:pg.inner_text(s)
    ok('header skips postponed','FM I' in T('#tminus') and 'T−80' in T('#tminus'),T('#tminus')); ok('order + label','FM I' in pg.locator('.ex').nth(0).inner_text() and 'Later' in pg.locator('.ex').nth(1).inner_text() and 'T−' not in pg.locator('.ex').nth(1).inner_text())
    pg.click('.substrip[data-id=ht]'); ok('course page','Postponed to next semester' in T('#view') and 'T−' not in T('#view')); pg.click('#rail [data-v=progress]'); ok('no warnings for it','HT has' not in T('#view'))
    pg.evaluate("__D['exams/e2'].status=''"); pg.click('#rail [data-v=exams]')
    finish(); br.close()
