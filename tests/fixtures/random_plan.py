# Random commercial floor plan generator: PNG drawing + truth JSON (room names and areas).
# Usage: python3 tests/fixtures/random_plan.py <seed> <out-dir>
# Rooms come from recursive splits of the unit; every split wall gets a door, so every room is reachable.
import sys, json, random
from PIL import Image, ImageDraw, ImageFont

seed, out = int(sys.argv[1]), sys.argv[2]
rnd = random.Random(seed)
W = rnd.choice([10, 11, 12, 13, 14, 15, 16, 18])
D = rnd.choice([8, 9, 10, 11, 12])
EXT, INT, S, M = 0.25, 0.12, 100, 1.6
NAMES = ['RECEPTION', 'OPEN OFFICE', 'MEETING', 'MANAGER', 'PANTRY', 'STORE', 'SERVER', 'WC', 'BOARD ROOM', 'FILING', 'PRAYER', 'ACCOUNTS']

# 1. split the unit into rooms (x0, y0, x1, y1), keeping rooms at least 2.4 m across
rooms, splits = [(0, 0, W, D)], []
target = rnd.randint(4, 7)
while len(rooms) < target:
    rooms.sort(key=lambda r: -(r[2] - r[0]) * (r[3] - r[1]))
    for i, (x0, y0, x1, y1) in enumerate(rooms):
        w, h = x1 - x0, y1 - y0
        vert = w >= h if abs(w - h) > 1 else rnd.random() < 0.5
        span = w if vert else h
        if span < 4.8: vert = not vert; span = w if vert else h
        if span < 4.8: continue
        c = round(rnd.uniform(2.4, span - 2.4) * 2) / 2   # half-metre grid
        if vert: a, b = (x0, y0, x0 + c, y1), (x0 + c, y0, x1, y1); splits.append((x0 + c, y0, x0 + c, y1))
        else: a, b = (x0, y0, x1, y0 + c), (x0, y0 + c, x1, y1); splits.append((x0, y0 + c, x1, y0 + c))
        rooms[i:i + 1] = [a, b]
        break
    else: break
rooms.sort(key=lambda r: -(r[2] - r[0]) * (r[3] - r[1]))
names = ['OPEN OFFICE'] + rnd.sample([n for n in NAMES if n != 'OPEN OFFICE'], len(rooms) - 1)

walls = [(0, 0, W, 0, EXT), (W, 0, W, D, EXT), (W, D, 0, D, EXT), (0, D, 0, 0, EXT)] + [s + (INT,) for s in splits]
# 2. a door on every split wall (0.9 m), windows on outer walls, entrance on the front wall
doors, wins = [], []
for (x1, y1, x2, y2, t) in walls[4:]:
    L = abs(x2 - x1) + abs(y2 - y1)
    a = round(rnd.uniform(0.4, L - 1.3), 1)
    doors.append((x1, y1 + a, x1, y1 + a + 0.9) if x1 == x2 else (x1 + a, y1, x1 + a + 0.9, y1))
ex = round(rnd.uniform(1, W - 2.8), 1); doors.append((ex, D, ex + 1.8, D))
for k in range(rnd.randint(2, 4)):
    side = rnd.choice(['top', 'left', 'right'])
    L = W if side == 'top' else D; a = round(rnd.uniform(0.6, L - 2.6), 1); b = a + rnd.choice([1.2, 1.5, 2.0])
    seg = {'top': (a, 0, b, 0), 'left': (0, a, 0, b), 'right': (W, a, W, b)}[side]
    if not any(abs(s[0] - seg[0]) < 2.2 and abs(s[1] - seg[1]) < 2.2 for s in wins): wins.append(seg)

# 3. draw
PW, PH = int((W + 2 * M) * S), int((D + 2 * M) * S)
P = lambda x, y: ((x + M) * S, (y + M) * S)
im = Image.new('RGB', (PW, PH), 'white'); d = ImageDraw.Draw(im)
font = lambda n: ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', n)
def bar(x1, y1, x2, y2, t, ext=0, **kw):
    if y1 == y2: r = (min(x1, x2) - ext, y1 - t / 2, max(x1, x2) + ext, y1 + t / 2)
    else: r = (x1 - t / 2, min(y1, y2) - ext, x1 + t / 2, max(y1, y2) + ext)
    d.rectangle([P(r[0], r[1]), P(r[2], r[3])], **kw)
for w in walls: bar(*w, ext=w[4] / 2, fill='black')
thick = lambda s: EXT if s[0] in (0, W) and s[0] == s[2] or s[1] in (0, D) and s[1] == s[3] else INT
for s in doors:
    bar(*s, thick(s) + 0.02, fill='white')
    hx, hy = s[0], s[1]; wd = abs(s[2] - s[0]) + abs(s[3] - s[1])
    if s[1] == s[3]: d.line([P(hx, hy), P(hx, hy - wd)], fill='black', width=3); d.arc([P(hx - wd, hy - wd), P(hx + wd, hy + wd)], 270, 360, fill='black', width=2)
    else: d.line([P(hx, hy), P(hx + wd, hy)], fill='black', width=3); d.arc([P(hx - wd, hy - wd), P(hx + wd, hy + wd)], 0, 90, fill='black', width=2)
for s in wins: bar(*s, EXT, fill='white', outline='black', width=2); d.line([P(s[0], s[1]), P(s[2], s[3])], fill='black', width=2)
for (x0, y0, x1, y1), n in zip(rooms, names):
    d.text(P((x0 + x1) / 2, (y0 + y1) / 2), n, fill='black', font=font(24), anchor='mm')
def dim(a, b, txt, horiz):
    pa, pb = P(*a), P(*b); d.line([pa, pb], fill='black', width=1)
    for p in (pa, pb): d.line([(p[0], p[1] - 12), (p[0], p[1] + 12)] if horiz else [(p[0] - 12, p[1]), (p[0] + 12, p[1])], fill='black', width=1)
    mx, my = (pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2
    d.text((mx, my - 16) if horiz else (mx - 40, my), txt, fill='black', font=font(22), anchor='mm')
dim((0, -0.8), (W, -0.8), '%.2f' % W, True); dim((-0.8, 0), (-0.8, D), '%.2f' % D, False)
d.text(P(0, -1.35), 'UNIT %d - TOTAL AREA %d SQ.M' % (100 + seed % 900, W * D), fill='black', font=font(22), anchor='lm')
im.save(out + '/random-%d.png' % seed)
truth = {'seed': seed, 'width_m': W, 'depth_m': D, 'total_m2': W * D,
         'rooms': [{'name': n, 'area_m2': round((r[2] - r[0]) * (r[3] - r[1]), 2)} for r, n in zip(rooms, names)],
         'doors': len(doors), 'windows': len(wins)}
json.dump(truth, open(out + '/random-%d.json' % seed, 'w'), indent=1)
print(json.dumps(truth))
