// Spaceablers — AI brief: turns a plain-language request into the planner's brief.
// Claude only reads the request; the existing planner engine (js/planner.js) draws
// the layout, so walls, room sizes and fire checks stay deterministic.
import Anthropic from '@anthropic-ai/sdk';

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

// Best-effort limit per warm instance; use Vercel Firewall rate limiting for real traffic.
const hits = new Map();
function limited(ip) {
  const now = Date.now(), recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now); hits.set(ip, recent);
  return recent.length > 8;
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function valid(b) {
  return b && TYPES.includes(b.type) && STYLES.includes(b.style) && TIERS.includes(b.tier) && AUTHS.includes(b.auth) &&
    Number.isFinite(b.w) && Number.isFinite(b.d) && Number.isInteger(b.cap) && typeof b.summary === 'string' && Array.isArray(b.assumptions);
}

export async function POST(request) {
  const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  if (limited(ip)) return json({ error: 'Too many requests. Wait a minute and try again.' }, 429);

  let prompt;
  try { prompt = String((await request.json()).prompt || '').trim(); } catch { return json({ error: 'Send JSON with a "prompt" field.' }, 400); }
  if (!prompt) return json({ error: 'Describe the space you want to plan.' }, 400);
  if (prompt.length > MAX_PROMPT) return json({ error: `Keep the description under ${MAX_PROMPT} characters.` }, 400);
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'AI planning is not set up yet: the server has no ANTHROPIC_API_KEY.' }, 503);

  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 2000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: prompt }]
    });
    if (res.stop_reason === 'refusal') return json({ error: 'The AI could not plan this request. Try describing the space differently.' }, 422);
    if (res.stop_reason === 'max_tokens') return json({ error: 'The AI reply was cut off. Try a shorter description.' }, 502);
    const text = res.content.find((b) => b.type === 'text');
    const brief = text ? JSON.parse(text.text) : null;
    if (!valid(brief)) return json({ error: 'The AI returned an incomplete brief. Try again.' }, 502);
    return json({ brief });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return json({ error: 'The server API key was rejected.' }, 503);
    if (err instanceof Anthropic.RateLimitError) return json({ error: 'The AI is busy. Try again in a moment.' }, 429);
    if (err instanceof Anthropic.APIError) { console.error('Claude API error', err.status, err.message); return json({ error: 'The AI service returned an error.' }, 502); }
    if (err instanceof SyntaxError) return json({ error: 'The AI returned an unreadable brief. Try again.' }, 502);
    console.error(err);
    return json({ error: 'Something went wrong while planning.' }, 500);
  }
}
