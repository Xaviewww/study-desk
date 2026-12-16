from harness import *
mock=mockOf(FULL)
import os
with sync_playwright() as pw:
    br=browser(pw); pg=br.new_page(viewport=dict(width=1280,height=900)); errs=[]; logs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:logs.append(m.text) if m.type=='error' else None)
    reqs=[]; pg.on('request',lambda r:reqs.append(r.url)); pg.add_init_script(mock); pg.goto('http://127.0.0.1:8123/index.html#week'); pg.wait_for_selector('.ev'); D=lambda:pg.evaluate('window.__D')
    ok('no vendor file at the start',not any('/vendor/' in r for r in reqs))
    pg.evaluate("""()=>{StudyDesk.extend({views:{lab:{label:'Lab',at:45,draw:()=>'<h2 id=lab>Hello</h2><button data-act=ping data-x=7>p</button>'},bad:{label:'Bad',draw:()=>{throw Error('planned')}}},actions:{ping:d=>{window.ping=d.x}},
      sections:[{at:35,draw:id=>'<p id=mysec>'+id+'</p>'},{at:36,draw:()=>{throw Error('planned')}}],tiles:[{at:15,draw:()=>({label:'Games',text:'x',act:'ping'})}],add:[{at:50,label:'Trip',act:'ping'}],more:[{at:30,label:'Extra',act:'ping'}],rules:[(c,warn)=>warn({lvl:'info',key:'Mine',text:'from a rule '+c.blocks.length}),()=>{throw Error('planned')}]});StudyDesk.render()}""")
    ok('tab in its place',pg.evaluate("[...document.querySelectorAll('#rail button')].map(b=>b.textContent).join()")=='Bad,Today,Week,Month,Exams,Lab,Progress',pg.inner_text('#rail'))
    pg.click('#rail [data-v=lab]'); pg.click('[data-act=ping]'); ok('view and action',pg.evaluate('window.ping')=='7'); pg.click('#rail [data-v=bad]'); ok('broken view is contained','can’t be shown' in pg.inner_text('#view'))
    pg.evaluate("StudyDesk.run('subject',{id:'fm1'})"); ok('section and tile, broken section contained',pg.inner_text('#mysec')=='fm1' and 'Games' in pg.inner_text('#view') and 'Milestones' in pg.inner_text('#view'))
    pg.click('#rail [data-v=progress]'); ok('rule','from a rule' in pg.inner_text('#view')); pg.click('#rail [data-v=week]'); pg.click('[data-act=add]'); ok('add menu','Trip' in pg.inner_text('#sf')); pg.keyboard.press('Escape'); pg.click('[data-act=more]'); pg.wait_for_selector('#f-paste'); ok('more menu','Extra' in pg.inner_text('#sf'))
    ok('unknown place is refused',pg.evaluate("(()=>{try{StudyDesk.extend({nope:[]});return false}catch(e){return true}})()")); ok('only planned errors',not errs and all('planned' in l or 'ERR' in l or '404' in l for l in logs),[errs,logs[:4]])
    def paste(o): 
        if not pg.query_selector('#f-paste'): pg.click('[data-act=more]'); pg.wait_for_selector('#f-paste')
        pg.evaluate("document.querySelector('#toastRoot').innerHTML=''"); pg.fill('#f-paste',o if isinstance(o,str) else json.dumps(o)); pg.click('[data-do=paste]'); pg.wait_for_timeout(400)
    for nme,o in (('text','{no'),('closed',dict(changes=[dict(op='delete',collection='history',id='h1')])),('proto',dict(changes=[dict(op='set',collection='constructor',id='a',data={})])),('path',dict(changes=[dict(op='delete',collection='blocks',id='a/b')])),('bad date',dict(changes=[dict(op='set',collection='exams',id='z',data=dict(subject='fm1',date='soon'))])),('half',dict(changes=[dict(op='delete',collection='blocks',id='b001'),dict(op='x',collection='blocks',id='b1')]))): paste(o); ok('refused: '+nme,not pg.query_selector('[data-do=yes]') and pg.query_selector('#toast') is not None)
    paste(dict(summary='Move <b>',changes=[dict(op='update',collection='blocks',id='b050',data=dict(start='10:45')),dict(op='set',collection='cards',id='fm1-k-009',data=dict(deck='fm1-k',subject='fm1',topic='x',order=9,front='<img src=x onerror=window.hacked=1>q',back='<b>ok</b><script>window.hacked=1</script>'))])); pg.click('[data-do=yes]'); pg.wait_for_timeout(600); c=D(); ok('applied and cleaned',c['blocks/b050']['start']=='10:45' and c['blocks/b050']['subject'] and c['cards/fm1-k-009']['front']=='q' and c['cards/fm1-k-009']['back']=='<b>ok</b>',c['cards/fm1-k-009']); pg.click('#undoBtn'); pg.wait_for_timeout(700); c=D(); ok('undone together',c['blocks/b050']['start']!='10:45' and 'cards/fm1-k-009' not in c)
    for v in ('today','week','month','exams','progress'): print('    ',v,pg.evaluate("v=>{StudyDesk.V.view=v;StudyDesk.render();const t=performance.now();for(let i=0;i<20;i++)StudyDesk.render();return Math.round((performance.now()-t)/2)/10+' ms a redraw'}",v))
    finish(); br.close()
