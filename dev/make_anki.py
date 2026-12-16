import sqlite3,zipfile,json,io,os,zstandard
from PIL import Image
b=io.BytesIO(); Image.new('RGB',(300,160),'#2F9E44').save(b,'PNG'); PNG=b.getvalue()
B,C,R,O=1111111111111,2222222222222,3333333333333,4444444444444
D1,D2,D3=1700000000001,1700000000002,1700000000003
decks={D1:'Fluids',D2:'Fluids::Bernoulli',D3:'French'}
notes=[(1,B,'What is <b>viscosity</b>?\x1fResistance to shear <i>rate</i><br>\\(\\tau = \\mu \\frac{du}{dy}\\)<script>window.hacked=1</script>',' fluids::ch1 ',[(0,D1)]),
(2,B,'Picture card <img src="dia gram.png" onerror="window.hacked=1">\x1fSee [sound:x.mp3] <div>one</div><div>two</div>','',[(0,D2)]),
(3,C,'{{c1::Bernoulli}} holds for {{c2::inviscid::friction?}} flow\x1fExtra text','',[(0,D2),(1,D2)]),
(4,R,'chien\x1fdog','animaux',[(0,D3),(1,D3)]),
(5,B,'Missing <img src="nope.png">\x1fA &lt; B &amp; C','',[(0,D1)]),
(6,O,'{{c1::image-occlusion:rect:left=.1}}\x1fx','',[(0,D1)]),
(7,B,'No answer\x1f ','',[(0,D1)]),
(8,B,'What is <b>viscosity</b>?\x1fduplicate','',[(0,D1)]),
(9,B,'<anki-mathjax block="true">E = mc^2</anki-mathjax>\x1f[latex]$x&lt;y$[/latex] <a href="javascript:alert(1)">link</a><table><tr><td onclick=x>1</td></tr></table>','',[(0,D1)])]
def base(con):
    con.execute('create table notes(id integer primary key,guid text,mid integer,mod integer,usn integer,tags text,flds text,sfld integer,csum integer,flags integer,data text)')
    con.execute('create table cards(id integer primary key,nid integer,did integer,ord integer,mod integer,usn integer,type integer,queue integer,due integer,ivl integer,factor integer,reps integer,lapses integer,left integer,odue integer,odid integer,flags integer,data text)')
    k=0
    for i,m,f,t,cs in notes:
        con.execute('insert into notes values(?,?,?,0,0,?,?,0,0,0,"")',(i,str(i),m,t,f))
        for o,d in cs: k+=1; con.execute('insert into cards values(?,?,?,?,0,0,0,0,0,0,0,0,0,0,0,0,0,"")',(k,i,d,o))
def dump(con,p): con.commit(); con.close(); d=open(p,'rb').read(); os.remove(p); return d
con=sqlite3.connect('t1.db'); base(con); con.execute('create table col(id integer,models text,decks text)')
con.execute('insert into col values(1,?,?)',(json.dumps({str(B):dict(id=B,name='Basic',type=0),str(C):dict(id=C,name='Cloze',type=1),str(R):dict(id=R,name='Basic (and reversed card)',type=0),str(O):dict(id=O,name='Image Occlusion',type=1)}),json.dumps({str(k):dict(id=k,name=v) for k,v in decks.items()}))); old=dump(con,'t1.db')
z=zipfile.ZipFile('files/anki_old.apkg','w'); z.writestr('collection.anki21',old); z.writestr('collection.anki2',b'x'); z.writestr('media',json.dumps({'0':'dia gram.png'})); z.writestr('0',PNG); z.close()
con=sqlite3.connect('t2.db'); con.create_collation('unicase',lambda a,b:(a.lower()>b.lower())-(a.lower()<b.lower())); base(con)
con.execute('create table notetypes(id integer not null primary key,name text not null collate unicase,mtime_secs integer,usn integer,config blob)'); con.execute('create unique index idx_nt on notetypes(name)')
con.execute('create table decks(id integer primary key not null,name text not null collate unicase,mtime_secs integer,usn integer,common blob,kind blob)'); con.execute('create unique index idx_dn on decks(name)'); con.execute('create table col(id integer,models text,decks text)'); con.execute("insert into col values(1,'','')")
for i,n in((B,'Basic'),(C,'Cloze'),(R,'Basic (and reversed card)'),(O,'Image Occlusion')): con.execute("insert into notetypes values(?,?,0,0,x'')",(i,n))
for k,v in decks.items(): con.execute("insert into decks values(?,?,0,0,x'',x'')",(k,v.replace('::','\x1f')))
new=dump(con,'t2.db'); Z=zstandard.ZstdCompressor()
nm=b'dia gram.png'; ent=b'\x0a'+bytes([len(nm)])+nm+b'\x10\x80\x02'+b'\x1a\x14'+b'h'*20; media=b'\x0a'+bytes([len(ent)])+ent
z=zipfile.ZipFile('files/anki_new.apkg','w'); z.writestr('meta',b'\x08\x03'); z.writestr('collection.anki21b',Z.compress(new)); z.writestr('collection.anki2',b'old dummy'); z.writestr('media',Z.compress(media)); z.writestr('0',Z.compress(PNG)); z.close()
open('files/anki.txt','w').write('#separator:tab\n#html:true\n#deck column:1\n#tags column:4\nBio::Cell\tWhat is <b>ATP</b>?\t"Energy ""currency"" of\nthe cell"\tch1\nBio::Cell\t{{c1::Mitochondria}} make {{c2::ATP}}\t\t\n')
open('files/list.csv','w').write('"Question, with comma","Answer; one"\nSecond,Two\n')
open('files/backup.colpkg','wb').write(b'x'); open('files/notzip.apkg','wb').write(b'nope')
