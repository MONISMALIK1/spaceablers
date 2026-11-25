#!/usr/bin/env node
// Spaceablers -> Blender: runs the planner exactly as the website does and writes a scene file
// that scripts/blender-build.py turns into a lit, furnished .blend.
//
//   node scripts/blender-export.mjs --type cafe --w 16 --d 11 --cap 40 --style industrial --tier premium
//
// Output: blender/<type>-<style>.json. Plan x stays x, plan y (0 = back wall) is depth; metres.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(s => { const [k, ...v] = s.trim().split(/\s+/); return [k, v.join(' ') || true]; }));
const brief = { type: args.type || 'cafe', w: +(args.w || 16), d: +(args.d || 11), cap: +(args.cap || 40), style: args.style || 'industrial', tier: args.tier || 'premium', auth: args.auth || 'dm' };

const ctx = vm.createContext({ console, Math, JSON });
ctx.window = ctx;
for (const f of ['data.js', 'furnish.js', 'planner.js', 'pascal-export.js']) vm.runInContext(readFileSync(join(ROOT, 'js', f), 'utf8'), ctx, { filename: f });
const D = ctx.SPACE_DATA;
if (!D.TYPES[brief.type]) { console.error('Unknown --type. Use one of: ' + Object.keys(D.TYPES).join(', ')); process.exit(1); }
if (!D.STYLES[brief.style]) { console.error('Unknown --style. Use one of: ' + Object.keys(D.STYLES).join(', ')); process.exit(1); }
const plan = ctx.SPACE_PLAN(brief);
if (plan.error) { console.error('Planner: ' + plan.error); process.exit(1); }
const style = D.STYLES[brief.style];
const out = ctx.SPACE_PASCAL(plan, style); // reuse its walls, openings and per-piece furniture modules
const level = out.payload.levels[0];

// ---- run each furniture module against a tiny stand-in for three.js and record the primitives it makes
function parts(code) {
  const rec = [];
  class Geo { constructor(t, a) { this.t = t; this.a = a; } }
  class Mat { constructor(o = {}) { Object.assign(this, { roughness: 0.7, metalness: 0 }, o); } }
  class Mesh { constructor(g, m) { this.g = g; this.material = m; const p = this.position = { x: 0, y: 0, z: 0, set(x, y, z) { p.x = x; p.y = y; p.z = z; } }; } }
  class Group { add(m) { rec.push(m); } }
  const THREE = { Group, Mesh, MeshStandardMaterial: Mat,
    BoxGeometry: class extends Geo { constructor(...a) { super('box', a); } },
    CylinderGeometry: class extends Geo { constructor(...a) { super('cyl', a); } },
    IcosahedronGeometry: class extends Geo { constructor(...a) { super('ico', a); } } };
  const src = code.replace(/^import .*\n/m, '').replace(/^export const .*\n/m, '').replace('export default function build', 'function build');
  new Function('THREE', src + '\nreturn build()')(THREE);
  return rec.map(m => ({ t: m.g.t, a: m.g.a, pos: [m.position.x, m.position.y, m.position.z],
    mat: { name: (m.material.name || 'finish').replace(/^slot_/, ''), color: String(m.material.color), roughness: m.material.roughness,
      metalness: m.material.metalness || 0, opacity: m.material.transparent ? m.material.opacity : 1 } }));
}

const T = D.TYPES[brief.type];
const scene = {
  name: `Spaceablers · ${T.label} ${brief.w}×${brief.d} m · ${brief.cap} ${T.cap.toLowerCase()}`,
  brief, W: plan.W, D: plan.D, style: { key: brief.style, label: style.label, c: style.c, ceiling: style.ceiling },
  commercial: !D.RESIDENTIAL[brief.type],
  rooms: plan.rooms.map(r => ({ name: r.name, x: r.x, y: r.y, w: r.w, h: r.h, cat: r.cat, open: !!r.open, color: style.c[r.cat] || style.c.work })),
  walls: level.walls.map(w => ({ start: w.start, end: w.end, height: w.height, thickness: w.thickness, color: w.color, openings: w.openings })),
  items: level.items.map(i => ({ name: i.name, category: i.category, position: i.position, rotation: i.rotation, parts: parts(i.code) })),
  life: plan.life, cost: plan.cost
};
mkdirSync(join(ROOT, 'blender'), { recursive: true });
const file = join(ROOT, 'blender', `${brief.type}-${brief.style}.json`);
writeFileSync(file, JSON.stringify(scene));
console.log(`${scene.name}\n  ${scene.rooms.length} rooms, ${scene.walls.length} walls, ${scene.items.length} pieces -> ${file}`);
