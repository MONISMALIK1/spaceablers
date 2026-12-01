# Complex apartment floor plan with known geometry: L-shaped unit, 13 rooms, corridor,
# columns, furniture clutter, dimension chains and room areas. Writes PNG + truth JSON.
# Usage: python3 make_complex.py <out_dir>
import sys, json, math
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]
S, M = 100, 1.6               # px per metre, margin in metres
EXT, INT = 0.25, 0.12
walls = [  # centrelines in metres (x1,y1,x2,y2,t)
 (0,0,14,0,EXT),(14,0,14,3,EXT),(14,3,18,3,EXT),(18,3,18,13,EXT),(18,13,0,13,EXT),(0,13,0,0,EXT),
 (4.5,0,4.5,6,INT),(4.5,7.5,4.5,13,INT),(0,4,4.5,4,INT),(2.5,4,2.5,7.5,INT),(0,7.5,18,7.5,INT),
 (2.5,6,18,6,INT),(14,3,14,6,INT),(7,7.5,7,13,INT),(4.5,10,7,10,INT),(11,7.5,11,13,INT),
 (15.5,7.5,15.5,13,INT),(15.5,10,18,10,INT)]
# openings on a wall: (kind, wall index, start, end along the wall's axis, swing side +1/-1)
openings = [
 ('door',3,4.0,5.0,-1),      # entrance
 ('opening',6,1.0,3.0,0),    # kitchen - living
 ('door',8,0.8,1.6,1),       # maid room
 ('door',11,3.0,3.8,-1),     # maid bath from corridor
 ('opening',11,6.0,9.0,0),   # living - corridor
 ('opening',11,15.0,16.5,0), # foyer - corridor
 ('opening',12,3.8,5.2,0),   # living - foyer
 ('door',10,3.0,3.9,1),      # bedroom 3
 ('door',10,5.2,6.0,1),      # laundry
 ('door',7,11.0,11.8,1),     # bath 2 from bedroom 3
 ('door',10,8.0,8.9,1),      # bedroom 2
 ('door',10,12.0,12.9,1),    # master bedroom
 ('door',16,8.3,9.1,1),      # master bath
 ('door',16,11.0,11.8,1),    # walk-in closet
 ('sliding',1,0.6,2.4,0),    # balcony slider
 ('window',0,1.0,3.0,0),('window',0,6.0,8.5,0),('window',0,10.0,12.5,0),('window',5,5.0,6.5,0),
 ('window',5,9.0,11.5,0),('window',4,1.0,3.0,0),('window',4,5.2,6.2,0),('window',4,8.0,10.0,0),
 ('window',4,12.0,14.5,0),('window',3,11.0,12.0,0),('window',3,8.2,9.2,0)]
columns = [(0,0),(14,0),(18,3),(18,13),(0,13),(4.5,0),(9,0),(4.5,13),(11,13),(15.5,13)]
rooms = [("KITCHEN",2.25,2,18.0),("LIVING / DINING",9.25,2.6,57.0),("FOYER",16,4.5,12.0),
 ("MAID ROOM",1.25,5.75,8.75),("MAID BATH",3.5,5.0,4.0),("CORRIDOR",10.5,6.75,23.25),
 ("BEDROOM 3",2.25,10.25,24.75),("LAUNDRY",5.75,8.75,6.25),("BATH 2",5.75,11.5,7.5),
 ("BEDROOM 2",9,10.25,22.0),("MASTER BEDROOM",13.25,10.25,24.75),("M. BATH",16.75,8.75,6.25),
 ("WALK-IN",16.75,11.5,7.5)]
dims = [((0,-0.9),(14,-0.9),"14.00"),((14,-0.9),(18,-0.9),"4.00"),((-0.9,0),(-0.9,13),"13.00"),
 ((18.9,3),(18.9,13),"10.00"),((0,13.9),(4.5,13.9),"4.50"),((4.5,13.9),(7,13.9),"2.50"),
 ((7,13.9),(11,13.9),"4.00"),((11,13.9),(15.5,13.9),"4.50"),((15.5,13.9),(18,13.9),"2.50")]
W, H = int((18+2*M)*S), int((13+2*M)*S)
P = lambda x, y: ((x+M)*S, (y+M)*S)
def seg(wi, a, b):
  x1,y1,x2,y2,t = walls[wi]
  if y1 == y2: return (a, y1, b, y1, t)
  return (x1, a, x1, b, t)
def rect(x1,y1,x2,y2,t,ext=0):
  if y1 == y2: return (min(x1,x2)-ext, y1-t/2, max(x1,x2)+ext, y1+t/2)
  return (x1-t/2, min(y1,y2)-ext, x1+t/2, max(y1,y2)+ext)
def box(r, **k): d.rectangle([P(r[0],r[1]), P(r[2],r[3])], **k)
im = Image.new('RGB', (W,H), 'white'); d = ImageDraw.Draw(im)
font = lambda n: ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', n)
try: f, fs, fx = font(22), font(18), font(15)
except Exception: f = fs = fx = ImageFont.load_default()
G = (150,150,150)
# furniture and fixtures (clutter the reader must ignore)
for r in [(0.3,8.2,2.3,10.3),(7.6,8.4,9.6,10.4),(11.8,8.3,14.0,10.5)]: box(r, outline=G, width=2)          # beds
for r in [(0.3,8.2,2.3,8.7),(7.6,8.4,9.6,8.9),(11.8,8.3,14.0,8.8)]: box(r, outline=G, width=1)            # pillows
box((5.5,4.6,8.5,5.5), outline=G, width=2); box((5.5,3.9,6.1,5.5), outline=G, width=2)                    # sofa
d.ellipse([P(10.2,1.4), P(12.2,3.4)], outline=G, width=2)                                                 # dining table
for a in range(0,360,45):
  cx, cy = 11.2+1.3*math.cos(math.radians(a)), 2.4+1.3*math.sin(math.radians(a)); d.ellipse([P(cx-.2,cy-.2), P(cx+.2,cy+.2)], outline=G, width=1)
box((0.2,0.2,4.2,0.8), outline=G, width=2); box((0.2,0.2,0.8,3.6), outline=G, width=2)                    # kitchen counter
d.ellipse([P(1.2,0.3), P(1.8,0.7)], outline=G, width=1); d.ellipse([P(2.6,0.3), P(3.2,0.7)], outline=G, width=1)
for (x,y) in [(3.0,4.5),(6.4,12.4),(17.4,8.4)]: d.ellipse([P(x-.25,y-.3), P(x+.25,y+.3)], outline=G, width=2)  # WCs
for r in [(4.8,10.3,5.6,11.3),(16.0,9.2,17.8,9.8)]: box(r, outline=G, width=1)                              # basin/tub
for r in [(15.8,10.3,16.2,12.8),(17.6,10.3,17.95,12.8)]: box(r, outline=G, width=1)                         # wardrobes
for r in [(4.8,7.8,6.6,8.4)]: box(r, outline=G, width=1)                                                    # washer/dryer
for i in range(8): d.line([P(14.4+i*0.45, 0.3), P(14.4+i*0.45, 2.7)], fill=(200,200,200), width=1)          # balcony decking
d.text(P(16,1.5), "BALCONY", fill=G, font=fx, anchor='mm')
# walls, columns
for w in walls: box(rect(*w, ext=w[4]/2), fill='black')
for (x,y) in columns: box((x-.22,y-.22,x+.22,y+.22), fill='black')
# openings
for kind, wi, a, b, side in openings:
  x1,y1,x2,y2,t = seg(wi, a, b); r = rect(x1,y1,x2,y2,t+0.03)
  box(r, fill='white')
  horiz = y1 == y2; wd = b - a
  if kind == 'window':
    box(rect(x1,y1,x2,y2,t), fill='white', outline='black', width=2); d.line([P(x1,y1), P(x2,y2)], fill='black', width=2)
  elif kind == 'sliding':
    o = t/4
    if horiz: d.line([P(x1,y1-o), P(x1+wd*.6,y1-o)], fill='black', width=3); d.line([P(x2-wd*.6,y1+o), P(x2,y1+o)], fill='black', width=3)
    else: d.line([P(x1-o,y1), P(x1-o,y1+wd*.6)], fill='black', width=3); d.line([P(x1+o,y2-wd*.6), P(x1+o,y2)], fill='black', width=3)
  elif kind == 'door':
    hx, hy = x1, y1
    if horiz:
      ly = hy + side*wd; d.line([P(hx,hy), P(hx,ly)], fill='black', width=3)
      d.arc([P(hx-wd,hy-wd), P(hx+wd,hy+wd)], 0 if side > 0 else 270, 90 if side > 0 else 360, fill='black', width=2)
    else:
      lx = hx + side*wd; d.line([P(hx,hy), P(lx,hy)], fill='black', width=3)
      d.arc([P(hx-wd,hy-wd), P(hx+wd,hy+wd)], 0 if side > 0 else 90, 90 if side > 0 else 180, fill='black', width=2)
# labels with areas
for name, x, y, a in rooms:
  px, py = P(x, y); d.text((px, py-11), name, fill='black', font=f if len(name) < 12 else fs, anchor='mm'); d.text((px, py+13), '%.2f m²' % a, fill='black', font=fx, anchor='mm')
# dimension chains
for (a, b, txt) in dims:
  pa, pb = P(*a), P(*b); d.line([pa, pb], fill='black', width=1)
  for p in (pa, pb):
    if a[1] == b[1]: d.line([(p[0]-6, p[1]+6), (p[0]+6, p[1]-6)], fill='black', width=2)
    else: d.line([(p[0]-6, p[1]+6), (p[0]+6, p[1]-6)], fill='black', width=2)
  mx, my = (pa[0]+pb[0])/2, (pa[1]+pb[1])/2
  d.text((mx, my-14) if a[1] == b[1] else (mx-30 if a[0] < 0 else mx+30, my), txt, fill='black', font=fs, anchor='mm')
d.text(P(0,-1.35), "APARTMENT 1203 - 3 BED + MAID - TOTAL AREA 222.00 SQ.M (to wall centrelines)", fill='black', font=fs, anchor='lm')
d.text(P(18,-1.35), "SCALE 1:100   ALL DIMENSIONS IN METRES", fill="black", font=fx, anchor="rm")
im.save(out + '/complex-apartment.png')
truth = {'px_per_m': S, 'margin_m': M, 'walls': [w[:4] for w in walls],
         'openings': [{'kind': k, 'wall': wi, 'from': a, 'to': b} for k, wi, a, b, _ in openings],
         'columns': columns, 'rooms': [{'name': n, 'x': x, 'y': y, 'area_m2': a} for n, x, y, a in rooms], 'total_m2': 222.0}
json.dump(truth, open(out + '/complex-apartment.json', 'w'), indent=1)
print('png', W, H, '| walls', len(walls), '| openings', len(openings), '| rooms', len(rooms), '| area', sum(r[3] for r in rooms))
