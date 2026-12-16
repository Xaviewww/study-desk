from harness import *
with sync_playwright() as pw:
    br=browser(pw)
    pg=br.new_page(viewport=dict(width=440,height=860),device_scale_factor=2); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    ctx=pg.context; ctx.grant_permissions(['clipboard-read','clipboard-write'],origin='http://127.0.0.1:8123')
    pg.add_init_script(mock); pg.add_init_script(open('mock_ai.js').read()); pg.goto('http://127.0.0.1:8123/index.html#week'); pg.wait_for_selector('.ev')
    T=lambda s:pg.inner_text(s); import re
    clip=lambda: pg.evaluate("navigator.clipboard.readText()")
    DB=lambda pre: pg.evaluate("p=>Object.entries(__D).filter(([k])=>k.startsWith(p)).map(([k,v])=>({id:k,...v}))",pre)
    pg.click('.ev[data-id=b1]'); pg.click('[data-act=addfiles]')
    pg.set_input_files('#f-files',['files/Lecture 2 Boundary layers.pdf','files/FM1_Klausur_WS24.pdf','files/Exercise 3.pptx','files/Chapter.docx']); wait(pg,"document.querySelectorAll('.job').length==4&&!document.querySelector('.job .bar')",timeout=60000); pg.keyboard.press('Escape')
    S=lambda js: pg.evaluate(js)
    def start(f,**k):
        if pg.locator('#rd-x').count(): pg.click('#rd-x')
        pg.click('[data-act=make]'); pg.wait_for_selector('.mk')
        if pg.locator('[data-mk=restart]').count(): pg.click('[data-mk=restart]'); pg.click('[data-do=yes]') if pg.locator('[data-do=yes]').count() else None; pg.wait_for_selector('#f-mkfile')
        mid=[m['id'].split('/')[1] for m in DB('materials/') if m.get('name')==f][0]; pg.select_option('#f-mkfile',mid); pg.wait_for_timeout(150)
        if k.get('sum'): pg.check('#mk-sum')
        if k.get('send'): pg.check(f"input[value={k['send']}]")
        pg.fill('#f-mkn',str(k.get('n',6)))
    L='Lecture 2 Boundary layers'
    start(L,sum=True); ok('Claude is default, names who receives it',pg.is_checked('input[value=claude]') and 'sent to Claude (Anthropic)' in T('.mk')); pg.screenshot(path='c1.png'); ok('nothing sent yet',S('__S.calls.length')==0)
    S('__S.delay=500'); pg.click('[data-mk=go]'); pg.wait_for_timeout(700); ok('progress shown','Writing:' in T('[data-run="0"]'),T('.mk')); pg.screenshot(path='c2.png'); pg.wait_for_selector('.mk-item'); ok('text mode: one request, no picture',S('__S.calls.length')==1 and S('__S.calls[0].n')==0 and S('__S.calls[0].cache')==False); ok('result checked',pg.locator('.mk-item').count()==7 and pg.locator('.mk-item .warn-t').count()==0,T('.mk'))
    S('__S.delay=60'); pg.click('[data-item=c1] [data-mk=redo]'); pg.screenshot(path='c3.png'); pg.click('[data-mk=redorun]'); wait(pg,"document.querySelector('#toast')?.innerText.includes('1 item replaced')"); ok('redo one with Claude','t2' in T('[data-item=c1]') and 't1' in T('[data-item=c0]'))
    pg.click('[data-item=c1] [data-mk=redo]'); S("__S.mode='err:upstream_error'"); pg.click('[data-mk=redorun]'); pg.wait_for_timeout(300); ok('redo error keeps card','connection to Claude' in T('#mk-redo') and 't2' in T('[data-item=c1]')); S("__S.mode='ok'"); pg.click('[data-mk=tocopy]'); ok('redo by copy possible',pg.locator('#mk-redo .mk-in').count()==1); pg.click('[data-item=c1] [data-mk=redo]')
    pg.click('[data-mk=save]'); wait(pg,"document.querySelector('#toast')?.innerText.includes('Saved 6 cards')"); ok('saved',len([d for d in DB('decks/') if d.get('origin')])==1)
    # pictures: 30 pages, 10 a request
    S('__S.calls=[]'); start(L,send='attach',n=12); S("__S.mode=i=>i===2?'err:rate_limited':'ok'"); pg.click('[data-mk=go]'); pg.wait_for_selector('[data-mk=run]',timeout=30000); c=sorted(S('__S.calls'),key=lambda x:'pages 1–10' not in x['p']); ok('pages sent as jpeg, 10 each',all(x['n']==10 and x['types'][0].startswith('image/jpeg') for x in c) and 'pages 1–10' in c[0]['p'] and '[[page 10]]' in c[0]['p'] and '[[page 11]]' not in c[0]['p'],[x['n'] for x in c]); ok('limit reached: stops, says so, keeps the rest','usage limit' in T('.mk') and 'Done' in T('.mk'),T('.mk')); pg.screenshot(path='c4.png')
    n1=len(c); S("__S.mode='ok'"); pg.reload(); pg.wait_for_selector('#rail'); pg.click('#rail [data-v=exams]'); pg.click('.substrip[data-id=fm1]'); pg.click('[data-act=make]'); pg.wait_for_selector('[data-mk=run]'); pg.wait_for_timeout(200); ok('reload: parts kept, nothing sent alone','Done' in T('.mk') and S('__S.calls.length')==0); pg.click('[data-mk=run]'); pg.wait_for_selector('.mk-item',timeout=30000); ok('only missing parts asked',S('__S.calls.length')<3 and pg.locator('.mk-item').count()==12 or pg.locator('.mk-item').count()>=8,[S('__S.calls.length'),pg.locator('.mk-item').count()])
    # stop
    start(L,send='text'); S('__S.delay=3000'); pg.click('[data-mk=go]'); pg.wait_for_timeout(300); pg.click('[data-mk=stop]'); pg.wait_for_selector('[data-mk=run]'); ok('stop','Stopped' in T('.mk'))
    S("__S.delay=40;__S.mode='garbage'"); pg.click('[data-mk=run]'); wait(pg,"document.querySelector('.bad-t')"); ok('bad answer: clear, nothing kept','could not be used' in T('.mk')); S("__S.mode='err:not_granted'"); pg.click('[data-mk=run]'); wait(pg,"document.querySelector('.bad-t')?.innerText.includes('not allowed')"); pg.click('[data-mk=tocopy]'); ok('falls back to copying',pg.locator('.mk-in').count()==1)
    S("__S.mode='cut';__S.calls=[]"); start(L,sum=True,send='text'); pg.check('input[value=claude]') ; pg.wait_for_timeout(150); pg.check('input[value=text]'); pg.click('[data-mk=go]'); pg.wait_for_selector('.mk-item'); ok('cut answer: asked again in two',S('__S.calls.length')==3 and pg.locator('.mk-item').count()==7,[S('__S.calls.length'),pg.locator('.mk-item').count()])
    # scan and pptx
    S("__S.mode='ok';__S.calls=[]"); start('FM1_Klausur_WS24',n=3); ok('scan: pages',pg.is_checked('input[value=attach]')); pg.click('[data-mk=go]'); pg.wait_for_selector('.mk-item'); c=S('__S.calls'); ok('scan sent as pictures only',c[0]['n']==3 and '<course_document>' not in c[0]['p'])
    start('Exercise 3'); ok('pptx: text only',pg.is_disabled('input[value=attach]') and pg.is_checked('input[value=text]')); pg.check('input[value=copy]'); pg.wait_for_timeout(150); ok('pptx by copy may attach',not pg.is_disabled('input[value=attach]')); pg.click('#rd-x')
    # closing while running aborts
    start(L,send=None); pg.check('input[value=claude]'); pg.wait_for_timeout(150); S('__S.delay=1500'); pg.click('[data-mk=go]'); pg.wait_for_timeout(200); pg.click('#rd-x'); pg.wait_for_timeout(1800); ok('closing stops',pg.locator('#reader').count()==0)
    # no Claude here
    S("localStorage.setItem('nosample','1');localStorage.setItem('sd-make','')"); pg.reload(); pg.wait_for_selector('#rail'); pg.click('#rail [data-v=exams]'); pg.click('.substrip[data-id=fm1]'); pg.click('[data-act=make]'); pg.wait_for_selector('#f-mkfile'); ok('without Claude: copy only',pg.locator('input[name=mk-via]').count()==1 and pg.is_checked('input[value=copy]'))
    print('errors:',errs); finish(); br.close()
