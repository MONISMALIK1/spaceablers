// Spaceablers — AI brief: turns a plain-language request into the planner's brief.
// Claude only reads the request; the existing planner engine (js/planner.js) draws
// the layout, so walls, room sizes and fire checks stay deterministic.
import { askJSON, failure, limiter, clientIP, json } from './_lib/claude.js';

const MAX_PROMPT = 800;
const TYPES = ['office', 'retail', 'cafe', 'clinic', 'salon', 'gym', 'pharmacy', 'apartment', 'villa'];
const STYLES = ['modern', 'arabic', 'industrial', 'scandi', 'luxury'];
const TIERS = ['standard', 'premium', 'luxury'];
const AUTHS = ['dm', 'dda', 'trakhees'];

const SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: TYPES },
    w: { type: 'number', description: 'Floor width in metres (6 to 60)' },
    d: { type: 'number', description: 'Floor depth in metres (6 to 40)' },
    cap: { type: 'integer', description: 'Capacity, meaning depends on type' },
    style: { type: 'string', enum: STYLES },
    tier: { type: 'string', enum: TIERS },
    auth: { type: 'string', enum: AUTHS },
    summary: { type: 'string', description: 'One sentence: what will be planned' },
    assumptions: { type: 'array', items: { type: 'string' }, description: 'Values you had to guess or convert' }
  },
  required: ['type', 'w', 'd', 'cap', 'style', 'tier', 'auth', 'summary', 'assumptions'],
  additionalProperties: false
};

const SYSTEM = `You turn a client's description of a commercial or residential space in Dubai into a brief for a space-planning engine. Return only the brief.

Space types and what "cap" means for each (allowed range):
- office: staff working there (1-200)
- retail: fitting rooms (0-12)
- cafe: café or restaurant dining seats (4-300)
- clinic: doctor consult rooms (1-16)
- salon: beauty salon styling stations (2-30)
- gym: peak users training at once (10-200)
- pharmacy: pharmacists on duty (1-6)
- apartment: bedrooms (1-4)
- villa: bedrooms, ground floor (1-5)

Dimensions: width 6-60 m, depth 6-40 m. Convert feet or square feet to metres (1 m = 3.281 ft, 1 m² = 10.764 sq ft). If only an area is given, choose a width about 1.4 times the depth that gives that area. If no size is given, pick a typical size for the type and capacity and say so in assumptions.

Style: modern (modern minimal), arabic (Arabian contemporary), industrial, scandi (Scandinavian), luxury. Default modern.
Finish tier: standard, premium, luxury. Default premium.
Permit authority: dm = Dubai Municipality, mainland (default); dda = Dubai Development Authority (Media City, Internet City, d3, Dubai Studio City, Knowledge Park); trakhees = JAFZA and Nakheel areas (Palm Jumeirah, Jumeirah Islands, Discovery Gardens).

Keep every value inside its range. List in assumptions anything you guessed, converted or capped, and anything the client asked for that this engine cannot place yet (for example a named extra room). The request may be in English or Arabic; write summary and assumptions in the request's language.`;

const limited = limiter(8, 60_000);

function valid(b) {
  return b && TYPES.includes(b.type) && STYLES.includes(b.style) && TIERS.includes(b.tier) && AUTHS.includes(b.auth) &&
    Number.isFinite(b.w) && Number.isFinite(b.d) && Number.isInteger(b.cap) && typeof b.summary === 'string' && Array.isArray(b.assumptions);
}

export async function POST(request) {
  if (limited(clientIP(request))) return json({ error: 'Too many requests. Wait a minute and try again.' }, 429);

  let prompt;
  try { prompt = String((await request.json()).prompt || '').trim(); } catch { return json({ error: 'Send JSON with a "prompt" field.' }, 400); }
  if (!prompt) return json({ error: 'Describe the space you want to plan.' }, 400);
  if (prompt.length > MAX_PROMPT) return json({ error: `Keep the description under ${MAX_PROMPT} characters.` }, 400);

  try {
    const brief = await askJSON({ system: SYSTEM, content: prompt, schema: SCHEMA, effort: 'low', maxTokens: 2000 });
    if (!valid(brief)) return json({ error: 'The AI returned an incomplete brief. Try again.' }, 502);
    return json({ brief });
  } catch (err) {
    const f = failure(err);
    return json({ error: f.error }, f.status);
  }
}
