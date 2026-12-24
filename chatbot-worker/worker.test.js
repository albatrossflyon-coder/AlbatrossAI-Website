// Run: npm test   (Node 22.5+ only, no packages. D1 is stood in for by node:sqlite.)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { calculate } from './index.js';

const SITE = 'https://albatrossai.online';
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
let env, sent;

beforeEach(() => {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  sent = [];
  env = {
    DB: { prepare: (sql) => ({ args: [], bind(...a) { this.args = a; return this; },
      async first() { return db.prepare(sql).get(...this.args) ?? null; },
      async run() { return db.prepare(sql).run(...this.args); },
      async all() { return { results: db.prepare(sql).all(...this.args) }; } }) },
    AI: { run: async (model, input) => { sent.push(input); return { response: 'Use 12 joists.' }; } },
    AI_MODEL: 'fake', ALLOWED_ORIGINS: `${SITE},https://www.albatrossai.online`,
    SOCIAL_QUERY_LIMIT: '2', FREE_QUERY_LIMIT: '0', DAILY_CHAT_LIMIT: '100',
    DASHBOARD_PASSWORD: 'test-pass', ADMIN_TOKEN: 'test-admin',
  };
});

const call = (path, { method = 'POST', body, origin = SITE, headers = {} } = {}) =>
  worker.fetch(new Request(`https://w.example${path}`, {
    method, headers: { ...(origin && { Origin: origin }), 'CF-Connecting-IP': '1.2.3.4', ...headers },
    ...(method === 'POST' && { body: JSON.stringify(body ?? {}) }) }), env);
const basic = (p) => ({ Authorization: `Basic ${btoa(`chris:${p}`)}` });

test('a claimed visitor gets a real AI answer, then runs out', async () => {
  const { token } = await (await call('/claim', { origin: 'https://w.example' })).json();
  const ask = async () => (await call('/chat', { body: { message: 'deck?', social_token: token, history: [{ role: 'model', text: 'hi' }] } })).json();
  assert.deepEqual(await ask(), { blocked: false, answer: 'Use 12 joists.', queries_remaining: 1 });
  assert.match(sent[0].messages[0].content, /Builder Buddy/);
  assert.equal(sent[0].messages[1].role, 'assistant');
  await ask();
  const last = await ask();
  assert.equal(last.cta.action, 'lead_capture');
  assert.equal(sent.length, 2);
});

test('no token or a made up token gets the follow gate and never reaches the AI', async () => {
  for (const social_token of ['', 'nope']) {
    assert.equal((await (await call('/chat', { body: { message: 'hi', social_token } })).json()).cta.action, 'social_gate');
  }
  assert.equal(sent.length, 0);
});

test('daily cap and AI failure both ask for a phone number', async () => {
  env.DAILY_CHAT_LIMIT = '1';
  const ask = async () => (await call('/chat', { body: { message: 'hi', social_token: 'test-admin' } })).json();
  assert.equal((await ask()).blocked, false);
  assert.equal((await ask()).cta.action, 'lead_capture');
  env.DAILY_CHAT_LIMIT = '100';
  env.AI.run = async () => { throw new Error('out of free units'); };
  assert.equal((await ask()).cta.action, 'lead_capture');
});

test('a lead is saved, needs the login to read, and cannot inject a script', async () => {
  assert.equal((await call('/lead', { body: { name: 'A' } })).status, 400);
  assert.equal((await call('/lead', { body: { name: '<script>x</script>', phone: '555' } })).status, 200);
  assert.equal((await call('/leads', { method: 'GET' })).status, 401);
  assert.equal((await call('/leads', { method: 'GET', headers: basic('wrong') })).status, 401);
  const page = await (await call('/leads', { method: 'GET', headers: basic('test-pass') })).text();
  assert.ok(page.includes('555') && !page.includes('<script>'));
  env.DASHBOARD_PASSWORD = '';
  assert.equal((await call('/leads', { method: 'GET', headers: basic('') })).status, 503);
});

test('other sites are refused, ours gets the browser headers', async () => {
  for (const origin of ['https://evil.example', '']) assert.equal((await call('/lead', { origin, body: { name: 'a', phone: '1' } })).status, 403);
  assert.equal((await call('/chat', { method: 'OPTIONS' })).headers.get('Access-Control-Allow-Origin'), SITE);
});

test('limits: claims per address, long message, bad body', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await call('/claim')).status, 200);
  assert.equal((await call('/claim')).status, 429);
  assert.equal((await call('/chat', { body: { message: 'x'.repeat(2001) } })).status, 400);
  assert.equal((await call('/chat', { body: null })).status, 400);
});

test('voice: token needed, daily limit, sends our voice, hides a failure', async () => {
  Object.assign(env, { RIME_TOKEN: 'r', VOICE_MODEL: 'm', VOICE_SPEAKER: 's', DAILY_VOICE_CHARS: '10' });
  const real = globalThis.fetch;
  const asked = [];
  let status = 200;
  globalThis.fetch = async (url, init) => { asked.push(JSON.parse(init.body)); return new Response('mp3', { status }); };
  try {
    const say = (social_token) => call('/voice', { body: { text: 'hello', social_token } });
    assert.equal((await say('nope')).status, 403);
    assert.equal(asked.length, 0);
    const ok = await say('test-admin');
    assert.equal(ok.headers.get('Content-Type'), 'audio/mpeg');
    assert.equal(ok.headers.get('Access-Control-Allow-Origin'), SITE);
    assert.equal(await ok.text(), 'mp3');
    assert.deepEqual(asked[0], { speaker: 's', modelId: 'm', lang: 'eng', text: 'hello' });
    status = 401;
    assert.equal((await say('test-admin')).status, 502);
    assert.equal((await say('test-admin')).status, 429);
    assert.equal(asked.length, 2);
  } finally { globalThis.fetch = real; }
});

test('material calculator matches the old server', () => {
  assert.match(calculate('roofing for 2,000 sq ft'), /"squares":20,"shingle_bundles":66/);
  assert.equal(calculate('a 10 by 12 patio'), null);
});

test('deck prices are worked out by code, and lumber sizes are not decks', () => {
  for (const q of ['How much for a 12x16 deck?', "cost of a 12' x 16' deck", '12 by 16 deck price', '12 ft x 16 ft deck with 2x6 boards', 'deck with 2x6 boards, 12x16', '192 square feet of deck']) {
    assert.match(calculate(q), /192 sqft.*\$4,800 to \$8,640.*\$8,640 to \$14,400/, q);
  }
  for (const q of ['are 2x6 deck boards ok?', 'deck with 6x6 posts', 'how much is a deck?']) assert.equal(calculate(q), null, q);
});
