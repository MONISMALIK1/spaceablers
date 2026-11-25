// Spaceablers — generate furniture 3D models with fal.ai, once, into assets/models/.
// Pipeline per kind: FLUX schnell product image -> TRELLIS (or Hunyuan3D v2) -> .glb
// The planner's 3D view loads assets/models/manifest.json and swaps its boxes for
// these models, scaled to each item's real footprint. Kinds without a model keep the box.
//
// Usage: put FAL_KEY=... in .env.local (never deployed), then
//   node scripts/fal-models.mjs                 # every kind that has no model yet
//   node scripts/fal-models.mjs chair desk      # only these kinds
//   node scripts/fal-models.mjs --force chair   # regenerate even if it exists
//   node scripts/fal-models.mjs --model hunyuan # use fal-ai/hunyuan3d/v2 instead of trellis
// Each kind costs one image + one 3D generation on your fal.ai account.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'models');
const MANIFEST = path.join(OUT, 'manifest.json');

try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env.local */ }

// What each furniture kind (js/data.js ITEM) should look like. rug, mat and shower
// trays are flat, so they stay as boxes.
const KINDS = {
  desk: 'a modern office desk with a light oak top and thin black metal legs',
  chair: 'a modern upholstered office chair in grey fabric',
  table: 'a square modern dining table with a light oak top and black metal legs',
  sofa: 'a modern three-seat sofa in warm grey fabric',
  couch: 'a white padded medical examination couch',
  bed: 'a modern double bed with a upholstered grey headboard and white bedding',
  wardrobe: 'a tall modern two-door wardrobe in light oak',
  counter: 'a modern retail service counter with a stone top',
  shelf: 'a tall black metal shelving unit with four shelves',
  wc: 'a white wall-hung toilet',
  basin: 'a white washbasin on a small vanity cabinet',
  fridge: 'a tall stainless steel refrigerator',
  appliance: 'a white commercial kitchen appliance unit, oven and hob',
  cabinet: 'a modern low storage cabinet in light oak with doors',
  podium: 'a low round white display podium',
  rack: 'a black metal clothing rail rack',
  screen: 'a freestanding grey fabric office partition screen',
  tv: 'a low modern TV media unit in light oak',
  plant: 'a tall green indoor plant in a grey stone pot',
  nightstand: 'a small modern bedside nightstand in light oak with a drawer',
  bench: 'a modern upholstered waiting bench in grey fabric',
  island: 'a kitchen island with a white stone top and oak base',
  locker: 'a grey metal staff locker unit with four doors',
  booth: 'a cafe booth seat with a tall upholstered back in grey fabric',
  station: 'a hair salon styling station with a mirror and stone counter',
  washunit: 'a salon hair wash unit with black basin and reclining chair',
  cardio: 'a modern treadmill',
  weights: 'a black dumbbell rack with dumbbells'
};

const MODELS = {
  trellis: { id: 'fal-ai/trellis', input: (url) => ({ image_url: url, texture_size: '1024', mesh_simplify: 0.95 }) },
  hunyuan: { id: 'fal-ai/hunyuan3d/v2', input: (url) => ({ input_image_url: url, textured_mesh: true }) }
};

const args = process.argv.slice(2);
const force = args.includes('--force');
const mi = args.indexOf('--model');
const modelName = mi >= 0 ? args[mi + 1] : 'trellis';
const MODEL = MODELS[modelName];
const only = args.filter((a, i) => !a.startsWith('--') && !(mi >= 0 && i === mi + 1));

if (!MODEL) { console.error(`Unknown --model "${modelName}". Use: ${Object.keys(MODELS).join(', ')}`); process.exit(1); }
if (!process.env.FAL_KEY) { console.error('FAL_KEY is missing. Add FAL_KEY=... to .env.local (get one at fal.ai/dashboard/keys).'); process.exit(1); }
const bad = only.filter((k) => !KINDS[k]);
if (bad.length) { console.error(`Unknown kind(s): ${bad.join(', ')}. Known: ${Object.keys(KINDS).join(', ')}`); process.exit(1); }

const HEAD = { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// fal queue API: submit, poll the returned status_url, then read response_url
async function run(endpoint, input, label) {
  const sub = await fetch(`https://queue.fal.run/${endpoint}`, { method: 'POST', headers: HEAD, body: JSON.stringify(input) });
  if (!sub.ok) throw new Error(`${label}: submit failed ${sub.status} ${await sub.text()}`);
  const { status_url, response_url } = await sub.json();
  for (let t = 0; t < 300; t++) {
    await wait(t < 5 ? 1000 : 3000);
    const s = await fetch(status_url, { headers: HEAD });
    if (!s.ok) throw new Error(`${label}: status ${s.status} ${await s.text()}`);
    const { status } = await s.json();
    if (status === 'COMPLETED') break;
    if (t === 299) throw new Error(`${label}: timed out`);
  }
  const res = await fetch(response_url, { headers: HEAD });
  if (!res.ok) throw new Error(`${label}: result ${res.status} ${await res.text()}`);
  return res.json();
}

async function generate(kind) {
  const prompt = `Product photo of ${KINDS[kind]}, single object, entire object in frame, three-quarter front view, plain white background, soft studio light, no people, no text`;
  const img = await run('fal-ai/flux/schnell', { prompt, image_size: 'square_hd', num_images: 1 }, `${kind} image`);
  const imageUrl = img.images?.[0]?.url;
  if (!imageUrl) throw new Error(`${kind} image: no image in result`);
  const mesh = await run(MODEL.id, MODEL.input(imageUrl), `${kind} 3D`);
  const meshUrl = mesh.model_mesh?.url;
  if (!meshUrl) throw new Error(`${kind} 3D: no model_mesh in result`);
  const glb = Buffer.from(await (await fetch(meshUrl)).arrayBuffer());
  if (glb.subarray(0, 4).toString() !== 'glTF') throw new Error(`${kind} 3D: result is not a .glb file`);
  fs.writeFileSync(path.join(OUT, `${kind}.glb`), glb);
  return glb.length;
}

fs.mkdirSync(OUT, { recursive: true });
let manifest = {};
try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { /* first run */ }

const todo = (only.length ? only : Object.keys(KINDS)).filter((k) => force || !manifest[k]);
if (!todo.length) { console.log('Nothing to do: every kind already has a model (use --force to redo).'); process.exit(0); }
console.log(`Generating ${todo.length} model(s) with ${MODEL.id}: ${todo.join(', ')}`);

let failed = 0;
for (const kind of todo) {
  const t0 = Date.now();
  try {
    const bytes = await generate(kind);
    // yaw (degrees) turns the model if its front does not face +z; edit by hand if a piece looks backwards
    manifest[kind] = { file: `${kind}.glb`, yaw: manifest[kind]?.yaw ?? 0, model: MODEL.id };
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`  ✓ ${kind}  ${(bytes / 1048576).toFixed(1)} MB  ${Math.round((Date.now() - t0) / 1000)}s`);
  } catch (e) {
    failed++;
    console.error(`  ✗ ${kind}  ${e.message}`);
  }
}
console.log(failed ? `Done with ${failed} failure(s). Re-run to retry them.` : 'Done.');
process.exit(failed ? 1 : 0);
