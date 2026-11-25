#!/usr/bin/env node
// Build a Spaceablers plan as an editable 3D building in the local Pascal editor.
//
//   node scripts/pascal-push.mjs --type gym --w 22 --d 16 --cap 35 --style scandi --tier premium
//
// Needs the local Pascal editor running (npx @pascal-app/cli editor). Everything stays on this Mac:
// it talks to Pascal's local MCP service, creates a private project, converts the plan, checks and
// saves it, and prints the editor link. Add --dry to print the payload summary without touching Pascal.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASCAL = ['--yes', '--package=@pascal-app/cli@1.0.6', 'pascal', 'mcp', 'connect'];

// ---- brief from the command line
const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(s => { const [k, ...v] = s.trim().split(/\s+/); return [k, v.join(' ') || true]; }));
const brief = { type: args.type || 'office', w: +(args.w || 18), d: +(args.d || 12), cap: +(args.cap || 16), style: args.style || 'modern', tier: args.tier || 'premium', auth: args.auth || 'dm' };

// ---- run the planner exactly as the website does
const ctx = vm.createContext({ console, Math, JSON });
ctx.window = ctx;
for (const f of ['data.js', 'furnish.js', 'planner.js', 'pascal-export.js']) vm.runInContext(readFileSync(join(ROOT, 'js', f), 'utf8'), ctx, { filename: f });
const D = ctx.SPACE_DATA;
if (!D.TYPES[brief.type]) { console.error('Unknown --type. Use one of: ' + Object.keys(D.TYPES).join(', ')); process.exit(1); }
if (!D.STYLES[brief.style]) { console.error('Unknown --style. Use one of: ' + Object.keys(D.STYLES).join(', ')); process.exit(1); }
const plan = ctx.SPACE_PLAN(brief);
if (plan.error) { console.error('Planner: ' + plan.error); process.exit(1); }
const out = ctx.SPACE_PASCAL(plan, D.STYLES[brief.style]);
const T = D.TYPES[brief.type];
const name = `Spaceablers · ${T.label} ${brief.w}×${brief.d} m · ${brief.cap} ${T.cap.toLowerCase()}`;
console.log(`${name}\n  plan: ${plan.rooms.length} rooms, ${plan.items.length} furniture pieces  →  Pascal: ${out.summary.walls} walls, ${out.summary.rooms} rooms, ${out.summary.items} items`);
if (args.dry) { writeFileSync(join(ROOT, 'scripts', 'last-payload.json'), JSON.stringify(out.payload, null, 1)); console.log('  dry run: payload written to scripts/last-payload.json'); process.exit(0); }

// ---- minimal MCP client over stdio
const p = spawn('npx', PASCAL, { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '', id = 0; const waiting = new Map();
p.stdout.on('data', d => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1); let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.id != null && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
  }
});
const rpc = (method, params) => new Promise(res => { const k = ++id; waiting.set(k, res); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: k, method, params }) + '\n'); });
const call = async (tool, a) => {
  const r = await rpc('tools/call', { name: tool, arguments: a });
  if (r.error) throw new Error(`${tool}: ${r.error.message}`);
  const text = (r.result.content || []).filter(x => x.type === 'text').map(x => x.text).join('\n');
  let data = r.result.structuredContent; if (!data) { try { data = JSON.parse(text); } catch { data = { text }; } }
  if (r.result.isError) { const e = new Error(`${tool} refused: ${text.slice(0, 1500)}`); e.data = data; throw e; }
  return data;
};

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spaceablers', version: '1' } });
  p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

  const proj = await call('create_project', { name, isPrivate: true });
  const pid = proj.projectId || proj.id || (proj.project && proj.project.id);
  console.log('  project created: ' + pid);
  // the local service shares one working scene between connections: bind the new, empty project's scene
  await call('load_scene', { id: pid });
  const st00 = await call('get_project_status', { id: pid });
  // Pascal starts a new local project from the session's working scene; when that holds an earlier
  // Spaceablers conversion, replace: true rewrites it with this plan instead of refusing.
  const inherited = (st00.nodeCount || 0) > 10;
  if (inherited) console.log('  new project started from the previous working scene; replacing that conversion');
  // stand the unit centred on Pascal's site before the walls go up
  await call('place_building', { outline: [[0, 0], [brief.w, 0], [brief.w, brief.d], [0, brief.d]] });
  const rep = await call('author_scene', { payload: out.payload, replace: inherited });
  writeFileSync(join(ROOT, 'scripts', 'last-report.json'), JSON.stringify(rep, null, 1));
  const n = k => (Array.isArray(rep[k]) ? rep[k].length : 0);
  console.log(`  converted: ${n('defects')} defects, ${n('warnings')} warnings, ${n('defaults')} defaults (full report: scripts/last-report.json)`);
  const ver = await call('verify_scene', {});
  writeFileSync(join(ROOT, 'scripts', 'last-verify.json'), JSON.stringify(ver, null, 1));
  console.log(`  verify_scene: ${ver.hasIssues ? 'issues reported (scripts/last-verify.json)' : 'no issues'}`);
  const st0 = await call('get_project_status', { id: pid });
  await call('save_scene', { id: pid, name, saveMode: 'draft', expectedVersion: st0.latestVersion || undefined });
  const st = await call('get_project_status', { id: pid });
  console.log(`  saved draft · version ${st.latestVersion ?? '?'} · ${st.nodeCount ?? '?'} nodes`);
  console.log('\nOpen in Pascal: ' + (st.editorUrl || proj.editorUrl));
} catch (e) {
  console.error('\n' + e.message);
  process.exitCode = 1;
} finally { p.kill(); }
