// Local preview: serves the static site and runs the api/*.js routes the way Vercel does.
// Usage: put ANTHROPIC_API_KEY=... or OPENROUTER_API_KEY=... in .env.local (never deployed), then `npm run dev`.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 5179;

// load .env.local without printing it
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env.local */ }

// routes: file name -> handler module, loaded on first use; body limits match what each route accepts
const ROUTES = { 'ai-plan': 16_384, 'read-plan': 8_000_000 };
const handlers = {};
// same security headers as production (vercel.json), so CSP problems show up locally
const SITE_HEADERS = Object.fromEntries((JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers.find((h) => h.source === '/(.*)')?.headers || []).map((h) => [h.key, h.value.replace(/;\s*upgrade-insecure-requests/, '')]));  // plain http locally
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain', '.xml': 'application/xml' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = url.pathname.match(/^\/api\/([a-z-]+)$/);
  if (route && ROUTES[route[1]]) {
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > ROUTES[route[1]]) { res.writeHead(413).end(); return; } chunks.push(c); }
    handlers[route[1]] ||= (await import(`../api/${route[1]}.js`)).POST;
    const out = await handlers[route[1]](new Request(url, { method: 'POST', headers: req.headers, body: Buffer.concat(chunks) }));
    res.writeHead(out.status, Object.fromEntries(out.headers)).end(await out.text());
    return;
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  let file = path.join(ROOT, rel);
  const parts = path.relative(ROOT, file).split(path.sep);
  // stay inside the site; never serve server code, tooling or dotfiles like .env.local
  if (parts[0] === '..' || path.isAbsolute(parts[0]) || ['api', 'scripts', 'node_modules', 'package.json', 'package-lock.json'].includes(parts[0]) || parts.some((p) => p.startsWith('.'))) {
    res.writeHead(404).end('Not found'); return;
  }
  if (!path.extname(file) && fs.existsSync(file + '.html')) file += '.html'; // cleanUrls, like vercel.json
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { ...SITE_HEADERS, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  });
}).listen(PORT, '127.0.0.1', async () => {
  console.log(`Spaceablers dev server: http://127.0.0.1:${PORT}/planner`);
  const { aiModel } = await import('../api/_lib/claude.js');
  const ai = aiModel() ? 'on, model ' + aiModel() : 'off (add ANTHROPIC_API_KEY or OPENROUTER_API_KEY to .env.local)';
  console.log(`Floor plan reader: http://127.0.0.1:${PORT}/structure`);
  console.log('AI: ' + ai);
});
