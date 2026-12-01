// Shared AI access for the API routes. Files under api/_lib are not routes.
// Three ways in, chosen by the server's environment:
//   ANTHROPIC_API_KEY  -> Claude directly, with structured JSON output and refusal fallbacks
//   OPENROUTER_API_KEY -> Claude through OpenRouter's Anthropic-compatible endpoint (default model)
//   OPENROUTER_API_KEY + AI_MODEL=<non-Claude OpenRouter model, e.g. particle-ai/particle-1:free>
//                      (several comma-separated models are tried in turn while one is busy)
//                      -> OpenRouter's chat endpoint, for free or other vision models
// Either way the caller gets parsed JSON and must still validate every field.
import Anthropic from '@anthropic-ai/sdk';

const key = (name) => (process.env[name] || '').trim();
const OR_CHAT = 'https://openrouter.ai/api/v1/chat/completions';

export function claudeRoute() {
  if (key('ANTHROPIC_API_KEY')) return 'anthropic';
  if (!key('OPENROUTER_API_KEY')) return null;
  const m = key('AI_MODEL'); // empty or a Claude model -> Anthropic-compatible endpoint
  return !m || /^~?anthropic\//.test(m) || /^claude/.test(m) ? 'openrouter' : 'openrouter-chat';
  return null;
}
// which model answers, for logs and the dev server banner
export function aiModel() {
  const r = claudeRoute();
  return r === 'anthropic' ? 'claude-opus-5-5' : r === 'openrouter' ? (key('AI_MODEL') || 'anthropic/claude-opus-5.5') : r ? key('AI_MODEL') : null;
}

function client(route) {
  if (route === 'anthropic') return { c: new Anthropic({ apiKey: key('ANTHROPIC_API_KEY') }), model: 'claude-opus-5-5' };
  return {
    c: new Anthropic({ apiKey: null, authToken: key('OPENROUTER_API_KEY'), baseURL: 'https://openrouter.ai/api' }),
    model: aiModel()
  };
}

// Pull the JSON object out of a reply that may wrap it in prose or a ``` fence.
export function parseJSON(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new SyntaxError('no JSON object in reply');
  return JSON.parse(text.slice(a, b + 1));
}

export class ClaudeReplyError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

// One request. content is the user message content (text and image blocks).
export async function askJSON({ system, content, schema, effort = 'medium', maxTokens = 16000 }) {
  const route = claudeRoute();
  if (!route) throw new ClaudeReplyError('AI is not set up yet: the server has no ANTHROPIC_API_KEY or OPENROUTER_API_KEY.', 503);
  if (route === 'openrouter-chat') return askChat({ system, content, schema, maxTokens });
  const { c, model } = client(route);
  const messages = [{ role: 'user', content }];
  // Streaming keeps long image reads under HTTP timeouts; finalMessage() collects the reply.
  const res = route === 'anthropic'
    ? await c.beta.messages.stream({
      model, max_tokens: maxTokens, system, messages,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort, format: { type: 'json_schema', schema } }
    }).finalMessage()
    : await c.messages.stream({
      model, max_tokens: maxTokens, messages,
      system: system + '\n\nReply with one JSON object only, no other text. It must match this JSON Schema:\n' + JSON.stringify(schema),
      output_config: { effort }
    }).finalMessage();

  if (res.stop_reason === 'refusal') throw new ClaudeReplyError('The AI declined this request.', 422);
  if (res.stop_reason === 'max_tokens') throw new ClaudeReplyError('The AI reply was cut off before it finished.', 502);
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return parseJSON(text); } catch { throw new ClaudeReplyError('The AI returned an unreadable reply. Try again.', 502); }
}

// OpenRouter chat endpoint (OpenAI-style) for non-Claude models. Asks for schema-shaped JSON;
// if the model rejects response_format, asks again with the schema in the prompt only.
async function askChat({ system, content, schema, maxTokens }) {
  const parts = (typeof content === 'string' ? [{ type: 'text', text: content }] : content).map((b) => (b.type === 'image'
    ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } }
    : { type: 'text', text: b.text }));
  const body = {
    model: key('AI_MODEL'), max_tokens: maxTokens,
    messages: [{ role: 'system', content: system + '\n\nReply with one JSON object only, no other text. It must match this JSON Schema:\n' + JSON.stringify(schema) }, { role: 'user', content: parts }],
    response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } }
  };
  const send = (b) => fetch(OR_CHAT, {
    method: 'POST', signal: AbortSignal.timeout(280_000),
    headers: { Authorization: 'Bearer ' + key('OPENROUTER_API_KEY'), 'Content-Type': 'application/json', 'X-Title': 'Spaceablers' },
    body: JSON.stringify(b)
  });
  // Free models share capacity and often answer 429 "busy" for a few seconds. Retry, rotating
  // through AI_MODEL when it lists several models separated by commas.
  const models = key('AI_MODEL').split(',').map((s) => s.trim()).filter(Boolean);
  let res, out;
  for (let i = 0; i < 8; i++) {
    const model = models[i % models.length];
    res = await send({ ...body, model });
    if (res.status === 400) { const { response_format, ...plain } = body; res = await send({ ...plain, model }); }
    out = await res.json().catch(() => null);
    if (res.status !== 429 && out?.error?.code !== 429) break;
    console.warn('OpenRouter busy:', model, '- attempt', i + 1);
    if (i < 7) await new Promise((r) => setTimeout(r, Math.min(2000 * (i + 1), 8000)));
  }
  if (!res.ok || !out || out.error) {
    const st = res.ok ? out?.error?.code || 502 : res.status;
    console.error('OpenRouter error', st, JSON.stringify(out?.error || out).slice(0, 500));
    if (st === 402) throw new ClaudeReplyError('The AI account is out of credit.', 503);
    if (st === 429) throw new ClaudeReplyError('The free AI model is busy or its daily limit is used up. Try again later.', 429);
    if (st === 401 || st === 403) throw new ClaudeReplyError('The server AI key was rejected.', 503);
    throw new ClaudeReplyError('The AI service returned an error.', 502);
  }
  const ch = out.choices?.[0];
  if (ch?.finish_reason === 'length') throw new ClaudeReplyError('The AI reply was cut off before it finished.', 502);
  const text = typeof ch?.message?.content === 'string' ? ch.message.content : (ch?.message?.content || []).map((p) => p.text || '').join('');
  try { return parseJSON(text); } catch { throw new ClaudeReplyError('The AI returned an unreadable reply. Try again.', 502); }
}

// Turn any failure into { status, error } for the client. Logs the detail server-side only.
export function failure(err) {
  if (err instanceof ClaudeReplyError) return { status: err.status, error: err.message };
  if (err && err.name === 'TimeoutError') return { status: 504, error: 'The AI took too long to answer. Try again.' };
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return { status: 503, error: 'The server AI key was rejected.' };
  if (err instanceof Anthropic.RateLimitError) return { status: 429, error: 'The AI is busy. Try again in a minute.' };
  if (err instanceof Anthropic.APIError) {
    console.error('Claude API error', err.status, err.message);
    if (err.status === 402) return { status: 503, error: 'The AI account is out of credit.' };
    return { status: 502, error: 'The AI service returned an error.' };
  }
  console.error(err);
  return { status: 500, error: 'Something went wrong on the server.' };
}

// Best-effort limit per warm instance; use Vercel Firewall rate limiting for real traffic.
export function limiter(max, windowMs) {
  const hits = new Map();
  return (ip) => {
    const now = Date.now(), recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    recent.push(now); hits.set(ip, recent);
    if (hits.size > 5000) hits.clear();
    return recent.length > max;
  };
}

export const clientIP = (request) => (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
export const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
