// Spaceablers engine tests: run every unit type across a grid of floor sizes and
// capacities, and check the geometric and code-check invariants of each plan.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './load-engine.mjs';

const { plan, DATA } = loadEngine();
const EPS = 0.01, CORR = 1.5;
const TYPES = Object.keys(DATA.TYPES);
const WIDTHS = [6, 8, 10, 14, 18, 24, 32, 45, 60];
const DEPTHS = [6, 8, 10, 12, 16, 24, 40];

function caps(T) {
  const { capMin: lo, capMax: hi } = T;
  return [...new Set([lo, T.def.cap, Math.round((lo + hi) / 2), hi])];
}
const overlap = (a, b) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
const inside = (b, r) => b.x >= r.x - EPS && b.y >= r.y - EPS && b.x + b.w <= r.x + r.w + EPS && b.y + b.h <= r.y + r.h + EPS;
const brief = (type, w, d, cap, extra = {}) => ({ type, w, d, cap, style: 'modern', tier: 'premium', auth: 'dm', ...extra });

// Every opening (door, open side, entry, exit) as a segment on its wall.
function openings(p) {
  return p.walls.flatMap((w) => w.op.map((o) => (w.h
    ? { h: true, c: w.y1, a: o.a, b: o.b, kind: o.kind }
    : { h: false, c: w.x1, a: o.a, b: o.b, kind: o.kind })));
}
// Length of an opening that lies on the room's boundary.
function onBoundary(o, r) {
  const edges = o.h ? [r.y, r.y + r.h] : [r.x, r.x + r.w];
  const [lo, hi] = o.h ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
  if (!edges.some((e) => Math.abs(e - o.c) < EPS)) return 0;
  return Math.max(0, Math.min(hi, o.b) - Math.max(lo, o.a));
}

// Build the whole grid once; each test checks one invariant across it.
const GRID = [];
for (const type of TYPES) for (const w of WIDTHS) for (const d of DEPTHS) for (const cap of caps(DATA.TYPES[type])) {
  const input = brief(type, w, d, cap);
  GRID.push({ input, out: plan(input) });
}
const OK = GRID.filter((g) => !g.out.error);
const tag = ({ input: i }) => `${i.type} ${i.w}×${i.d} cap ${i.cap}`;

function every(list, check) {
  const bad = [];
  for (const g of list) { const why = check(g.out, g.input); if (why) bad.push(`${tag(g)}: ${why}`); }
  assert.equal(bad.length, 0, `${bad.length} plans fail:\n  ${bad.slice(0, 15).join('\n  ')}`);
}

test('grid produces plans for every type', () => {
  for (const type of TYPES) {
    const n = OK.filter((g) => g.input.type === type).length;
    assert.ok(n >= 20, `${type}: only ${n} valid plans in the grid`);
  }
});

test('never throws; failures come back as an error message', () => {
  every(GRID, (p) => (p.error !== undefined && (typeof p.error !== 'string' || !p.error || /undefined|NaN|null/.test(p.error)) ? `bad error "${p.error}"` : null));
});

test('default brief of every type plans cleanly', () => {
  for (const type of TYPES) {
    const T = DATA.TYPES[type], p = plan(brief(type, T.def.w, T.def.d, T.def.cap));
    assert.equal(p.error, undefined, `${type}: ${p.error}`);
    assert.ok(p.fit.got >= p.fit.want, `${type}: only ${p.fit.got} of ${p.fit.want} ${T.cap}`);
  }
});

test('same brief gives the same plan', () => {
  for (const g of OK.filter((_, i) => i % 25 === 0)) {
    assert.equal(JSON.stringify(plan({ ...g.input })), JSON.stringify(g.out), tag(g));
  }
});

test('no NaN or infinite numbers anywhere in a plan', () => {
  every(OK, (p) => {
    let bad = null;
    JSON.stringify(p, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad = bad || k; return v; });
    // JSON.stringify turns NaN into null; look for that too
    const walk = (o, k) => {
      if (typeof o === 'number' && !Number.isFinite(o)) bad = bad || k;
      else if (o && typeof o === 'object' && k !== 'type') for (const [kk, v] of Object.entries(o)) walk(v, kk);
    };
    walk(p.rooms, 'rooms'); walk(p.items, 'items'); walk(p.walls, 'walls'); walk(p.doors, 'doors'); walk(p.cost, 'cost');
    return bad && `non-finite value at "${bad}"`;
  });
});

test('rooms stay inside the floor and never overlap', () => {
  const floor = (p) => ({ x: 0, y: 0, w: p.W, h: p.D });
  every(OK, (p) => {
    for (const r of p.rooms) if (!inside(r, floor(p))) return `${r.name} leaves the floor`;
    for (let i = 0; i < p.rooms.length; i++) for (let j = i + 1; j < p.rooms.length; j++)
      if (overlap(p.rooms[i], p.rooms[j])) return `${p.rooms[i].name} overlaps ${p.rooms[j].name}`;
    return null;
  });
});

test('rooms fill the floor, leaving only the corridor', () => {
  every(OK, (p) => {
    const used = p.rooms.reduce((s, r) => s + r.w * r.h, 0);
    const rowB = p.rooms.find((r) => r.row === 'B');
    const corridor = p.twoRows ? CORR * p.W + CORR * rowB.h : 0;
    const gap = p.A - used - corridor;
    return Math.abs(gap) > 0.05 ? `${gap.toFixed(2)} m² unaccounted for` : null;
  });
});

test('no room narrower than 1.2 m', () => {
  every(OK, (p) => {
    const r = p.rooms.find((x) => x.w < 1.2 - EPS || x.h < 1.2 - EPS);
    return r && `${r.name} is ${r.w.toFixed(2)} × ${r.h.toFixed(2)} m`;
  });
});

test('every room can be entered', () => {
  every(OK, (p) => {
    const ops = openings(p);
    for (const r of p.rooms) {
      const len = ops.reduce((m, o) => Math.max(m, onBoundary(o, r)), 0);
      if (len < 0.6 - EPS) return `${r.name} has no door or opening (widest ${len.toFixed(2)} m)`;
    }
    return null;
  });
});

test('the main space opens onto the entrance', () => {
  every(OK, (p) => {
    const main = p.rooms.find((r) => r.row === 'M'), entry = openings(p).find((o) => o.kind === 'entry');
    if (!entry) return 'no entrance';
    // entrance is on the front wall, either into the main space or into the open front column room
    const into = p.rooms.filter((r) => onBoundary(entry, r) > 0.3);
    return into.some((r) => r === main || r.open) ? null : `entrance opens into ${into.map((r) => r.name).join(', ') || 'nothing'}`;
  });
});

test('openings sit inside their wall and never overlap each other', () => {
  every(OK, (p) => {
    for (const w of p.walls) {
      const [lo, hi] = w.h ? [w.x1, w.x2] : [w.y1, w.y2];
      for (const o of w.op) if (o.a < lo - EPS || o.b > hi + EPS || o.b <= o.a) return `${o.kind} ${o.a.toFixed(2)}–${o.b.toFixed(2)} outside wall ${lo}–${hi}`;
      for (let i = 1; i < w.op.length; i++) if (w.op[i].a < w.op[i - 1].b - EPS) return `${w.op[i - 1].kind} and ${w.op[i].kind} overlap on one wall`;
    }
    return null;
  });
});

test('furniture sits in its room, out of door swings, without clashing', () => {
  every(OK, (p) => {
    const byId = Object.fromEntries(p.rooms.map((r) => [r.id, r]));
    const swings = p.doors.map((d) => {
      const xs = [d.hx, d.hx + d.ux * d.w + d.nx * d.w], ys = [d.hy, d.hy + d.uy * d.w + d.ny * d.w];
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x || 0.05, h: Math.max(...ys) - y || 0.05 };
    });
    for (const it of p.items) {
      const r = byId[it.room];
      if (!r) return `${it.label} has no room`;
      if (!inside(it, r)) return `${it.label} leaves ${r.name}`;
      if (swings.some((s) => overlap(s, it))) return `${it.label} blocks a door in ${r.name}`;
    }
    const solid = p.items.filter((i) => i.kind !== 'rug');
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++)
      if (solid[i].room === solid[j].room && overlap(solid[i], solid[j])) return `${solid[i].label} clashes with ${solid[j].label}`;
    return null;
  });
});

test('a capacity shortfall is always reported as a high warning', () => {
  every(OK, (p) => (p.fit.got < p.fit.want && !p.warn.some(([lvl, msg]) => lvl === 'high' && /fit|exceed|Only/.test(msg))
    ? `only ${p.fit.got} of ${p.fit.want} placed with no warning` : null));
});

test('placed capacity matches the furniture actually drawn', () => {
  const kindFor = { office: ['desk', 'M'], cafe: ['chair', 'M'], salon: ['station', 'M'] };
  every(OK.filter((g) => kindFor[g.input.type]), (p, i) => {
    const [kind] = kindFor[i.type], main = p.rooms.find((r) => r.row === 'M');
    const n = p.items.filter((it) => it.room === main.id && it.kind === kind).length;
    return n !== p.fit.got ? `fit.got ${p.fit.got} but ${n} ${kind}s drawn` : null;
  });
});

test('fit-out cost is the tier rate times the floor area in sq ft', () => {
  for (const tier of ['standard', 'premium', 'luxury']) for (const type of TYPES) {
    const p = plan(brief(type, 20, 14, DATA.TYPES[type].def.cap, { tier }));
    if (p.error) continue;
    const sqft = 20 * 14 * DATA.SQFT, [lo, hi] = DATA.TYPES[type].rate[tier];
    assert.ok(Math.abs(p.cost[0] - lo * sqft) < 1 && Math.abs(p.cost[1] - hi * sqft) < 1, `${type} ${tier}`);
    assert.ok(p.cost[0] <= p.cost[1], `${type} ${tier}: low above high`);
  }
});

test('fire check: residential has none, commercial counts load and exits', () => {
  every(OK, (p, i) => {
    if (DATA.RESIDENTIAL[i.type]) return p.life === null ? null : 'residential plan has a fire check';
    const L = p.life;
    if (!L) return 'commercial plan has no fire check';
    const sum = p.rooms.reduce((s, r) => s + (r.occ || 0), 0);
    if (sum !== L.load) return `room loads add to ${sum}, life.load is ${L.load}`;
    const need = L.load <= 49 ? 1 : L.load <= 500 ? 2 : L.load <= 1000 ? 3 : 4;
    if (L.need !== need) return `load ${L.load} needs ${need} exits, engine says ${L.need}`;
    if (L.need > L.have && !p.warn.some(([lvl, m]) => lvl === 'high' && /exits/.test(m))) return 'missing exits not warned';
    if (Math.abs(L.reqW - L.load * 0.0051) > 1e-9) return 'exit width formula changed';
    return null;
  });
});

test('dropped optional rooms are named in a warning', () => {
  every(OK, (p, i) => {
    const full = plan({ ...i, w: 60, d: 40 });
    if (full.error) return null;
    const missing = full.rooms.map((r) => r.name).filter((n) => !p.rooms.some((r) => r.name === n));
    const note = p.warn.find(([, m]) => m.startsWith('Left out'));
    const unexplained = missing.filter((n) => !(note && note[1].includes(n)));
    return unexplained.length ? `missing ${unexplained.join(', ')} with no warning` : null;
  });
});

test('out-of-range briefs are rejected with a message', () => {
  const T = DATA.TYPES.office;
  for (const b of [brief('office', 5.9, 12, 10), brief('office', 61, 12, 10), brief('office', 18, 5, 10), brief('office', 18, 41, 10),
    brief('office', 18, 12, T.capMin - 1), brief('office', 18, 12, T.capMax + 1), brief('office', 'abc', 12, 10), brief('office', 18, 12, NaN)]) {
    const p = plan(b);
    assert.equal(typeof p.error, 'string', JSON.stringify(b));
  }
});

test('unknown type or tier is rejected, not thrown', () => {
  for (const b of [brief('spaceship', 18, 12, 10), brief('office', 18, 12, 10, { tier: 'gold' })]) {
    let p;
    assert.doesNotThrow(() => { p = plan(b); }, JSON.stringify(b));
    assert.equal(typeof p.error, 'string', JSON.stringify(b));
  }
});
