from harness import *
with sync_playwright() as pw:
    br=browser(pw)
    pg=br.new_page(viewport=dict(width=440,height=860),device_scale_factor=2); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    pg.add_init_script(mock); pg.goto('http://127.0.0.1:8123/index.html#week'); pg.wait_for_selector('.ev')
    T=lambda s:pg.inner_text(s)
    pg.screenshot(path='1week.png')
    pg.click('.ev[data-id=b1]'); ok('block opens course page','Fluid Mechanics I' in T('#view') and 'Ch4 Navier' in T('.ctx'),T('#view'))
    ok('no edit sheet on click',pg.locator('#sf').count()==0); ok('back says week','Week' in T('.wkbar'))
    pg.click('.ctx [data-act=mark][data-s=done]'); pg.wait_for_timeout(80); ok('mark from page',pg.evaluate("__D['blocks/b1'].status")=='done')
    pg.click('.ctx [data-act=block]'); ok('edit block',pg.input_value('#f-topic')=='Ch4 Navier-Stokes'); pg.keyboard.press('Escape')
    pg.click('[data-act=back]'); ok('back to week',pg.locator('.wk').count()==1)
    pg.click('.ev[data-kind=class]'); ok('class opens','MW 2001' in T('.ctx')); pg.click('.ctx [data-act=cls]'); ok('edit class + one date','Only' in T('#sf') or 'ONLY' in T('#sf')); pg.keyboard.press('Escape'); pg.click('[data-act=back]')
    pg.click('.wka .pill[data-kind=exam]'); ok('exam pill opens','Exam' in T('.ctx')); pg.click('[data-act=back]')
    # drag still moves and doesn't open
    b=pg.locator('.ev[data-id=b2]').bounding_box(); pg.mouse.move(b['x']+15,b['y']+10); pg.mouse.down(); pg.mouse.move(b['x']+15,b['y']+50,steps=5); pg.mouse.up(); pg.wait_for_timeout(400)
    ok('drag still moves',pg.evaluate("__D['blocks/b2'].start")!='13:30' or pg.locator('[data-do=yes]').count()==1); ok('drag does not open',pg.locator('.wk').count()==1)
    if pg.locator('[data-do=yes]').count(): pg.click('[data-do=yes]')
    pg.click('#rail [data-v=today]'); pg.click('#view [data-act=open][data-kind=block]'); ok('today row opens','Fluid' in T('#view') and 'Today' in T('.wkbar'))
    # import
    pg.click('[data-act=addfiles]'); fs=[f for f in sorted(glob.glob('files/*')) if not any(x in f for x in('.bak','anki','list.csv','colpkg','notzip'))]
    pg.set_input_files('#f-files',fs); pg.wait_for_timeout(300)
    wait(pg,"![...document.querySelectorAll('.job .bar')].length",timeout=60000); print(T('#jobs')); pg.screenshot(path='2import.png')
    M=pg.evaluate("Object.entries(__D).filter(([k])=>/^materials\\/[^/]+$/.test(k)).map(([k,v])=>({id:k,...v}))"); by={m['name']:m for m in M}
    ok('6 files saved',len(M)==6,list(by)); ok('30 pages',by['Lecture 2 Boundary layers']['unitCount']==30); ok('scan = exam, no text',by['FM1_Klausur_WS24']['kind']=='exam' and by['FM1_Klausur_WS24']['textStatus']=='none')
    ok('pptx order+notes',(lambda u:u[0]['text'].startswith('Slide title 4') and 'Remember' in u[0]['text'] and len(u)==4)(pg.evaluate(f"__D['{by['Exercise 3']['id']}/parts/0'].units")))
    u=pg.evaluate(f"__D['{by['Chapter']['id']}/parts/0'].units"); ok('docx sections',[x['label'] for x in u]==['Start','Momentum','Energy'] and 'cell A\ncell B' in u[1]['text'],u)
    ok('page numbers kept',pg.evaluate(f"__D['{by['Lecture 2 Boundary layers']['id']}/parts/0'].units[16]")['label']=='page 17')
    ok('md sections',[x['label'] for x in pg.evaluate(f"__D['{by['Formula notes']['id']}/parts/0'].units")]==['Bernoulli','Limits'])
    pg.set_input_files('#f-files',fs[:0]+['files/Lecture 2 Boundary layers.pdf']); wait(pg,"document.querySelector('.job').innerText.includes('Already')"); ok('duplicate refused',True)
    pg.click('summary'); pg.fill('#f-ptitle','My paste'); pg.fill('#f-ptext','Hello world, this is pasted.'); pg.click('[data-do=text]'); wait(pg,"Object.values(__D).some(x=>x.name==='My paste')"); ok('paste text',True)
    # failure leaves nothing
    n0=len(B); pg.evaluate("window.__failSet='materials/'"); open('files/Lecture 9.txt','w').write('some real text here that is long'); 
    import shutil; shutil.copy('files/Lecture 2 Boundary layers.pdf',TMP+'/Other.pdf'); open(TMP+'/Other.pdf','ab').write(b'\n%x')
    pg.set_input_files('#f-files',[TMP+'/Other.pdf']); wait(pg,"document.querySelector('.job').innerText.includes('could not')"); pg.wait_for_timeout(200); ok('failed save cleans up',len(B)==n0); pg.evaluate("window.__failSet=null"); os.remove('files/Lecture 9.txt')
    pg.keyboard.press('Escape'); pg.locator('.files').scroll_into_view_if_needed(); pg.screenshot(path='3course.png',full_page=False)
    pg.click('.kinds [data-k=exam]'); ok('filter',pg.locator('.file').count()==1); pg.click('.kinds [data-k=all]')
    # reader
    pg.click('.file button:has-text("Boundary")'); pg.wait_for_selector('.pg canvas'); pg.wait_for_timeout(500); pg.screenshot(path='4reader.png')
    ok('only near pages drawn',pg.locator('.pg canvas').count()<8)
    pg.fill('#rd-p','20'); pg.keyboard.press('Enter'); pg.wait_for_timeout(900); ok('jump to 20',pg.input_value('#rd-p')=='20' and pg.evaluate("document.querySelector('.pg[data-p=\"20\"] canvas')!=null"),pg.input_value('#rd-p')); pg.screenshot(path='5p20.png')
    pg.click('#rd-in'); pg.wait_for_timeout(600); ok('zoom keeps page',pg.input_value('#rd-p')=='20'); pg.evaluate("StudyDesk.render()"); ok('live render keeps reader',pg.locator('.pg canvas').count()>0)
    pg.click('#rd-mode [data-m=text]'); pg.wait_for_selector('.rd-text'); ok('text at same page',pg.evaluate("(()=>{const b=document.querySelector('#rd-body').getBoundingClientRect(),s=document.querySelector('[data-n=\"20\"]').getBoundingClientRect();return Math.abs(s.top-b.top)<40})()"))
    pg.keyboard.press('Escape'); ok('escape closes reader',pg.locator('#reader').count()==0 and 'Fluid' in T('#view'))
    pg.click('.file button:has-text("Boundary")'); pg.wait_for_selector('.pg canvas'); pg.wait_for_timeout(400); ok('reopens on last page',pg.input_value('#rd-p')=='20',pg.input_value('#rd-p')); pg.click('#rd-x')
    pg.click('.file button:has-text("latin")'); pg.wait_for_selector('.rd-text'); ok('accents + html shown as text','Résumé' in T('.rd-text') and '<script>' in T('.rd-text') and not pg.evaluate("window.hacked")); pg.click('#rd-x')
    # edit, delete
    pg.click('.file:has-text("Chapter") [data-act=fileedit]'); pg.fill('#f-name','Chapter 5'); pg.select_option('#f-kind','notes'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(100); ok('rename+category','Chapter 5' in T('.files'))
    pg.click('.file:has-text("Klausur") [data-act=fileedit]'); pg.click('[data-do=delete]'); pg.click('[data-do=yes]'); pg.wait_for_timeout(300); ok('delete removes file + original','Klausur' not in T('.files') and len(B)==n0-1)
    # reload: everything persists
    pg.evaluate("localStorage.removeItem('sd-view')"); pg.reload(); pg.wait_for_selector('#rail'); pg.click('#rail [data-v=exams]'); pg.wait_for_timeout(200); ok('file count in Exams','6 files' in T('#view') or 'Flashcards' in T('#view')); pg.click('.substrip[data-id=fm1]'); ok('files persist',pg.locator('.file').count()==6,pg.locator('.file').count())
    # regressions
    pg.click('.hub-tile[data-act=fcards]'); ok('flashcards','Q?' in T('#view')); pg.click('[data-act=fcflip]'); pg.click('.fcg.good'); pg.wait_for_timeout(100); ok('grading',pg.evaluate("__D['cardstate/k-0'].reps")==1); pg.click('.wkbar [data-act=subject]'); ok('cards back to course + back label','Exams' in T('.wkbar'))
    pg.click('.hub-tile[data-act=summaries]'); ok('summaries','Ch1' in T('#sf')); pg.keyboard.press('Escape')
    pg.click('#rail [data-v=progress]'); ok('progress','By subject' in T('#view')); pg.click('#undoBtn'); pg.wait_for_timeout(200); pg.click('#rail [data-v=month]'); ok('month',pg.locator('.mo').count()>0)
    pg.click('[data-act=more]'); ok('history lists files','Added file' in T('#sf')); pg.keyboard.press('Escape')
    # wide + dark
    pg.emulate_media(color_scheme='dark'); pg.set_viewport_size(dict(width=1200,height=800)); pg.click('#rail [data-v=week]'); pg.click('.ev[data-id=b1]'); pg.screenshot(path='6dark.png')
    pg.set_viewport_size(dict(width=360,height=700)); ok('no sideways overflow at 360',pg.evaluate("document.querySelector('#view').scrollWidth<=document.querySelector('#view').clientWidth")); pg.screenshot(path='7narrow.png')
    print('errors:',errs); finish(); br.close()
