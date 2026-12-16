from harness import *
with sync_playwright() as pw:
    br=browser(pw)
    pg=br.new_page(viewport=dict(width=440,height=860),device_scale_factor=2); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    pg.add_init_script(mock+";window.__D['summaries/s9']="+open('sumtest.json').read()+";"); pg.goto('http://127.0.0.1:8123/index.html#exams'); pg.wait_for_selector('.ex'); T=lambda s:pg.inner_text(s)
    pg.click('.substrip[data-id=fm1]'); pg.click('.hub-tile[data-act=summaries]'); ok('old links still there',pg.locator('#sf a').count()==1); pg.click('[data-act=sumopen]'); pg.wait_for_selector('.katex'); pg.wait_for_timeout(400)
    ok('formulas drawn',pg.locator('.tex .katex-display').count()==5,pg.locator('.tex .katex-display').count()); ok('broken ones stay text',pg.locator('a[href^=javascript]').count()==0 and 'frac{a' in T('.rich')); ok('italic, ordered, literal stars',pg.locator('.rich i').count()>=3 and pg.locator('.rich ol li').count()==2 and 'a*b*c' in T('.rich')); ok('doc link',pg.locator('.rd-bar a').count()==1); pg.screenshot(path='e1.png')
    pg.set_viewport_size(dict(width=390,height=800)); pg.emulate_media(color_scheme='dark'); pg.wait_for_timeout(200); ok('no page overflow on phone',pg.evaluate("document.querySelector('#rd-body').scrollWidth<=document.querySelector('#rd-body').clientWidth")); pg.screenshot(path='e2.png')
    print('errors:',errs); finish(); br.close()
