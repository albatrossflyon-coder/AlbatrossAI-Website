// Builder Buddy on Cloudflare Workers. Same requests and answers as chatbot/server.py.
// AI is Cloudflare Workers AI (binding "AI"), storage is D1 (binding "DB").
import { SYSTEM_PROMPT } from './prompt.js';
import { ACCESS_PAGE } from './page.js';

const MAX_TEXT = 2000;
const CLAIMS_PER_IP = 3;
const LEADS_PER_IP = 5;
const VOICE_CLIPS_PER_IP = 40;

const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function same(a, b) {
  const h = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const [x, y] = (await Promise.all([h(a), h(b)])).map((d) => new Uint8Array(d));
  return x.every((v, i) => v === y[i]);
}

// Adds to today's counter and says whether it is still within the limit.
async function underLimit(db, key, limit, add = 1) {
  const day = new Date().toISOString().slice(0, 10);
  const row = await db
    .prepare('INSERT INTO counters (key, day, count) VALUES (?, ?, ?) ON CONFLICT (key, day) DO UPDATE SET count = count + excluded.count RETURNING count')
    .bind(key, day, add).first();
  if (row.count === add) await db.prepare('DELETE FROM counters WHERE day < ?').bind(day).run();
  return row.count <= limit;
}

// The AI gets this multiplication wrong, so the dollars are worked out here. Prices match COSTS in prompt.js.
// Sides under 6 ft are lumber sizes (2x6, 4x8), not a deck.
function deckCost(m) {
  const sides = [...m.matchAll(/(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet|foot)?\s*(?:x|by)\s*(\d+(?:\.\d+)?)/g)]
    .map((s) => [Number(s[1]), Number(s[2])]).find(([a, b]) => Math.min(a, b) >= 6 && a * b >= 64);
  const sqft = m.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|square f(?:ee|oo)t)/);
  const area = sides ? sides[0] * sides[1] : sqft ? parseFloat(sqft[1].replace(/,/g, '')) : 0;
  if (!area) return null;
  const usd = (rate) => `$${Math.round(area * rate).toLocaleString('en-US')}`;
  return `[Deck calculator result for ${area} sqft, labor and materials: ground-level ${usd(25)} to ${usd(45)}; elevated ${usd(45)} to ${usd(75)}. If you give a price, use these exact dollars.]`;
}

export function calculate(message) {
  const m = message.toLowerCase();
  if (/\b(?:deck|platform)s?\b/.test(m)) return deckCost(m);
  const kind = ['roofing', 'flooring', 'drywall', 'concrete', 'framing'].find((k) => m.includes(k));
  const num = m.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:sq\.?\s*ft|sqft|square f(?:ee|oo)t)/);
  if (!kind || !num) return null;
  const area = parseFloat(num[1].replace(/,/g, ''));
  const waste = 1.1;
  const up = Math.ceil;
  let result;
  if (kind === 'roofing') {
    const squares = area / 100;
    result = { squares: +squares.toFixed(1), shingle_bundles: up(squares * 3 * waste), felt_paper_rolls: up(squares / 4), nails_lbs: up(squares * 2.5) };
  } else if (kind === 'flooring') {
    const need = up(area * waste);
    result = { sqft_needed: need, boxes_at_20sqft: up(need / 20), boxes_at_25sqft: up(need / 25) };
  } else if (kind === 'drywall') {
    const sheets = up((area / 32) * waste);
    result = { sheets_4x8: sheets, joint_compound_5gal: up(sheets / 15), tape_rolls_500ft: up(sheets / 20) };
  } else if (kind === 'concrete') {
    const yards = ((area * (4 / 12)) / 27) * 1.05;
    result = { cubic_yards: +yards.toFixed(2), bags_80lb_if_mixing: up(yards * 45) };
  } else {
    const perimeter = Math.sqrt(area) * 4;
    result = { studs_2x4: up((perimeter / 1.333) * waste), plate_linear_feet: up(perimeter * 3 * waste) };
  }
  return `[Material calculator result for ${area} sqft of ${kind}: ${JSON.stringify(result)}]`;
}

const askForLead = (message) => ({ blocked: true, message, cta: { text: 'Get a Free Estimate', action: 'lead_capture' } });

async function chat(body, env, ip) {
  const message = text(body.message, MAX_TEXT + 1);
  if (!message) return [{ error: 'empty_message' }, 400];
  if (message.length > MAX_TEXT) return [{ error: 'message_too_long' }, 400];

  const socialLimit = Number(env.SOCIAL_QUERY_LIMIT);
  const token = text(body.social_token);
  let remaining = null;
  if (token && env.ADMIN_TOKEN && (await same(token, env.ADMIN_TOKEN))) {
    remaining = 9999;
  } else if (token) {
    const row = await env.DB
      .prepare('UPDATE social_auth SET count = count + 1 WHERE token = ? AND count < ? RETURNING count')
      .bind(token, socialLimit).first();
    if (row) remaining = socialLimit - row.count;
    else if (await env.DB.prepare('SELECT 1 FROM social_auth WHERE token = ?').bind(token).first()) {
      return [askForLead(`You've used all ${socialLimit} free questions. Ready to take your project further? Reach out directly.`)];
    }
  }
  if (remaining === null) {
    const free = Number(env.FREE_QUERY_LIMIT);
    if (!free || !(await underLimit(env.DB, `free:${ip}`, free))) {
      return [{
        blocked: true,
        message: `Follow our channels for ${socialLimit} free questions. Or reach out directly.`,
        cta: { text: `Get ${socialLimit} Free Questions`, action: 'social_gate' },
      }];
    }
    remaining = 1;
  }

  const busy = askForLead('Builder Buddy is busy right now. Leave your name and number and Chris will get back to you.');
  if (!(await underLimit(env.DB, 'chat:all', Number(env.DAILY_CHAT_LIMIT)))) return [busy];

  const messages = [{ role: 'system', content: SYSTEM_PROMPT }];
  for (const h of Array.isArray(body.history) ? body.history.slice(-8) : []) {
    const content = text(h?.text, MAX_TEXT);
    if (content) messages.push({ role: h.role === 'user' ? 'user' : 'assistant', content });
  }
  const calc = calculate(message);
  messages.push({ role: 'user', content: calc ? `${message}\n\n${calc}` : message });

  let answer;
  try {
    const r = await env.AI.run(env.AI_MODEL, { messages, max_completion_tokens: 1024, chat_template_kwargs: { enable_thinking: false } });
    answer = r?.response ?? r?.choices?.[0]?.message?.content;
  } catch (e) {
    console.error('AI call failed:', e?.message);
  }
  if (typeof answer !== 'string' || !answer.trim()) return [busy];
  return [{ blocked: false, answer: answer.trim(), queries_remaining: remaining }];
}

async function lead(body, env, ip) {
  const name = text(body.name);
  const phone = text(body.phone, 50);
  if (!name || !phone) return [{ error: 'name_and_phone_required' }, 400];
  if (!(await underLimit(env.DB, `lead:${ip}`, LEADS_PER_IP))) return [{ error: 'too_many_requests' }, 429];
  await env.DB
    .prepare('INSERT INTO leads (timestamp, client_id, name, phone, project) VALUES (?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), text(body.client_id) || 'default', name, phone, text(body.project, MAX_TEXT)).run();
  return [{ success: true, message: "Thanks! We'll be in touch shortly." }];
}

async function claim(_body, env, ip) {
  if (!(await underLimit(env.DB, `claim:${ip}`, CLAIMS_PER_IP))) return [{ error: 'too_many_requests' }, 429];
  const token = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO social_auth (token, count, issued) VALUES (?, 0, ?)').bind(token, Date.now() / 1000).run();
  return [{ token }];
}

// Reads text aloud with Rime. Only for visitors who hold a chat token, so nobody else can use up the free speech.
async function voice(body, env, ip) {
  const say = text(body.text, 500);
  const token = text(body.social_token);
  if (!say) return [{ error: 'empty_message' }, 400];
  if (!env.RIME_TOKEN) return [{ error: 'voice_off' }, 503];
  const known = token && ((env.ADMIN_TOKEN && (await same(token, env.ADMIN_TOKEN)))
    || (await env.DB.prepare('SELECT 1 FROM social_auth WHERE token = ?').bind(token).first()));
  if (!known) return [{ error: 'no_token' }, 403];
  if (!(await underLimit(env.DB, `voice:${ip}`, VOICE_CLIPS_PER_IP))
    || !(await underLimit(env.DB, 'voice-chars', Number(env.DAILY_VOICE_CHARS), say.length))) return [{ error: 'too_many_requests' }, 429];
  const r = await fetch('https://users.rime.ai/v1/rime-tts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RIME_TOKEN}`, Accept: 'audio/mp3', 'Content-Type': 'application/json' },
    body: JSON.stringify({ speaker: env.VOICE_SPEAKER, modelId: env.VOICE_MODEL, lang: 'eng', text: say }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) {
    console.error('voice failed:', r.status);
    return [{ error: 'voice_failed' }, 502];
  }
  return [r.body];
}

async function leads(request, env) {
  if (!env.DASHBOARD_PASSWORD) return new Response('No dashboard password is set.', { status: 503 });
  let given = '';
  try {
    const [, pass = ''] = atob((request.headers.get('Authorization') || '').replace(/^Basic /, '')).split(/:(.*)/s);
    given = pass;
  } catch { /* not a valid header, stays refused */ }
  if (!(await same(given, env.DASHBOARD_PASSWORD))) {
    return new Response('Login needed.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Leads"' } });
  }
  const { results } = await env.DB.prepare('SELECT timestamp, client_id, name, phone, project FROM leads ORDER BY id DESC LIMIT 500').all();
  const cols = ['timestamp', 'client_id', 'name', 'phone', 'project'];
  const rows = results.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c] || '-')}</td>`).join('')}</tr>`).join('');
  return new Response(
    `<!DOCTYPE html><meta charset="utf-8"><title>Leads</title><style>body{font-family:sans-serif;padding:2rem}td,th{border:1px solid #ddd;padding:8px;text-align:left}table{border-collapse:collapse}</style><h1>Leads: ${results.length}</h1><table><tr><th>Time (UTC)<th>Client<th>Name<th>Phone<th>Project</tr>${rows}</table>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

const POSTS = { '/chat': chat, '/lead': lead, '/claim': claim, '/voice': voice };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const origin = request.headers.get('Origin');
    const allowed = origin === url.origin || (env.ALLOWED_ORIGINS || '').split(',').includes(origin);
    const cors = allowed
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
      : {};

    if (request.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (request.method === 'GET') {
      if (pathname === '/access') return new Response(ACCESS_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      if (pathname === '/leads') return leads(request, env);
      if (pathname === '/health') return Response.json({ status: 'ok', model: env.AI_MODEL });
    }
    const handler = request.method === 'POST' && POSTS[pathname];
    if (!handler) return new Response('Not found', { status: 404 });
    if (!allowed) return Response.json({ error: 'origin_not_allowed' }, { status: 403 });

    try {
      const raw = await request.text();
      if (raw.length > 40000) return Response.json({ error: 'too_big' }, { status: 413, headers: cors });
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { return Response.json({ error: 'bad_json' }, { status: 400, headers: cors }); }
      const [data, status = 200] = await handler(body ?? {}, env, request.headers.get('CF-Connecting-IP') || 'unknown');
      if (data instanceof ReadableStream) return new Response(data, { headers: { ...cors, 'Content-Type': 'audio/mpeg' } });
      return Response.json(data, { status, headers: cors });
    } catch (e) {
      console.error(pathname, e?.message);
      return Response.json({ error: 'server_error' }, { status: 500, headers: cors });
    }
  },
};
