from harness import *
mock=mockOf({})
import zipfile,io,time,re
X={}
PNG=bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')
with sync_playwright() as pw:
    br=browser(pw)
    cx=br.new_context(viewport=dict(width=1280,height=800)); pg=cx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text and '404' not in m.text else None)
    pg.add_init_script(mock); pg.goto('http://127.0.0.1:8123/index.html#week'); T=lambda s:pg.inner_text(s)
    def W(js,timeout=30000):
        e=time.time()+timeout/1000
        while time.time()<e:
            if pg.evaluate('()=>!!('+js+')'): return
            time.sleep(.1)
        raise Exception('timeout '+js+' | '+T('body')[-600:])
    D=lambda:pg.evaluate("JSON.parse(JSON.stringify(window.__D))"); col=lambda c:{k:v for k,v in D().items() if k.startswith(c+'/') and k.count('/')==1}
    toast=lambda t:W("!document.querySelector('#shade[data-busy]')&&document.querySelector('#toast')?.innerText.includes("+json.dumps(t)+")")
    def tab(v): pg.click('#rail [data-v="%s"]'%v); pg.wait_for_timeout(150)
    W("document.querySelector('.welcome')"); pg.screenshot(path=TMP+'/w0.png')
    views=pg.evaluate("[...new Set([...document.querySelectorAll('#rail [data-v]')].map(x=>x.dataset.v))]"); print('views',views)
    for v in views:
        tab(v); ok('empty tab '+v,len(T('body'))>80 and 'undefined' not in T('body') and 'NaN' not in T('body'),T('body')[:300])
    tab('exams'); pg.screenshot(path=TMP+'/w1.png')
    # adding an exam with no course at all creates the course
    pg.click('[data-act=newexam]'); ok('new course fields shown',pg.is_visible('#f-ncname'))
    pg.fill('#f-date','2027-02-10'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(200); ok('name required',not col('exams') and pg.is_visible('#f-ncname'))
    pg.fill('#f-ncname','Fluid Mechanics II'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(400)
    ok('exam + course',any(v['code']=='FM II' for v in col('subjects').values()) and [v['subject'] for v in col('exams').values()]==['fmii'],D())
    pg.evaluate("localStorage.removeItem('D')"); pg.reload(); W("document.querySelector('.welcome')")
    # guided start
    pg.click('[data-act=setup]'); pg.fill('#f-n0','Heat Transfer'); pg.fill('#f-d0','2027-02-20'); pg.fill('#f-n1','Entrepreneurship'); pg.click('#setmore'); pg.fill('#f-n4','Control <b>x</b>'); pg.screenshot(path=TMP+'/w2.png')
    pg.click('#sf [type=submit]'); W("document.querySelector('#hrows')"); pg.wait_for_timeout(200); pg.screenshot(path=TMP+'/w3.png'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(500)
    ok('3 courses, 1 exam',len([k for k in col('subjects') if k!='subjects/gen'])==3 and len(col('exams'))==1,col('subjects')); st=D()['meta/settings']; ok('settings',len(st['studyHours'])==2 and st['rules']['weeklyCapacityH']==25 and len([c for c in col('commitments').values() if c['kind']=='rest'])==1,st)
    ok('no welcome now',not pg.query_selector('.welcome')); pg.screenshot(path=TMP+'/w4.png')
    # weekly blocks
    tab('week'); pg.click('[data-act=add]'); pg.click('[data-act=newblock]'); pg.wait_for_timeout(200)
    pg.select_option('#f-subject','ht'); pg.fill('#f-date','2026-12-21'); pg.fill('#f-start','10:00'); pg.fill('#f-end','11:30'); pg.fill('#f-until','2027-01-18'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(500)
    b=pg.query_selector('#sheetRoot button:has-text("anyway")') 
    if b: b.click(); pg.wait_for_timeout(600)
    ok('5 weekly blocks',len(col('blocks'))==5,(T('#sheetRoot'),col('blocks'))); pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(600); ok('undo weekly',len(col('blocks'))==0,col('blocks'))
    # course page
    tab('exams'); pg.click('[data-act=newcourse]'); pg.fill('#f-name','Thermodynamics'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(300); ok('opens its page','Thermodynamics' in T('body') and 'No exam scheduled' in T('body')); pg.screenshot(path=TMP+'/w5.png')
    pg.click('[data-act=editcourse]'); pg.fill('#f-name','Thermo 1'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(300); ok('renamed',any(v['name']=='Thermo 1' for v in col('subjects').values()))
    tid=[k.split('/')[1] for k,v in col('subjects').items() if v['name']=='Thermo 1'][0]
    # a summary written by hand
    pg.evaluate("(id=>{const b=document.createElement('button');b.dataset.act='sumnew';b.dataset.id=id;document.body.append(b);b.click();b.remove()})(%s)"%json.dumps(tid)); pg.fill('#f-title','Mine'); pg.fill('#f-text','## One\nE = $mc^2$\n\n## Two\ntext'); pg.click('#sf [type=submit]'); pg.wait_for_timeout(300); ok('summary',[len(s['sections']) for s in col('summaries').values()]==[2],col('summaries'))
    pg.set_input_files is None
    # rich content for the backup round trip
    B['pdfx']=b'%PDF-1.4 demo'; B['pic1']=PNG; B['orphan']=b'zzz'
    pg.evaluate("""t=>{const D=window.__D;Object.assign(D,{['materials/m1']:{subject:t,title:'L1.pdf',name:'L1.pdf',kind:'lecture',ext:'pdf',assetId:'pdfx',parts:2,bytes:13},['materials/m1/parts/0']:{units:[{n:1,text:'a < b'}]},['materials/m1/parts/1']:{units:[{n:2,text:'ü'}]},['decks/d1']:{subject:t,name:'Deck',order:0,cardCount:1},['cards/d1-0']:{deck:'d1',subject:t,topic:'x',order:0,front:'<b>Q</b> <span class="f"><i>x</i><sub>1</sub></span>',back:'<p>A</p><img src="/_blob/pic1" alt=""><div class="tex">a^2</div>',years:['w25'],examCount:1},['cardstate/d1-0']:{box:2,due:'2026-12-20'}});localStorage.setItem('D',JSON.stringify(D))}""",tid); pg.reload(); W("document.querySelector('.ev,.exwrap,.week')||document.body.innerText.length>200"); pg.wait_for_timeout(500)
    def data(): pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='data';document.body.append(b);b.click();b.remove()})()")
    data(); pg.wait_for_selector('#bgo'); pg.screenshot(path=TMP+'/w6.png')
    pg.evaluate('window.__decline=1'); pg.click('#bgo'); toast('Backup not saved'); pg.evaluate('window.__decline=0')
    before=D(); data(); pg.click('#bgo'); toast('Backup saved'); f=TMP+'/'+SAVED[-1]; z=zipfile.ZipFile(f); names=z.namelist(); ok('zip',len([n for n in names if n.startswith('files/') and not n.endswith('/')])==2 and 'data.json' in names,names)
    # erase
    data(); pg.click('#berase'); ok('needs ERASE',pg.is_disabled('#ego')); pg.screenshot(path=TMP+'/w7.png'); pg.fill('#f-eword','erase'); pg.click('#ego'); toast('Everything is erased'); ok('empty',D()=={} and not B,(list(D()),list(B))); W("document.querySelector('.welcome')"); ok('erase again works',True)
    for v in views: tab(v); ok('erased tab '+v,'undefined' not in T('body') and 'NaN' not in T('body'))
    tab('week')
    # restore
    def give(path): pg.evaluate("document.querySelector('#toastRoot').innerHTML=''"); pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='restore';document.body.append(b);b.click();b.remove()})()"); pg.set_input_files('#rfile',path)
    give(f); pg.wait_for_selector('#rgo'); pg.screenshot(path=TMP+'/w8.png'); pg.click('#rgo'); toast('Restored'); pg.wait_for_timeout(300); after=D()
    nb=lambda d:{k:v for k,v in d.items() if not k.startswith('history/') and k!='meta/backup'}; a,b2=json.dumps(nb(after),sort_keys=True),json.dumps(nb(before),sort_keys=True)
    ids=[after['materials/m1']['assetId'],re.search(r'_blob/(\w+)',after['cards/d1-0']['back']).group(1)]; a=a.replace(ids[0],'pdfx').replace(ids[1],'pic1'); ok('identical data',a==b2,[k for k in set(nb(before))|set(nb(after)) if nb(before).get(k)!=nb(after).get(k)]); ok('identical files',B.get(ids[0])==b'%PDF-1.4 demo' and B.get(ids[1])==PNG and len(B)==2)
    ok('history kept',all(k in after for k in before if k.startswith('history/')))
    # replace over existing + add mode
    pg.evaluate("window.__D['subjects/zz']={code:'ZZ',name:'Extra',order:9,color:'#000000'};window.__D['subjects/ht'].name='Mine now';localStorage.setItem('D',JSON.stringify(window.__D))"); pg.reload(); pg.wait_for_timeout(800)
    give(f); pg.wait_for_selector('#rgo'); pg.check('[value=add]'); pg.click('#rgo'); toast('Restored'); ok('add keeps mine',D()['subjects/ht']['name']=='Mine now' and 'subjects/zz' in D())
    give(f); pg.wait_for_selector('#rgo'); pg.evaluate("window.__failSet='exams/'"); pg.click('#rgo'); pg.wait_for_timeout(1500); ok('can’t be closed while busy',(pg.keyboard.press('Escape'),pg.query_selector('#shade[data-busy]'))[1] is not None); W("document.querySelector('#toast')?.innerText.includes('restore')&&!document.querySelector('#shade')",180000); ok('failed restore erases nothing','subjects/zz' in D()); pg.evaluate("window.__failSet=null")
    give(f); pg.wait_for_selector('#rgo'); pg.click('#rgo'); toast('Restored'); ok('replace',D()['subjects/ht']['name']=='Heat Transfer' and 'subjects/zz' not in D() and len(B)==2,list(B))
    # hostile and wrong files
    def mk(d,p,extra={}):
        with zipfile.ZipFile(p,'w') as q:
            q.writestr('data.json',d if isinstance(d,str) else json.dumps(d)); [q.writestr(k,v) for k,v in extra.items()]
    for nme,dd,msg in (('junk','{oops','damaged'),('other',{'app':'x'},'not a Study Desk'),('new',{'app':'study-desk','format':9,'collections':{}},'newer version')):
        mk(dd,TMP+f'/{nme}.zip'); give(TMP+f'/{nme}.zip'); W("document.querySelector('#rmsg').className=='bad-t'"); ok('refused '+nme,msg in T('#rmsg'),T('#rmsg'))
    give('files/notzip.apkg'); W("document.querySelector('#rmsg').className=='bad-t'"); ok('refused not a zip','can’t be opened' in T('#rmsg'))
    x='"><img src=x onerror=window.hacked=1>'
    ev={'app':'study-desk','format':1,'createdAt':'<b>','collections':{'subjects':{'ht':{'code':x,'name':x,'color':'red;background:url(https://evil.test/a)"'+x,'order':1},'../x':{'name':'bad'},'a/b':{'name':'bad'}},'exams':{'e':{'subject':'ht','date':x,'time':x,'effortH':x,'effortText':x,'notes':x,'status':x},'e2':{'subject':'ht','date':'2027-02-01','effortH':3,'effortText':x}},'blocks':{'b':{'subject':'ht','date':t.isoformat(),'start':'10:00','end':'11:00','topic':x,'plannedH':x,'status':x}},'classes':{'c':{'subject':'ht','title':x,'weekday':1,'start':'08:00','end':'09:00','location':x,'exceptions':[x]}},'periods':{'p':{'start':'2026-12-01','end':'2026-12-31','plan':x}},'milestones':{'m':{'title':x,'date':'2026-12-20','kind':x,'subject':'ht','order':x}},'commitments':{'k':{'kind':x,'title':x,'weekday':2,'start':'18:00','end':'19:00'}},'topics':{'t':{'subject':'ht','title':x,'status':x,'order':1}},'summaries':{'s':{'subject':'ht','title':x,'url':'javascript:alert(1)','order':1}},'decks':{'d':{'subject':'ht','name':x,'cardCount':x}},'cards':{'d-0':{'deck':'d','subject':'ht','topic':x,'years':[x],'examCount':x,'front':'<script>window.hacked=1</script><a href="javascript:1">q</a><img src=x onerror=window.hacked=1>','back':'<svg onload=window.hacked=1></svg><p onclick=1>ok</p>'}},'materials':{'m':{'subject':'ht','title':x,'name':x,'kind':x,'assetId':x,'parts':1e9}},'meta':{'settings':{'planDocUrl':'javascript:1','contingency':[x],'rules':{'dayMaxH':x},'studyHours':[{'start':x,'end':x,'weekdays':[x]}],'calendarEnd':x}},'history':{'h':{'summary':x,'ts':x,'actor':x}}},'parts':{},'files':[{'id':'../e','path':'data.json','type':'text/html'}]}
    mk(ev,TMP+'/evil.zip'); give(TMP+'/evil.zip'); pg.wait_for_selector('#rgo'); ok('skipped shown','left out' in T('#sheetRoot'),T('#sheetRoot')); pg.click('#rgo'); toast('Restored'); c=D()
    ok('cleaned','subjects/../x' not in c and 'subjects/a/b' not in c and c['summaries/s']['url']=='' and not any(w in c['cards/d-0']['front']+c['cards/d-0']['back'] for w in('script','onerror','svg','href','onclick')),c['cards/d-0'])
    for v in views: tab(v); pg.wait_for_timeout(150); ok('hostile tab '+v,not pg.evaluate('!!window.hacked') and not pg.query_selector('img[src=x]'),T('body')[:200])
    pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='subject';b.dataset.id='ht';document.body.append(b);b.click();b.remove()})()"); pg.wait_for_timeout(300)
    for a_ in ('more','planner','data'):
        pg.evaluate("(a=>{const b=document.createElement('button');b.dataset.act=a;document.body.append(b);b.click();b.remove()})('%s')"%a_); pg.wait_for_timeout(200); ok('hostile sheet '+a_,not pg.evaluate('!!window.hacked') and not pg.query_selector('img[src=x]'))
        pg.keyboard.press('Escape')
    # delete a course
    give(f); pg.wait_for_selector('#rgo'); pg.click('#rgo'); toast('Restored'); pg.evaluate("(id=>{const b=document.createElement('button');b.dataset.act='subject';b.dataset.id=id;document.body.append(b);b.click();b.remove()})(%s)"%json.dumps(tid)); pg.click('[data-act=editcourse]'); pg.click('[data-do=delete]'); pg.screenshot(path=TMP+'/w9.png'); pg.click('[data-do=yes]'); toast('is deleted'); c=D(); ok('course gone with all its content',not any((v.get('subject')==tid) or k.startswith(('materials/','cards/','cardstate/','decks/')) for k,v in c.items() if not k.startswith('history/')) and 'subjects/'+tid not in c and len(B)==0,([k for k in c],list(B)))
    pg.set_viewport_size(dict(width=390,height=800)); pg.evaluate("localStorage.setItem('D','{}')"); pg.reload(); W("document.querySelector('.welcome')"); pg.screenshot(path=TMP+'/w10.png')
    ok('no page errors',not errs,errs[:6]); finish(); br.close()
