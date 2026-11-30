// Spaceablers — floor plan reader: one floor plan image in, its structure out
// (walls, doors, windows, columns, room names, printed dimensions), in pixels of that image.
// The browser cleans the geometry up and the user confirms it before anything uses it.
import { askJSON, failure, limiter, clientIP, json } from './_lib/claude.js';

const MAX_SIDE = 2576;            // longest image edge Claude reads at full resolution
const MAX_B64 = 4_000_000;        // keeps the request under Vercel's 4.5 MB body limit
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const CAP = { walls: 800, openings: 400, columns: 300, rooms: 150, dimensions: 200, notes: 20 };

const num = { type: 'number' };
const SEG = { x1: num, y1: num, x2: num, y2: num };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const SCHEMA = obj({
  is_floor_plan: { type: 'boolean' },
  problem: { type: 'string', description: 'Empty when the image is a readable floor plan; otherwise why not' },
  walls: { type: 'array', items: obj({ ...SEG, thickness: num, exterior: { type: 'boolean' } }) },
  openings: { type: 'array', items: obj({ kind: { type: 'string', enum: ['door', 'window', 'opening'] }, ...SEG }) },
  columns: { type: 'array', items: obj({ x: num, y: num, w: num, h: num }) },
  rooms: { type: 'array', items: obj({ name: { type: 'string' }, x: num, y: num }) },
  dimensions: { type: 'array', items: obj({ text: { type: 'string' }, metres: num, ...SEG }) },
  stated_area_m2: { type: 'number', description: 'Total area printed on the plan in square metres, or 0 if none' },
  notes: { type: 'array', items: { type: 'string' } }
});

const system = (w, h) => `You read architectural floor plans and return their structure as data for a drawing editor.

The image is ${w} × ${h} pixels. Every coordinate you return is in pixels of this image: origin at the top-left corner, x to the right, y downwards. Be as exact as you can; a person will check your work against the image.

Walls
- Trace every wall as its centreline: one segment per straight run, from end to end.
- Where walls meet at a corner or a T, the segments must share the exact meeting point, so rooms close.
- Run the wall straight through doors, windows and openings; list those separately under openings.
- thickness is the drawn wall thickness in pixels. exterior is true for the outer walls of the unit.
- Ignore furniture, fixtures, floor hatching, grid lines, dimension lines, text, title blocks and north arrows.

Openings
- door: a gap with a door leaf or swing arc. window: thin parallel lines set in a wall. opening: a gap with no door.
- x1,y1 and x2,y2 are the two ends of the opening, on the wall centreline.

Columns: solid structural columns, as the bounding box x, y (top-left), w, h.

Rooms: every room name written on the plan exactly as written (any language), with x, y a point inside that room. Unnamed enclosed spaces need no entry.

Dimensions: every dimension you can read, with its text as printed, its value in metres, and x1,y1 to x2,y2 the two ends of the span it measures. Convert feet and inches to metres (1 ft = 0.3048 m). A bare number like 4500 on a metric plan is millimetres.

stated_area_m2: the total area if the plan prints one (convert sq ft: 1 m² = 10.764 sq ft), else 0.

If the image is not a floor plan, or is too blurred or cropped to read, set is_floor_plan false, explain in problem and return empty lists. Use notes for anything a checker should look at (for example a part of the plan you could not read).`;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clampTo = (v, max) => Math.max(0, Math.min(max, v));

// Keep only well-formed items, clip coordinates to the image and cap list sizes.
export function sanitize(raw, w, h) {
  if (!raw || typeof raw !== 'object') return null;
  const list = (k) => (Array.isArray(raw[k]) ? raw[k] : []);
  const seg = (o) => finite(o.x1) && finite(o.y1) && finite(o.x2) && finite(o.y2);
  const clip = (o) => ({ x1: clampTo(o.x1, w), y1: clampTo(o.y1, h), x2: clampTo(o.x2, w), y2: clampTo(o.y2, h) });
  const str = (s, n) => String(s ?? '').slice(0, n);
  return {
    is_floor_plan: raw.is_floor_plan === true,
    problem: str(raw.problem, 300),
    walls: list('walls').filter((o) => o && seg(o)).slice(0, CAP.walls)
      .map((o) => ({ ...clip(o), thickness: finite(o.thickness) && o.thickness > 0 ? Math.min(o.thickness, w / 4) : 0, exterior: o.exterior === true })),
    openings: list('openings').filter((o) => o && seg(o) && ['door', 'window', 'opening'].includes(o.kind)).slice(0, CAP.openings)
      .map((o) => ({ kind: o.kind, ...clip(o) })),
    columns: list('columns').filter((o) => o && [o.x, o.y, o.w, o.h].every(finite) && o.w > 0 && o.h > 0).slice(0, CAP.columns)
      .map((o) => ({ x: clampTo(o.x, w), y: clampTo(o.y, h), w: Math.min(o.w, w), h: Math.min(o.h, h) })),
    rooms: list('rooms').filter((o) => o && finite(o.x) && finite(o.y) && String(o.name || '').trim()).slice(0, CAP.rooms)
      .map((o) => ({ name: str(o.name, 60).trim(), x: clampTo(o.x, w), y: clampTo(o.y, h) })),
    dimensions: list('dimensions').filter((o) => o && seg(o) && finite(o.metres) && o.metres > 0 && o.metres < 500).slice(0, CAP.dimensions)
      .map((o) => ({ text: str(o.text, 40), metres: o.metres, ...clip(o) })),
    stated_area_m2: finite(raw.stated_area_m2) && raw.stated_area_m2 > 0 && raw.stated_area_m2 < 1e6 ? raw.stated_area_m2 : 0,
    notes: list('notes').slice(0, CAP.notes).map((s) => str(s, 300))
  };
}

// Check the request body. Returns an error string or null.
export function checkInput(b) {
  if (!b || typeof b !== 'object') return 'Send JSON with image, type, width and height.';
  if (!TYPES.includes(b.type)) return 'The image must be PNG, JPEG or WebP.';
  if (!Number.isInteger(b.width) || !Number.isInteger(b.height) || b.width < 200 || b.height < 200) return 'The image must be at least 200 × 200 pixels.';
  if (Math.max(b.width, b.height) > MAX_SIDE) return `The image must be at most ${MAX_SIDE} pixels on its longest side.`;
  if (typeof b.image !== 'string' || !b.image || b.image.length > MAX_B64 || !/^[A-Za-z0-9+/]+=*$/.test(b.image)) return 'The image is missing, too large or not base64.';
  return null;
}

const limited = limiter(5, 10 * 60_000);

export async function POST(request) {
  // Optional shared code so only your team can spend AI credit: set READ_PLAN_CODE on the server.
  const code = (process.env.READ_PLAN_CODE || '').trim();
  if (code && request.headers.get('x-access-code') !== code) return json({ error: 'Enter the access code to read plans.', needCode: true }, 401);
  if (limited(clientIP(request))) return json({ error: 'Too many plans read from here. Wait ten minutes and try again.' }, 429);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Send JSON with image, type, width and height.' }, 400); }
  const bad = checkInput(body);
  if (bad) return json({ error: bad }, 400);

  try {
    const raw = await askJSON({
      system: system(body.width, body.height),
      content: [
        { type: 'image', source: { type: 'base64', media_type: body.type, data: body.image } },
        { type: 'text', text: 'Read this floor plan.' }
      ],
      schema: SCHEMA, effort: 'high', maxTokens: 64000
    });
    const plan = sanitize(raw, body.width, body.height);
    if (!plan) return json({ error: 'The AI returned an incomplete reading. Try again.' }, 502);
    return json({ plan });
  } catch (err) {
    const f = failure(err);
    return json({ error: f.error }, f.status);
  }
}
