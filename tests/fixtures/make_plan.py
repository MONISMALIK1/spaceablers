# Synthetic office floor plan with known geometry, as PNG (raster) and PDF (vector).
import sys, math
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]
S, M = 100, 1.6            # px per metre, margin in metres
EXT, INT = 0.25, 0.12
walls = [  # centrelines in metres: (x1,y1,x2,y2,t)
 (0,0,12,0,EXT),(12,0,12,9,EXT),(12,9,0,9,EXT),(0,9,0,0,EXT),
 (4,0,4,9,INT),(0,4.5,4,4.5,INT),(4,3,12,3,INT),(8,0,8,3,INT)]
doors = [ # wall index, along-axis start, end (metres)
 (4,3.6,4.4),(4,6.0,6.9),(6,5.0,5.9),(6,9.0,9.8),(2,7.0,8.8)]
windows = [(0,1.0,3.0),(0,5.0,7.0),(3,5.5,7.5),(1,5.0,8.0)]
labels = [("MANAGER",2,2.25),("MEETING ROOM",2,6.75),("PANTRY",6,1.5),("WC",10,1.5),("OPEN OFFICE",8,6)]
dims = [((0,-0.8),(12,-0.8),"12.00"),((-0.8,0),(-0.8,9),"9.00"),((0,9.8),(4,9.8),"4.00"),((4,9.8),(12,9.8),"8.00")]
W, H = int((12+2*M)*S), int((9+2*M)*S)
P = lambda x,y: ((x+M)*S, (y+M)*S)
def span(w, a, b):  # point along wall axis value a..b -> segment
  x1,y1,x2,y2,t = walls[w]
  if y1 == y2: return (a, y1, b, y1, t)
  return (x1, a, x1, b, t)
def rect_of(x1,y1,x2,y2,t, ext=0):
  if y1 == y2: return (min(x1,x2)-ext, y1-t/2, max(x1,x2)+ext, y1+t/2)
  return (x1-t/2, min(y1,y2)-ext, x1+t/2, max(y1,y2)+ext)
# ---- PNG
im = Image.new('RGB', (W,H), 'white'); d = ImageDraw.Draw(im)
try: f = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 26); fs = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 22)
except Exception: f = fs = ImageFont.load_default()
for w in walls:
  r = rect_of(*w, ext=w[4]/2); a, b = P(r[0], r[1]), P(r[2], r[3]); d.rectangle([a, b], fill='black')
for wi, a0, b0 in doors:
  x1,y1,x2,y2,t = span(wi, a0, b0); r = rect_of(x1,y1,x2,y2,t+0.02); d.rectangle([P(r[0],r[1]), P(r[2],r[3])], fill='white')
  wd = b0 - a0; hx, hy = (x1, y1)
  if y1 == y2: lx, ly = hx, hy - wd if wi != 2 else hy - wd; box = [P(hx-wd, hy-wd), P(hx+wd, hy+wd)]; d.line([P(hx,hy), P(lx,ly)], fill='black', width=3); d.arc(box, 270, 360, fill='black', width=2)
  else: lx, ly = hx + wd, hy; box = [P(hx-wd, hy-wd), P(hx+wd, hy+wd)]; d.line([P(hx,hy), P(lx,ly)], fill='black', width=3); d.arc(box, 0, 90, fill='black', width=2)
for wi, a0, b0 in windows:
  x1,y1,x2,y2,t = span(wi, a0, b0); r = rect_of(x1,y1,x2,y2,t); d.rectangle([P(r[0],r[1]), P(r[2],r[3])], fill='white', outline='black', width=2)
  if y1 == y2: d.line([P(x1,y1), P(x2,y2)], fill='black', width=2)
  else: d.line([P(x1,y1), P(x2,y2)], fill='black', width=2)
for name, x, y in labels:
  px, py = P(x, y); d.text((px, py), name, fill='black', font=f, anchor='mm')
for (a, b, txt) in dims:
  pa, pb = P(*a), P(*b); d.line([pa, pb], fill='black', width=1)
  for p in (pa, pb):
    if a[1] == b[1]: d.line([(p[0], p[1]-12), (p[0], p[1]+12)], fill='black', width=1)
    else: d.line([(p[0]-12, p[1]), (p[0]+12, p[1])], fill='black', width=1)
  mx, my = (pa[0]+pb[0])/2, (pa[1]+pb[1])/2
  d.text((mx, my - 16) if a[1] == b[1] else (mx - 40, my), txt, fill='black', font=fs, anchor='mm')
d.text(P(0, -1.35), "UNIT 204 - TOTAL AREA 108 SQ.M (to wall centrelines)", fill='black', font=fs, anchor='lm')
im.save(out + '/office.png'); print('png', W, H)
# a phone-photo-like variant: slight blur, grey background, JPEG
from PIL import ImageFilter, ImageEnhance
ph = im.convert('L').filter(ImageFilter.GaussianBlur(1.2)); ph = ImageEnhance.Contrast(ph).enhance(0.7)
ph = ph.point(lambda v: 40 + v * 0.8).convert('RGB'); ph.save(out + '/office-photo.jpg', quality=70)
# ---- PDF (vector): 1 m = 40 pt
k = 40; PW, PH = (12+2*M)*k, (9+2*M)*k
Q = lambda x, y: ((x+M)*k, PH - (y+M)*k)
ops = ['0 g']
for w in walls:
  r = rect_of(*w, ext=w[4]/2); a = Q(r[0], r[3]); ops.append('%.2f %.2f %.2f %.2f re f' % (a[0], a[1], (r[2]-r[0])*k, (r[3]-r[1])*k))
ops.append('1 g')
for wi, a0, b0 in doors + windows:
  x1,y1,x2,y2,t = span(wi, a0, b0); r = rect_of(x1,y1,x2,y2,t+0.02); a = Q(r[0], r[3]); ops.append('%.2f %.2f %.2f %.2f re f' % (a[0], a[1], (r[2]-r[0])*k, (r[3]-r[1])*k))
ops.append('0 G 0.8 w')
for wi, a0, b0 in windows:
  x1,y1,x2,y2,t = span(wi, a0, b0); p, q = Q(x1,y1), Q(x2,y2); ops.append('%.2f %.2f m %.2f %.2f l S' % (p[0],p[1],q[0],q[1]))
for wi, a0, b0 in doors:
  x1,y1,x2,y2,t = span(wi, a0, b0); wd = b0-a0
  if y1 == y2: tip = (x1, y1-wd); end = (x2, y2)
  else: tip = (x1+wd, y1); end = (x2, y2)
  p, q, e = Q(x1,y1), Q(*tip), Q(*end); ops.append('%.2f %.2f m %.2f %.2f l S' % (p[0],p[1],q[0],q[1]))
  c = 0.5523*wd*k  # quarter arc tip -> end as a bezier around the hinge
  if y1 == y2: ops.append('%.2f %.2f m %.2f %.2f %.2f %.2f %.2f %.2f c S' % (q[0],q[1], q[0]+c,q[1], e[0],e[1]+c, e[0],e[1]))
  else: ops.append('%.2f %.2f m %.2f %.2f %.2f %.2f %.2f %.2f c S' % (q[0],q[1], q[0],q[1]-c, e[0]+c,e[1], e[0],e[1]))
ops.append('0.4 w')
for (a, b, txt) in dims:
  p, q = Q(*a), Q(*b); ops.append('%.2f %.2f m %.2f %.2f l S' % (p[0],p[1],q[0],q[1]))
ops.append('0 g')
def text(s, x, y, size): return 'BT /F1 %d Tf %.2f %.2f Td (%s) Tj ET' % (size, x, y, s)
for name, x, y in labels:
  p = Q(x, y); ops.append(text(name, p[0] - len(name)*3.3, p[1] - 4, 11))
for (a, b, txt) in dims:
  p, q = Q(*a), Q(*b); mx, my = (p[0]+q[0])/2, (p[1]+q[1])/2
  ops.append(text(txt, mx - 12, my + 4, 10) if a[1] == b[1] else text(txt, mx - 30, my - 3, 10))
p = Q(0, -1.35); ops.append(text('UNIT 204 - TOTAL AREA 108 SQ.M (to wall centrelines)', p[0], p[1], 10))
content = '\n'.join(ops).encode()
objs = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
 ('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2f %.2f] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>' % (PW, PH)).encode(),
 b'<< /Length ' + str(len(content)).encode() + b' >>\nstream\n' + content + b'\nendstream',
 b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
pdf = b'%PDF-1.4\n'; offs = []
for i, o in enumerate(objs): offs.append(len(pdf)); pdf += ('%d 0 obj\n' % (i+1)).encode() + o + b'\nendobj\n'
x = len(pdf); pdf += ('xref\n0 %d\n0000000000 65535 f \n' % (len(objs)+1)).encode() + b''.join(('%010d 00000 n \n' % o).encode() for o in offs)
pdf += ('trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs)+1, x)).encode()
open(out + '/office.pdf', 'wb').write(pdf); print('pdf', PW, PH)
