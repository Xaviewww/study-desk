from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib import pdfencrypt
from PIL import Image, ImageDraw
import docx, pptx
c=canvas.Canvas('files/Lecture 2 Boundary layers.pdf')
for i in range(1,31):
    land=i%5==0; c.setPageSize(landscape(A4) if land else A4)
    c.setFont('Helvetica-Bold',22); c.drawString(60,500,f'Boundary layers, page {i}')
    c.setFont('Helvetica',12)
    for k in range(14): c.drawString(60,460-k*18,f'Line {k}: the Reynolds number compares inertia and viscous forces (item {i}.{k}).')
    c.showPage()
c.save()
im=Image.new('RGB',(800,1100),'white'); ImageDraw.Draw(im).text((80,80),'Scanned exam',fill='black'); im.save('scan.png')
c=canvas.Canvas('files/FM1_Klausur_WS24.pdf'); 
for i in range(3): c.drawImage('scan.png',0,0,595,842); c.showPage()
c.save()
c=canvas.Canvas('files/locked.pdf',encrypt=pdfencrypt.StandardEncryption('abc','def')); c.drawString(50,50,'x'); c.save()
open('files/broken.pdf','wb').write(b'not a pdf at all')
open('files/empty.txt','wb').close()
open('files/old.ppt','wb').write(b'abc')
open('files/notes latin.txt','wb').write('Résumé: débit et pression <script>alert(1)</script> <img src=x onerror=window.hacked=1>'.encode('cp1252'))
open('files/Formula notes.md','w').write('# Bernoulli\np + rho g h\n\n## Limits\nSteady & inviscid\n')
p=pptx.Presentation()
for i in range(1,5):
    s=p.slides.add_slide(p.slide_layouts[1]); s.shapes.title.text=f'Slide title {i}'; s.placeholders[1].text='First point\nSecond point'
s.notes_slide.notes_text_frame.text='Remember this for the exam'
# move last slide first: order must follow the presentation, not file names
l=p.slides._sldIdLst; e=l[3]; l.remove(e); l.insert(0,e)
p.save('files/Exercise 3.pptx')
d=docx.Document(); d.add_paragraph('Intro text'); d.add_heading('Momentum',1); d.add_paragraph('F = ma'); t=d.add_table(1,2); t.cell(0,0).text='cell A'; t.cell(0,1).text='cell B'; d.add_heading('Energy',2); d.add_paragraph('E'); d.save('files/Chapter.docx')
open('files/Chapter.docx.bak','wb').write(b'')
