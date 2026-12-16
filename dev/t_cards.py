from harness import *
with sync_playwright() as pw:
    br=browser(pw)
    cx=br.new_context(viewport=dict(width=430,height=860),device_scale_factor=2,has_touch=True,is_mobile=True,user_agent=UA); pg=cx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'fonts' not in m.text and 'ERR_' not in m.text else None)
    ctx=pg.context; ctx.grant_permissions(['clipboard-read','clipboard-write'],origin='http://127.0.0.1:8123')
    pg.add_init_script(mock); pg.goto('http://127.0.0.1:8123/index.html#week'); pg.wait_for_selector('.ev')
    T=lambda s:pg.inner_text(s); import re,time
    def W(js,timeout=30000):
        e=time.time()+timeout/1000
        while time.time()<e:
            if pg.evaluate(js): return
            pg.wait_for_timeout(40)
        raise Exception('timeout '+js+' | '+T('body')[-400:])
    clip=lambda: pg.evaluate("navigator.clipboard.readText()")
    DB=lambda pre: pg.evaluate("p=>Object.entries(__D).filter(([k])=>k.startsWith(p)).map(([k,v])=>({id:k,...v}))",pre)
    pg.tap('.ev[data-id=b1]'); ok('touch: block opens','Fluid' in T('#view')); CARDS=lambda: [c for c in DB('cards/') if c['id']!='cards/k-0']
    pg.tap('[data-act=addcards]'); pg.wait_for_selector('#f-front'); ok('16px fields',pg.evaluate("getComputedStyle(document.querySelector('#f-front')).fontSize")=='16px'); ok('existing deck proposed',pg.input_value('#f-cdeck')=='k')
    pg.select_option('#f-cdeck','new'); pg.fill('#f-cname','My formulas'); pg.fill('#f-front','Define $Re$ and the cost $5 and $6 <b>x</b>'); pg.fill('#f-back','It is $\\frac{\\rho U L}{\\mu}$ or `UL/ν`\n- **inertia**\n- viscosity\n$$a=b$$'); pg.screenshot(path='g1.png'); pg.tap('#sf [type=submit]'); W("document.querySelector('#cmsg').innerText.includes('1 card')")
    c=CARDS()[0]; ok('written card: formulas, dollars, escaped',c['front']=='Define <span class="texi">Re</span> and the cost $5 and $6 &lt;b&gt;x&lt;/b&gt;' and '<span class="texi">\\frac{\\rho U L}{\\mu}</span>' in c['back'] and '<li><b>inertia</b></li>' in c['back'] and '<div class="tex">a=b</div>' in c['back'],c)
    pg.fill('#f-front','Second?'); pg.fill('#f-back','Yes'); pg.tap('#sf [type=submit]'); W("document.querySelector('#cmsg').innerText.includes('2 cards')"); ok('same deck, count follows',len({x['deck'] for x in CARDS()})==1 and [d['cardCount'] for d in DB('decks/') if d.get('origin')]==[2]); pg.tap('#sf [data-act=close]')
    pg.tap('.hub-tile[data-act=decks]'); pg.tap('#sf .grow:has-text("My formulas")'); pg.tap('[data-act=fcflip]'); pg.wait_for_selector('.fcard .katex'); pg.wait_for_timeout(200); pg.screenshot(path='g2.png')
    pg.tap('[data-act=cardedit]'); pg.wait_for_selector('#f-front'); ok('edit shows typed text','\\(Re\\)' in pg.input_value('#f-front') and '```latex' in pg.input_value('#f-back') and '- **inertia**' in pg.input_value('#f-back'),pg.input_value('#f-back')); before=CARDS()[0]['back']; pg.fill('#f-front','Define $Re$!'); pg.tap('#sf [type=submit]'); pg.wait_for_timeout(100); ok('edit saved, answer unchanged',CARDS()[0]['front'].endswith('!') and CARDS()[0]['back']==before,[before,CARDS()[0]['back']])
    pg.tap('[data-act=cardedit]'); pg.wait_for_selector('#f-front'); pg.tap('[data-do=delete]'); pg.wait_for_timeout(150); ok('delete card + count',len(CARDS())==1 and [d['cardCount'] for d in DB('decks/') if d.get('origin')]==[1] and 'Second?' in T('#view')); pg.tap('#toast [data-act=undo]'); pg.wait_for_timeout(300); ok('undo delete',len(CARDS())==2 and [d['cardCount'] for d in DB('decks/') if d.get('origin')]==[2]); pg.tap('.wkbar [data-act=subject]')
    for f in ('anki_old','anki_new'):
        n0=len(CARDS()); pg.tap('[data-act=addcards]'); pg.wait_for_selector('#f-front'); pg.tap('[data-cm=import]'); pg.set_input_files('#f-cfile',f'files/{f}.apkg'); pg.wait_for_selector('#cgo',timeout=30000); ok(f+': counts','Import 8 cards' in T('#cgo') and '1 card already' in T('#sf') and '1 image occlusion' in T('#sf') and '1 incomplete' in T('#sf'),T('#sf'))
        if f=='anki_old': pg.screenshot(path='g3.png')
        pg.uncheck('#sf label:has-text("French") input'); ok('deck choice','Import 6 cards' in T('#cgo')); b0=len(B); pg.tap('#cgo'); W("document.querySelector('#toast')?.innerText.includes('Imported 6')",timeout=30000); ok('missing picture told','1 picture could not' in T('#toast')); dk=[d for d in DB('decks/') if d.get('origin')=='imported'][-1]; cs=[c for c in CARDS() if c['deck']==dk['id'][6:]]
        fr={c['front']:c for c in cs}; a=json.dumps(cs,ensure_ascii=False); ok('content',len(cs)==6 and '<b>[…]</b> holds for inviscid flow' in fr and 'Bernoulli holds for <b>[friction?]</b> flow' in fr and fr['What is <b>viscosity</b>?']['topic']=='ch1' and '\\\\tau' in a and '<div class=\\"tex\\">E = mc^2</div>' in a and 'x&lt;y' in a and 'A &lt; B &amp; C' in a,a); ok('picture stored, nothing unsafe',len(B)==b0+1 and '/_blob/' in a and not any(x in a for x in('script','onerror','onclick','javascript','sound')) and not pg.evaluate('window.hacked'),a)
        pg.tap('#toast [data-act=undo]'); pg.wait_for_timeout(700); ok('undo removes cards and picture',len(CARDS())==n0 and len(B)==b0)
    pg.tap('[data-act=addcards]'); pg.wait_for_selector('#f-front'); pg.tap('[data-cm=import]')
    for f,m in (('backup.colpkg','full Anki backup'),('notzip.apkg','can’t be opened'),('empty.txt','empty')): pg.set_input_files('#f-cfile',f'files/{f}'); W("document.querySelector('#cmsg').className=='bad-t'"); ok('error '+f,m in T('#cmsg'),T('#cmsg')); pg.evaluate("document.querySelector('#cmsg').className=''")
    pg.set_input_files('#f-cfile','files/anki.txt'); pg.wait_for_selector('#cgo'); ok('anki text: html, quotes, cloze','Import 3 cards' in T('#cgo') and 'Energy "currency" of the cell' in T('#csample') and pg.input_value('#f-cname')=='Cell',T('#sf')); pg.tap('#cback')
    pg.set_input_files('#f-cfile','files/list.csv'); pg.wait_for_selector('#cgo'); ok('csv','Import 2 cards' in T('#cgo') and 'Question, with comma' in T('#csample')); pg.tap('#cback')
    pg.fill('#f-clist','hund\tdog\nkatze\tcat $x^2$\nhund\tdog again'); pg.tap('#cread'); pg.wait_for_selector('#cgo'); ok('pasted list','Import 2 cards' in T('#cgo')); pg.evaluate("window.__failSet='decks/'"); n0=len(CARDS()); pg.tap('#cgo'); W("document.querySelector('#cmsg')?.innerText.includes('Nothing was imported')",timeout=30000); ok('failure keeps nothing',len(CARDS())==n0); pg.evaluate("window.__failSet=null"); pg.tap('#cgo'); W("document.querySelector('#toast')?.innerText.includes('Imported 2')"); ok('retry works',len(CARDS())==n0+2)
    for w,h,n in ((390,740,'iphone'),(820,1100,'ipad'),(1180,740,'ipad-land')):
        pg.set_viewport_size(dict(width=w,height=h))
        for v in ('week','today','exams','progress','month'): pg.tap(f'#rail [data-v={v}]'); pg.wait_for_timeout(60); ok(f'{n} {v} fits',pg.evaluate("document.querySelector('#view').scrollWidth<=document.querySelector('#view').clientWidth+1"))
        pg.tap('#rail [data-v=week]'); pg.wait_for_timeout(80); pg.screenshot(path=f'h-{n}.png'); pg.tap('.ev[data-id=b1]'); pg.wait_for_timeout(60); ok(f'{n} course fits',pg.evaluate("document.querySelector('#view').scrollWidth<=document.querySelector('#view').clientWidth")); pg.screenshot(path=f'i-{n}.png')
    print('errors:',errs); finish(); br.close()
