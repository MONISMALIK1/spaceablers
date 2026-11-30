// Loads the browser engine (data.js, furnish.js, planner.js) into a Node sandbox.
// The scripts attach to `window`, so the sandbox's global doubles as window.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['js/data.js', 'js/furnish.js', 'js/planner.js'];

export function loadEngine() {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return { plan: ctx.SPACE_PLAN, DATA: ctx.SPACE_DATA };
}
