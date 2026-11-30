// Walking a read plan: start point, collisions, and the guided tour (every room, never through a wall).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({});
for (const f of ['structure-model.js', 'structure-walk.js']) vm.runInContext(fs.readFileSync(new URL('../js/' + f, import.meta.url), 'utf8'), ctx, { filename: f });
const S = ctx.STRUCT, Wk = ctx.STRUCT_WALK;

// AI-shaped plan in pixels at 100 px per metre, offset by 100 px
const px = (m) => 100 + m * 100;
const wall = (a, b, c, d, t = 0.12, ext = false) => ({ x1: px(a), y1: px(b), x2: px(c), y2: px(d), thickness: t * 100, exterior: ext });
const op = (kind, a, b, c, d) => ({ kind, x1: px(a), y1: px(b), x2: px(c), y2: px(d) });
function plan(walls, openings, rooms, wM, dM) {
  const raw = {
    is_floor_plan: true, problem: '', walls, openings, columns: [], notes: [], stated_area_m2: 0,
    rooms: rooms.map(([name, x, y]) => ({ name, x: px(x), y: px(y) })),
    dimensions: [{ text: '', metres: wM, x1: px(0), y1: px(-0.8), x2: px(wM), y2: px(-0.8) }, { text: '', metres: dM, x1: px(-0.8), y1: px(0), x2: px(-0.8), y2: px(dM) }]
  };
  const m = S.fromAI(raw, { w: px(wM) + 100, h: px(dM) + 100 }).model;
  return Wk.prepare(S.toMetres(m));
}
const box = (W, D) => [wall(0, 0, W, 0, 0.25, true), wall(W, 0, W, D, 0.25, true), wall(W, D, 0, D, 0.25, true), wall(0, D, 0, 0, 0.25, true)];

const office = () => plan(
  [...box(12, 9), wall(4, 0, 4, 9), wall(0, 4.5, 4, 4.5), wall(4, 3, 12, 3), wall(8, 0, 8, 3)],
  [op('door', 4, 3.6, 4, 4.4), op('door', 4, 6, 4, 6.9), op('door', 5, 3, 5.9, 3), op('door', 9, 3, 9.8, 3), op('door', 7, 9, 8.8, 9), op('window', 1, 0, 3, 0), op('window', 12, 5, 12, 8)],
  [['Manager', 2, 2.25], ['Meeting', 2, 6.75], ['Pantry', 6, 1.5], ['WC', 10, 1.5], ['Open office', 8, 6]], 12, 9);

// every leg of the tour stays clear of walls, except the short legs through a door gap
function checkTour(nav, path) {
  const bad = [];
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], q = path[i];
    if (p.room === -1 || q.room === -1) continue;
    for (const s of nav.segs) if (Wk.segSeg([p.x, p.y], [q.x, q.y], s.a, s.b) < s.h + 0.1) { bad.push(`leg ${i} (${p.x.toFixed(2)},${p.y.toFixed(2)})→(${q.x.toFixed(2)},${q.y.toFixed(2)}) hits a wall`); break; }
  }
  return bad;
}

test('the walk starts just inside the main entrance, facing in', () => {
  const nav = office(), st = nav.start;
  assert.equal(nav.rooms[st.room].name, 'Open office');
  assert.ok(Math.abs(st.x - 7.9) < 0.05 && st.y > 7.8 && st.y < 8.7, `start ${st.x},${st.y}`);
  assert.ok(st.dy < -0.99, 'faces into the unit (up the plan)');
  assert.equal(st.door.w > 1.7, true, 'uses the 1.8 m entrance, the widest outside door');
});

test('doors join the right rooms; windows block like walls', () => {
  const nav = office(), names = (d) => d.side.map((i) => (i < 0 ? 'outside' : nav.rooms[i].name)).sort().join(' + ');
  const joins = [...nav.doors].map(names).sort();
  assert.deepEqual(joins, ['Manager + Open office', 'Meeting + Open office', 'Open office + Pantry', 'Open office + WC', 'Open office + outside'].sort());
  assert.ok(Wk.clearance(nav, 2, 0.3) < 0.3, 'a window is not a way through');
});

test('walls push the walker out; a doorway lets it through', () => {
  const nav = office(), R = 0.22;
  const [x, y] = Wk.collide(nav, 4.02, 1.5, R); // inside the wall at x 4
  assert.ok(Math.abs(x - 4) >= 0.06 + R - 1e-6, `pushed to ${x}`);
  const [dx, dy] = Wk.collide(nav, 4, 4.0, R);   // centre of the 0.8 m manager door
  assert.ok(Math.hypot(dx - 4, dy - 4.0) < 1e-9, 'not pushed in the doorway');
});

test('the guided tour visits every room and never walks through a wall', () => {
  const nav = office(), path = Wk.tour(nav);
  const seen = new Set(path.filter((p) => p.look).map((p) => nav.rooms[p.room].name));
  assert.deepEqual([...seen].sort(), ['Manager', 'Meeting', 'Open office', 'Pantry', 'WC']);
  assert.deepEqual(checkTour(nav, path), []);
  assert.ok(path[path.length - 1].look, 'ends on a room, not walking back');
});

test('in an L-shaped room the tour goes round the corner, not through it', () => {
  // L room: 10 x 8 minus the top-right 5 x 4 block (a separate store), door from the L into the store
  const nav = plan(
    [wall(0, 0, 5, 0, 0.25, true), wall(5, 0, 5, 4), wall(5, 4, 10, 4), wall(10, 4, 10, 8, 0.25, true), wall(10, 8, 0, 8, 0.25, true), wall(0, 8, 0, 0, 0.25, true),
      wall(5, 0, 10, 0, 0.25, true), wall(10, 0, 10, 4, 0.25, true)],
    [op('door', 1, 8, 2.8, 8), op('door', 8, 4, 8.9, 4)],
    [['Hall', 2, 6], ['Store', 7.5, 2]], 10, 8);
  assert.equal(nav.rooms.length, 2);
  const path = Wk.tour(nav);
  assert.deepEqual(checkTour(nav, path), []);
  assert.deepEqual([...new Set(path.filter((p) => p.look).map((p) => nav.rooms[p.room].name))].sort(), ['Hall', 'Store']);
});

// random offices like tests/fixtures/random_plan.py: recursive splits, a door in every split wall
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function randomPlan(seed) {
  const r = rng(seed), W = 10 + Math.floor(r() * 9), D = 8 + Math.floor(r() * 5);
  let rooms = [[0, 0, W, D]]; const splits = [];
  for (let n = 3 + Math.floor(r() * 5), tries = 0; rooms.length < n && tries < 50; tries++) {
    rooms.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
    const [x0, y0, x1, y1] = rooms[0], vert = x1 - x0 >= y1 - y0, span = vert ? x1 - x0 : y1 - y0;
    if (span < 4.8) break;
    const c = Math.round((2.4 + r() * (span - 4.8)) * 2) / 2;
    if (vert) { rooms.splice(0, 1, [x0, y0, x0 + c, y1], [x0 + c, y0, x1, y1]); splits.push([x0 + c, y0, x0 + c, y1]); }
    else { rooms.splice(0, 1, [x0, y0, x1, y0 + c], [x0, y0 + c, x1, y1]); splits.push([x0, y0 + c, x1, y0 + c]); }
  }
  const openings = splits.map(([a, b, c, d]) => {
    const L = c - a + d - b, s = 0.4 + Math.round(r() * (L - 1.7) * 10) / 10;
    return a === c ? op('door', a, b + s, a, b + s + 0.9) : op('door', a + s, b, a + s + 0.9, b);
  });
  const ex = 1 + Math.round(r() * (W - 3.8) * 10) / 10; openings.push(op('door', ex, D, ex + 1.8, D));
  return { nav: plan([...box(W, D), ...splits.map((s) => wall(...s))], openings, rooms.map((q, i) => ['R' + i, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2]), W, D), n: rooms.length };
}

test('40 random offices: every room reached, no wall crossed', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { nav, n } = randomPlan(seed), path = Wk.tour(nav);
    assert.equal(nav.rooms.length, n, `seed ${seed}: ${nav.rooms.length} of ${n} rooms closed`);
    assert.ok(nav.start && nav.start.door, `seed ${seed}: no entrance`);
    const looked = new Set(path.filter((p) => p.look).map((p) => p.room));
    assert.equal(looked.size, n, `seed ${seed}: tour saw ${looked.size} of ${n} rooms`);
    assert.deepEqual(checkTour(nav, path), [], `seed ${seed}`);
  }
});
