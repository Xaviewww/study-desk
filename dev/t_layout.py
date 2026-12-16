from harness import *
with sync_playwright() as pw:
    br=browser(pw)
    pg=br.new_page(viewport=dict(width=440,height=860),device_scale_factor=2); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    pg.add_init_script(mock); pg.set_viewport_size(dict(width=1680,height=930)); pg.goto('http://127.0.0.1:8123/index.html#week'); pg.wait_for_selector('.ev'); pg.wait_for_timeout(200)
    J="(()=>{const v=document.querySelector('#view'),w=document.querySelector('.wk').getBoundingClientRect(),r=v.getBoundingClientRect();return [r.bottom-w.bottom,v.scrollHeight-v.clientHeight]})()"
    for w,h in((1680,930),(1280,700),(900,1300),(1680,930)):
        pg.set_viewport_size(dict(width=w,height=h)); pg.wait_for_timeout(200); g=pg.evaluate(J); ok(f'fills {w}x{h}',10<=g[0]<=20 and g[1]<=0,g)
    pg.screenshot(path='d1.png')
    b=pg.locator('.ev[data-id=b2]').bounding_box(); hpx=b['height']/1.5
    pg.mouse.move(b['x']+30,b['y']+12); pg.mouse.down(); pg.mouse.move(b['x']+30,b['y']+12+hpx,steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    if pg.locator('[data-do=yes]').count(): pg.click('[data-do=yes]')
    pg.wait_for_timeout(100); ok('drag one hour = one hour',pg.evaluate("__D['blocks/b2'].start")=='14:30',pg.evaluate("__D['blocks/b2'].start"))
    c=pg.locator('.col').nth(6).bounding_box(); pg.mouse.click(c['x']+20,c['y']+hpx*2+hpx*.75); ok('click on empty slot: right time',pg.input_value('#f-start')=='10:00',pg.input_value('#f-start')); pg.keyboard.press('Escape')
    pg.click('#rail [data-v=month]'); pg.wait_for_timeout(100); pg.screenshot(path='d2.png')
    pg.click('#rail [data-v=week]'); pg.set_viewport_size(dict(width=390,height=640)); pg.wait_for_timeout(200); g=pg.evaluate(J); ok('small phone still scrolls',g[1]>0,g); pg.evaluate("document.querySelector('#view').scrollTop=60"); pg.evaluate('StudyDesk.render()'); ok('keeps scroll place',pg.evaluate("document.querySelector('#view').scrollTop")==60)
    print('errors:',errs); finish(); br.close()
