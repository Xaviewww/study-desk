"""Shared by every test: a small web server for the app, a pretend database and file storage (mock.js), and test data.
seed: two courses. FULL: a full semester with every kind of record. mockOf(data) gives the script to add to a page."""
import http.server,threading,json,uuid,os,sys,datetime,glob,tempfile
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); APP=os.path.dirname(HERE); B={}; SAVED=[] # B: stored files, SAVED: downloads
CSP="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:"
t=datetime.date.today(); mon=t-datetime.timedelta(days=t.weekday()); d=lambda n:(mon+datetime.timedelta(days=n)).isoformat()
seed={'subjects/fm1':dict(code='FM I',name='Fluid Mechanics I',color='#1C7ED6',order=1),'subjects/ht':dict(code='HT',name='Heat Transfer',color='#D9480F',order=2),
'blocks/b1':dict(subject='fm1',topic='Ch4 Navier-Stokes',date=t.isoformat(),start='10:30',end='12:00',plannedH=1.5,status='planned'),
'blocks/b2':dict(subject='ht',topic='Conduction',date=d(3),start='13:30',end='15:00',plannedH=1.5,status='planned'),
'classes/c1':dict(subject='ht',title='HT lecture',weekday=t.weekday()+1,start='14:00',end='15:30',location='MW 2001',exceptions=[]),
'exams/e1':dict(subject='fm1',date=(t+datetime.timedelta(days=80)).isoformat(),time='10:00',effortH=40),'exams/e2':dict(subject='ht',date=d(4),time=None,effortH=30),
'decks/k':dict(subject='fm1',name='Knowledge',order=0,cardCount=1),'cards/k-0':dict(deck='k',subject='fm1',topic='T',order=0,front='Q?',back='<p>A</p>',years=['core'],examCount=0),
'summaries/s1':dict(subject='fm1',title='Ch1',url='https://claude.ai/x',order=1),'meta/settings':dict(rules={}),'topics/t1':dict(subject='fm1',title='T',status='doing',order=1)}
os.makedirs(HERE+'/files',exist_ok=True); os.chdir(HERE)
mockOf=lambda data:open(HERE+'/mock.js').read().replace('__SEED__',json.dumps(data))
mock=mockOf(seed)
TMP=tempfile.mkdtemp(prefix='study-desk-')
def browser(pw,**k):
    """The installed Chrome; set CHROME to the path of another Chromium."""
    p=os.environ.get('CHROME'); return pw.chromium.launch(executable_path=p,**k) if p else pw.chromium.launch(channel='chrome',**k)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'} # Windows may not know them
    def __init__(s,*a): super().__init__(*a,directory=APP)
    def log_message(s,*a): pass
    def end_headers(s): s.send_header('Content-Security-Policy',CSP); super().end_headers()
    def out(s,b,ty='text/plain',c=200): s.send_response(c); s.send_header('Content-Type',ty); s.send_header('Content-Length',str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_POST(s):
        if s.path=='/up': i=uuid.uuid4().hex; B[i]=s.rfile.read(int(s.headers['Content-Length'])); s.out(i.encode())
        elif s.path.startswith('/save/'): open(TMP+'/'+s.path[6:],'wb').write(s.rfile.read(int(s.headers['Content-Length']))); SAVED.append(s.path[6:]); s.out(b'')
        else: B.pop(s.path.split('/')[-1],None); s.out(b'')
    def do_GET(s):
        if s.path=='/list': return s.out(json.dumps(list(B)).encode(),'application/json')
        if s.path.startswith('/_blob/'):
            b=B.get(s.path[7:]); return s.out(b or b'',"application/pdf",200 if b else 404)
        super().do_GET()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8123),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
bad=0
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
def ok(n,c,x=''):
    global bad; print(('ok  ' if c else 'FAIL'),n,x if not c else ''); bad+=not c

d2=lambda n:(t+datetime.timedelta(days=n)).isoformat(); mon=t-datetime.timedelta(days=t.weekday())
FULL={'subjects/gen':dict(code='Light',name='Light tasks',color='#7A8894',order=999)}
for i,(a,b) in enumerate((('fm1','FM I'),('ace','ACE'),('ht','HT'),('ase','ASE'))): FULL['subjects/'+a]=dict(code=b,name=b+' name & co',color='#1C7ED6',order=i+1)
FULL|={'exams/e1':dict(subject='fm1',date=d2(20),time='10:30',effortH=70,effortText='70 h',notes='Same day <b>',status='Retake',durationMin=None),'exams/e2':dict(subject='ace',date=d2(-4),time=None,effortH=20,effortText='~20 h',status='x',notes=''),'exams/e3':dict(subject='ht',date=d2(2),time=None,effortH=None,notes='',status='Postponed to next'),'exams/e4':dict(subject='gen',date=d2(1),time='14:00',effortH=10)}
n=0
for w in range(-2,6):
    for k in range(6):
        for s,e in (('10:30','12:00'),('13:30','15:15'),('15:30','17:00')):
            n+=1; dt=(mon+datetime.timedelta(days=7*w+k)); p=dt<t; st=['done','partial','skipped','planned'][n%4] if p else 'planned'
            FULL[f'blocks/b{n:03}']=dict(subject=['fm1','ace','ht','ase','gen'][n%5],topic='T%d'%n if n%3 else '',date=dt.isoformat(),start=s,end=e,plannedH=1.5,actualH={'done':1.5,'partial':.5,'skipped':0}.get(st),status=st,note='note' if n%7==0 else '')
FULL|={'classes/c1':dict(subject='ht',title='Lecture',weekday=t.weekday()+1,start='14:00',end='15:30',location='MW',exceptions=[dict(date=d2(7),type='cancel'),dict(date=d2(14),type='move',toDate=d2(15),start='08:00',end='09:30')]),
'commitments/k1':dict(kind='leisure',title='Free evening',weekday=2,start='17:00',end='23:59'),'commitments/k2':dict(kind='sport',title='Sport',weekday=2,start='20:00',end='21:30'),'commitments/k3':dict(kind='rest',title='Rest day',weekday=7,start='00:00',end='23:59'),
'milestones/m1':dict(title='ASE, HT content done; ACE topics (FM I)',date=d2(5),order=1,status='open',short='Content'),'milestones/m2':dict(title='Check mornings',date=d2(-5),order=2,status='open'),'milestones/m3':dict(title='FM I practice',date=d2(3),endDate=d2(5),order=3,status='done'),'milestones/m4':dict(title='No date ACE',date='',order=4,status='open',doneFor=['ace'],subjects=['ace','ht']),
'topics/t1':dict(subject='fm1',title='Ch1',order=2,status='doing',note='n'),'topics/t2':dict(subject='fm1',title='Ch2',order=1,status='done'),'topics/t3':dict(subject='ace',title='A',order=1,status='todo'),
'periods/p1':dict(start=d2(-3),end=d2(30),plan='Plan A',hours={}),'log/l1':dict(date=d2(-1),subject='fm1',done='did',next='nx',hours=2),'log/l2':dict(date=d2(-2),dateText='2 days ago',label='Lab',done='x',subject=None),
'reviews/'+(mon-datetime.timedelta(days=7)).isoformat():dict(week=(mon-datetime.timedelta(days=7)).isoformat(),marks=dict(fm1='no',ace='yes'),hours=12,mornings=3,line='ok',onTrack='yes'),'reviews/'+(mon-datetime.timedelta(days=14)).isoformat():dict(week=(mon-datetime.timedelta(days=14)).isoformat(),marks=dict(fm1='no'),hours=10,mornings=2,line=''),
'history/h1':dict(ts='2026-11-04T14:10:00+01:00',actor='claude',action='update',collection='exams',docId='e1',group='g1',summary='Changed exam',before=None,after=None),
'meta/settings':dict(calendarEnd=d2(90),contingency=['Cut 1','Cut 2'],planDocUrl='https://claude.ai/x',rules=dict(behindHours=1,crossWeeks=2,dayMaxH=4,placedShortDays=42,spikeFactor=1.1,unevenWeekFactor=1.1,weeklyCapacityH=20),studyHours=[dict(start='10:30',end='12:00',weekdays=[1,2,3,4,5]),dict(start='13:30',end='17:00',weekdays=[1,2,3,4,5])]),
'decks/fm1-k':dict(subject='fm1',name='Knowledge',order=0,cardCount=3),'decks/ace-a':dict(subject='ace',name='Anki',order=0,cardCount=1,origin='imported'),'decks/ace-b':dict(subject='ace',name='Mine',order=1,cardCount=0,origin='manual'),
'materials/x1':dict(subject='fm1',name='L2.pdf',kind='lecture',format='pdf',unit='page',unitCount=3,emptyUnits=1,textStatus='partial',bytes=2300000,assetId='q',parts=0),'materials/x2':dict(subject='fm1',name='L10',kind='exam',format='docx',unit='section',unitCount=1,textStatus='ok',bytes=900,parts=0),
'summaries/s1':dict(subject='fm1',title='Ch 1',order=1,url='https://a.b/c',sections=[dict(heading='H',content='text',source='page 1',pages=[1])],material='x1',materialName='L2.pdf'),'summaries/s2':dict(subject='fm1',title='Ch 2',order=2,url='https://a.b/d')}
for i in range(3): FULL[f'cards/fm1-k-{i:03}']=dict(deck='fm1-k',subject='fm1',topic='T%d'%(i%2),order=i,front='<b>Q%d</b>'%i,back='<p>A</p>',years=['w25','core'],examCount=2,highYield=i==1)
FULL['cards/ace-a-000']=dict(deck='ace-a',subject='ace',topic='g',order=0,front='q',back='a',years=[],examCount=0); FULL['cardstate/fm1-k-001']=dict(due=d2(-2),known=True,reviewCount=3,reps=3,ease=2.5,intervalDays=22,last=d2(-24)); FULL['cardstate/fm1-k-002']=dict(due=d2(9),known=False,reviewCount=1,reps=1,ease=2.5,intervalDays=9)

def finish(): print('FAILED',bad)
def wait(pg,js,timeout=30000): # wait_for_function needs eval, which the app's security policy forbids
    import time
    end=time.time()+timeout/1000
    while time.time()<end:
        if pg.evaluate('()=>!!('+js+')'): return
        time.sleep(.1)
    raise Exception('timeout: '+js)
