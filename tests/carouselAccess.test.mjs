import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAdmin, claimDailyUsage, kstDateKey, loadPublishedArticle } from '../netlify/lib/carouselAccess.js';
import { createHandler } from '../netlify/functions/instagram-carousel.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status });

test('kstDateKey uses Korea time', () => {
  assert.equal(kstDateKey(new Date('2026-12-16T16:30:00Z')), '2026-12-17');
  assert.equal(kstDateKey(new Date('2026-12-16T14:59:00Z')), '2026-12-16');
});

test('checkAdmin maps Firestore status codes and sends the bearer token', async () => {
  let auth;
  const fetch = (status) => async (url, init) => { auth = init.headers.Authorization; return new Response('', { status }); };
  assert.equal(await checkAdmin('tok', '012', { fetch: fetch(404) }), 'ok');
  assert.equal(auth, 'Bearer tok');
  assert.equal(await checkAdmin('tok', '012', { fetch: fetch(200) }), 'ok');
  assert.equal(await checkAdmin('tok', '012', { fetch: fetch(403) }), 'forbidden');
  assert.equal(await checkAdmin('tok', '012', { fetch: fetch(401) }), 'unauthorized');
  await assert.rejects(checkAdmin('tok', '012', { fetch: fetch(500) }));
  assert.equal(await checkAdmin('', '012', { fetch: fetch(200) }), 'unauthorized');
});

test('claimDailyUsage stops at the limit without writing', async () => {
  const calls = [];
  const fetch = async (url, init = {}) => { calls.push(init.method || 'GET'); return json(200, { fields: { count: { integerValue: '40' } } }); };
  assert.deepEqual(await claimDailyUsage('t', { limit: 40, fetch }), { ok: false, count: 40 });
  assert.deepEqual(calls, ['GET']);
});

test('claimDailyUsage creates the day document and counts up', async () => {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push([init.method || 'GET', url, init.body]);
    return init.method === 'PATCH' ? json(200, {}) : new Response('', { status: 404 });
  };
  assert.deepEqual(await claimDailyUsage('t', { limit: 40, fetch, now: new Date('2026-12-16T03:00:00Z') }), { ok: true, count: 1 });
  const [method, url, body] = calls[1];
  assert.equal(method, 'PATCH');
  assert.match(url, /carouselAiUsage\/2026-12-16\?/);
  assert.match(url, /updateMask\.fieldPaths=count/);
  assert.equal(JSON.parse(body).fields.count.integerValue, '1');
});

test('loadPublishedArticle decodes strings, ints and arrays', async () => {
  const fetch = async () => json(200, [{ document: { fields: {
    editionNo: { stringValue: '012' }, title: { stringValue: 'T' }, sortIndex: { integerValue: '12' },
    tags: { arrayValue: { values: [{ stringValue: 'a' }, { stringValue: 'b' }] } }, contentHTML: { stringValue: '<p>x</p>' },
  } } }]);
  const article = await loadPublishedArticle('012', { fetch });
  assert.deepEqual(article, { editionNo: '012', title: 'T', sortIndex: 12, tags: ['a', 'b'], contentHTML: '<p>x</p>' });
  assert.equal(await loadPublishedArticle('999', { fetch: async () => json(200, [{}]) }), null);
});

const ORIGIN = 'https://magazine.unframe.kr';
const request = (body, { token = 'tok', origin = ORIGIN } = {}) => new Request(`${ORIGIN}/api/instagram-carousel`, {
  method: 'POST',
  headers: { origin, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

function deps({ admin = 'ok', article = { editionNo: '012', title: 'T', contentHTML: '<p>본문 문단이 여기에 있습니다 충분히 길게.</p>' }, usage = { ok: true, count: 1 }, client = null } = {}) {
  const log = [];
  return {
    log,
    deps: {
      env: { CAROUSEL_AI_DAILY_LIMIT: '40' },
      checkAdmin: async () => { log.push('admin'); return admin; },
      loadPublishedArticle: async () => { log.push('article'); return article; },
      claimDailyUsage: async () => { log.push('usage'); return usage; },
      createClient: () => client,
    },
  };
}

test('handler rejects non-admins before touching usage or AI', async () => {
  const { log, deps: d } = deps({ admin: 'forbidden' });
  const response = await createHandler(d)(request({ action: 'generate', editionNo: '012' }));
  assert.equal(response.status, 403);
  assert.deepEqual(log, ['admin']);
});

test('handler checks origin, method, size and body shape', async () => {
  const { deps: d } = deps();
  const handler = createHandler(d);
  assert.equal((await handler(new Request(`${ORIGIN}/api/instagram-carousel`))).status, 405);
  assert.equal((await handler(request({ action: 'generate', editionNo: '012' }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await handler(request('x'.repeat(70000)))).status, 413);
  assert.equal((await handler(request({ action: 'dance', editionNo: '012' }))).status, 400);
  assert.equal((await handler(request({ action: 'generate', editionNo: '../x' }))).status, 400);
  assert.equal((await handler(request({ action: 'rewriteSlide', editionNo: '012', slides: [], index: 0 }))).status, 400);
  assert.equal((await handler(request({ action: 'generate', editionNo: '012' }, { token: '' }))).status, 401);
});

test('handler returns 404 for missing articles and 429 at the daily limit', async () => {
  assert.equal((await createHandler(deps({ article: null }).deps)(request({ action: 'generate', editionNo: '012' }))).status, 404);
  const limited = deps({ usage: { ok: false, count: 40 } });
  const response = await createHandler(limited.deps)(request({ action: 'generate', editionNo: '012' }));
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error, 'daily-limit');
});

test('handler generates a mock without a key and keeps the rewritten slide id', async () => {
  const handler = createHandler(deps().deps);
  const generated = await (await handler(request({ action: 'generate', editionNo: '012' }))).json();
  assert.equal(generated.mock, true);
  assert.ok(generated.result.slides.length >= 3);
  const slides = generated.result.slides;
  const rewritten = await (await handler(request({ action: 'rewriteSlide', editionNo: '012', slides, index: 2, note: '짧게' }))).json();
  assert.equal(rewritten.result.slide.id, slides[2].id);
});

test('handler maps AI failures to 502 without leaking details', async () => {
  const client = { beta: { messages: { create: async () => ({ stop_reason: 'refusal', content: [], usage: {} }) } } };
  const response = await createHandler(deps({ client }).deps)(request({ action: 'generate', editionNo: '012' }));
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'ai-refused' });
});

test('handler turns an AI timeout into 504 ai-timeout', async () => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = { beta: { messages: { create: async () => { throw new Anthropic.APIConnectionTimeoutError(); } } } };
  const response = await createHandler(deps({ client }).deps)(request({ action: 'generate', editionNo: '012' }));
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { error: 'ai-timeout' });
});

test('AI client waits less than the 60 s Netlify function limit', async () => {
  const { AI_TIMEOUT_MS } = await import('../netlify/functions/instagram-carousel.mjs');
  assert.ok(AI_TIMEOUT_MS <= 55_000);
});

test('handler validates and passes slide range and CTA options', async () => {
  const handler = createHandler(deps().deps);
  assert.equal((await handler(request({ action: 'generate', editionNo: '012', slideRange: 'huge' }))).status, 400);
  assert.equal((await handler(request({ action: 'generate', editionNo: '012', cta: 'loud' }))).status, 400);
  const data = await (await handler(request({ action: 'generate', editionNo: '012', slideRange: 'long', cta: 'strong' }))).json();
  assert.ok(data.result.slides.length >= 3 && data.result.slides.length <= 8);
  assert.deepEqual(data.options, { slideRange: 'long', cta: 'strong' });
  const auto = await (await handler(request({ action: 'generate', editionNo: '012' }))).json();
  assert.deepEqual(auto.options, { slideRange: 'short', cta: 'soft' });
});

test('handler rewrites only the caption and validates the slides it is given', async () => {
  const handler = createHandler(deps().deps);
  const ok = await handler(request({ action: 'rewriteCaption', editionNo: '012', slides: [{ layout: 'cover', heading: 'h', body: 'b', imageIndex: null }], cta: 'soft' }));
  assert.equal(ok.status, 200);
  const data = await ok.json();
  assert.deepEqual(Object.keys(data.result), ['caption']);
  assert.ok(data.mock);
  assert.equal((await handler(request({ action: 'rewriteCaption', editionNo: '012', slides: 'x' }))).status, 400);
  assert.equal((await handler(request({ action: 'rewriteCaption', editionNo: '012' }))).status, 200);
});
