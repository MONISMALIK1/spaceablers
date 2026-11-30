// Floor plan structure: geometry cleanup, rooms, scale, checks, export, and the
// server's input/output guards. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { sanitize, checkInput } from '../api/read-plan.js';
import { parseJSON } from '../api/_lib/claude.js';

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../js/structure-model.js', import.meta.url), 'utf8'), ctx, { filename: 'structure-model.js' });
const S = ctx.STRUCT;
const IMG = { w: 1000, h: 800 };

// AI-shaped input helpers
const wall = (x1, y1, x2, y2, thickness = 10, exterior = false) => ({ x1, y1, x2, y2, thickness, exterior });
const ai = (o = {}) => ({ is_floor_plan: true, problem: '', walls: [], openings: [], columns: [], rooms: [], dimensions: [], stated_area_m2: 0, notes: [], ...o });
const box = (x0, y0, x1, y1) => [wall(x0, y0, x1, y0, 10, true), wall(x1, y0, x1, y1, 10, true), wall(x1, y1, x0, y1, 10, true), wall(x0, y1, x0, y0, 10, true)];
const read = (o) => S.fromAI(ai(o), IMG);
// spread copies arrays out of the sandbox so deepEqual compares plain arrays
const areas = (m) => [...S.faces(m)].map((r) => Math.round(r.area)).sort((a, b) => a - b);

test('a closed box is one room with the right area', () => {
  const { model } = read({ walls: box(100, 100, 500, 400) });
  assert.deepEqual(areas(model), [120000]);
});

test('an interior wall stopping at the wall faces is joined and splits the room', () => {
  // drawn from the inner face (y 105) to the inner face (y 395), not the centreline
  const { model } = read({ walls: [...box(100, 100, 500, 400), wall(300, 105, 300, 395)] });
  assert.deepEqual(areas(model), [60000, 60000]);
  assert.equal(S.validate(model, S.faces(model)).filter(([, m]) => /does not meet/.test(m)).length, 0);
});

test('slightly skewed walls are straightened', () => {
  const { model } = read({ walls: [wall(100, 100, 500, 103), wall(500, 102, 500, 400), wall(500, 401, 100, 399), wall(101, 400, 99, 100)] });
  for (const w of model.walls) assert.ok(w.x1 === w.x2 || w.y1 === w.y2, `not square: ${JSON.stringify(w)}`);
  const [a] = areas(model);
  assert.ok(Math.abs(a - 120000) / 120000 < 0.02, `area ${a}`);
});

test('walls that cross make four rooms', () => {
  const { model } = read({ walls: [...box(100, 100, 500, 400), wall(100, 250, 500, 250), wall(300, 100, 300, 400)] });
  assert.deepEqual(areas(model), [30000, 30000, 30000, 30000]);
});

test('a diagonal wall still closes rooms', () => {
  const { model } = read({ walls: [...box(100, 100, 500, 400), wall(100, 100, 500, 400)] });
  assert.deepEqual(areas(model), [60000, 60000]);
});

test('openings attach to their wall and survive wall splits', () => {
  const { model, notes } = read({
    walls: [...box(100, 100, 500, 400), wall(300, 100, 300, 400)],
    openings: [{ kind: 'door', x1: 360, y1: 400, x2: 450, y2: 400 }, { kind: 'window', x1: 150, y1: 100, x2: 250, y2: 100 }, { kind: 'door', x1: 700, y1: 700, x2: 790, y2: 700 }]
  });
  assert.equal(model.openings.length, 2);
  assert.equal(notes.filter((n) => /could not be placed/.test(n)).length, 1);
  const door = S.openingAbs(model, model.openings.find((o) => o.kind === 'door'));
  assert.ok(Math.abs(door.x - 405) < 0.5 && door.y === 400 && Math.abs(door.w - 90) < 0.5, JSON.stringify(door));
  // the door's wall is the right half of the bottom wall (split at x 300)
  const w = model.walls.find((q) => q.id === model.openings.find((o) => o.kind === 'door').wall);
  assert.deepEqual([Math.min(w.x1, w.x2), Math.max(w.x1, w.x2), w.y1], [300, 500, 400]);
});

test('an opening wider than its wall is trimmed to fit', () => {
  const { model } = read({ walls: box(100, 100, 200, 400), openings: [{ kind: 'opening', x1: 90, y1: 100, x2: 230, y2: 100 }] });
  assert.equal(model.openings.length, 1);
  assert.ok(model.openings[0].w <= 100 + 1e-9);
});

test('labels name rooms; two labels in one room and stray labels are flagged', () => {
  const { model } = read({
    walls: [...box(100, 100, 500, 400), wall(300, 100, 300, 400)],
    rooms: [{ name: 'Office', x: 200, y: 250 }, { name: 'Pantry', x: 400, y: 200 }, { name: 'Store', x: 420, y: 300 }, { name: 'Lobby', x: 900, y: 700 }]
  });
  const rooms = S.faces(model), names = [...rooms].map((r) => r.name).sort();
  assert.deepEqual(names, ['Office', 'Pantry / Store']);
  const warn = S.validate(model, rooms).map(([, m]) => m).join('\n');
  assert.match(warn, /Pantry \/ Store are one space/);
  assert.match(warn, /"Lobby" is not inside a closed room/);
});

test('a separate box inside a room is a hole in it', () => {
  const { model } = read({ walls: [...box(100, 100, 500, 400), ...box(250, 200, 350, 300)] });
  const rooms = S.faces(model).sort((a, b) => b.area - a.area);
  assert.equal(Math.round(rooms[0].area), 120000 - 10000);
  assert.equal(rooms[0].holes.length, 1);
});

test('scale comes from agreeing dimensions; outliers are ignored', () => {
  const d = (len, m) => ({ text: '', m, x1: 0, y1: 0, x2: len, y2: 0 });
  const good = S.scaleFromDims([d(400, 8), d(300, 6), d(200, 4), d(250, 7.5)]);
  assert.ok(Math.abs(good.mpp - 0.02) < 1e-9);
  assert.equal(good.used, 3); assert.equal(good.conf, 'good');
  assert.equal(S.scaleFromDims([d(400, 8)]).conf, 'low');
  assert.equal(S.scaleFromDims([d(10, 8)]).mpp, 0, 'spans under 30 px are too short to trust');
});

test('stated area that does not match is a high warning', () => {
  const { model } = read({ walls: box(100, 100, 500, 400), dimensions: [{ text: '8.00', metres: 8, x1: 100, y1: 90, x2: 500, y2: 90 }], stated_area_m2: 60 });
  // 400 px = 8 m -> 0.02 m/px -> 400 x 300 px = 48 m²
  const w = S.validate(model, S.faces(model)).filter(([lvl]) => lvl === 'high').map(([, m]) => m);
  assert.equal(w.length, 1); assert.match(w[0], /48\.0 m² but the plan states 60 m²/);
  model.stated = 48.5;
  assert.equal(S.validate(model, S.faces(model)).filter(([lvl]) => lvl === 'high').length, 0);
});

test('no walls, no scale and open wall ends are reported', () => {
  assert.match(S.validate(S.empty(IMG), [])[0][1], /No walls yet/);
  const { model } = read({ walls: [wall(100, 100, 500, 100), wall(500, 100, 500, 400)] });
  const msgs = S.validate(model, S.faces(model)).map(([, m]) => m).join('\n');
  assert.match(msgs, /No scale yet/); assert.match(msgs, /No closed rooms/); assert.match(msgs, /2 wall ends do not meet/);
});

test('export is in metres from the top-left wall corner', () => {
  const { model } = read({
    walls: box(100, 100, 500, 400), openings: [{ kind: 'door', x1: 250, y1: 400, x2: 295, y2: 400 }],
    dimensions: [{ text: '8000', metres: 8, x1: 100, y1: 90, x2: 500, y2: 90 }], rooms: [{ name: 'Shop', x: 300, y: 250 }]
  });
  const out = S.toMetres(model);
  assert.equal(out.totalArea, 48);
  assert.equal(out.rooms[0].name, 'Shop');
  const xs = out.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = out.walls.flatMap((w) => [w.a[1], w.b[1]]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [0, 8, 0, 6]);
  assert.equal(out.openings[0].width, 0.9);
  assert.equal(out.walls[0].thickness, 0.2);
  assert.equal(S.toMetres(S.empty(IMG)), null);
});

test('dragging a shared corner keeps the room closed', () => {
  const { model } = read({ walls: box(100, 100, 500, 400) });
  S.moveNode(model, 500, 400, 600, 400);
  S.rebuild(model, false);
  const rooms = S.faces(model);
  assert.equal(rooms.length, 1);
  assert.equal(Math.round(rooms[0].area), (400 * 300 + 500 * 300) / 2); // trapezoid
});

test('a new wall drawn across a room splits it (edit rebuild)', () => {
  const { model } = read({ walls: box(100, 100, 500, 400), openings: [{ kind: 'door', x1: 380, y1: 400, x2: 440, y2: 400 }] });
  const a = S.snapPoint(model, 302, 103, 8), b = S.snapPoint(model, 301, 396, 8, a);
  assert.deepEqual([a.x, a.y, b.x, b.y], [302, 100, 302, 400]);
  model.walls.push({ id: S.nextId(model, 'w'), x1: a.x, y1: a.y, x2: b.x, y2: b.y, t: 10, ext: false });
  S.rebuild(model, false);
  assert.deepEqual(areas(model), [59400, 60600]); // wall at x 302: 198 and 202 px wide
  assert.equal(model.openings.length, 1, 'the door is kept when its wall splits');
});

// deterministic pseudo-random numbers for the jitter test
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

test('an imprecise reading of a 7-room plan still gives the right rooms (50 jittered variants)', () => {
  const clean = [...box(100, 100, 900, 700), wall(100, 400, 900, 400), wall(400, 100, 400, 700), wall(650, 100, 650, 400), wall(650, 400, 650, 700)];
  // left column splits once more at x 250 in the top half
  clean.push(wall(250, 100, 250, 400));
  const truth = areas(read({ walls: clean }).model);
  assert.equal(truth.length, 7);
  const r = rng(42);
  for (let k = 0; k < 50; k++) {
    const j = () => (r() - 0.5) * 6; // ±3 px, under the 10 px wall thickness
    const noisy = clean.map((w) => ({ ...w, x1: w.x1 + j(), y1: w.y1 + j(), x2: w.x2 + j(), y2: w.y2 + j() }));
    const got = areas(read({ walls: noisy }).model);
    assert.equal(got.length, 7, `variant ${k}: ${got.length} rooms`);
    // ±3 px per wall moves the smallest room (150 px wide) by up to ~6%, so allow 7%
    got.forEach((a, i) => assert.ok(Math.abs(a - truth[i]) / truth[i] < 0.07, `variant ${k}: room ${i} ${a} vs ${truth[i]}`));
  }
});

test('server sanitise drops bad items, clips to the image and caps lists', () => {
  const raw = {
    is_floor_plan: true, problem: 'x'.repeat(500),
    walls: [{ x1: -5, y1: 10, x2: 2000, y2: 10, thickness: 8, exterior: true }, { x1: 'a', y1: 0, x2: 1, y2: 1 }, null, ...Array(900).fill({ x1: 1, y1: 1, x2: 2, y2: 2, thickness: 1, exterior: false })],
    openings: [{ kind: 'hatch', x1: 1, y1: 1, x2: 2, y2: 2 }, { kind: 'door', x1: 1, y1: 1, x2: 50, y2: 1 }],
    columns: [{ x: 1, y: 1, w: 0, h: 5 }, { x: 1, y: 1, w: 5, h: 5 }],
    rooms: [{ name: '  ', x: 1, y: 1 }, { name: 'غرفة النوم', x: 5, y: 5 }],
    dimensions: [{ text: '4.5', metres: 4.5, x1: 0, y1: 0, x2: 100, y2: 0 }, { text: '?', metres: -1, x1: 0, y1: 0, x2: 1, y2: 0 }],
    stated_area_m2: 'big', notes: ['ok']
  };
  const s = sanitize(raw, 1000, 800);
  assert.equal(s.walls.length, 800);
  assert.deepEqual([s.walls[0].x1, s.walls[0].x2], [0, 1000]);
  assert.equal(s.problem.length, 300);
  assert.deepEqual([s.openings.length, s.columns.length, s.rooms.length, s.dimensions.length], [1, 1, 1, 1]);
  assert.equal(s.rooms[0].name, 'غرفة النوم');
  assert.equal(s.stated_area_m2, 0);
  assert.equal(sanitize(null, 10, 10), null);
  assert.deepEqual(sanitize({}, 10, 10).walls, []);
});

test('server input check accepts a good image and rejects bad ones', () => {
  const ok = { type: 'image/png', width: 1200, height: 900, image: 'iVBORw0KGgo=' };
  assert.equal(checkInput(ok), null);
  for (const bad of [null, { ...ok, type: 'image/gif' }, { ...ok, width: 3000 }, { ...ok, height: 100 }, { ...ok, width: 1.5 }, { ...ok, image: '' }, { ...ok, image: 'not base64!' }, { ...ok, image: 'A'.repeat(4_000_001) }])
    assert.equal(typeof checkInput(bad), 'string', JSON.stringify(bad)?.slice(0, 80));
});

test('JSON is read from a reply with or without a fence', () => {
  assert.deepEqual(parseJSON('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJSON('Here it is:\n```json\n{"a":{"b":[1,2]}}\n```'), { a: { b: [1, 2] } });
  assert.throws(() => parseJSON('no json here'));
});
