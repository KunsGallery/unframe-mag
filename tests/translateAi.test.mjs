import assert from 'node:assert/strict';
import test from 'node:test';
import { TRANSLATE_SCHEMA, TRANSLATE_SYSTEM_PROMPT, buildTranslateRequest, parseGlossary, runTranslateAi } from '../netlify/lib/translateAi.js';
import { createHandler } from '../netlify/functions/article-translate.mjs';

const segments = [{ id: 'title', text: '빛의 정원' }, { id: 'b0', text: '작가는 <t0>정원</t0>을 그린다<x0/>' }];

test('parseGlossary reads "한국어 = English" lines and skips the rest', () => {
  assert.deepEqual(parseGlossary('정보람 = Jeong Boram\n잘못된 줄\n 언프레임=UNFRAME \n= x'), [{ ko: '정보람', en: 'Jeong Boram' }, { ko: '언프레임', en: 'UNFRAME' }]);
});

test('the translate request keeps tags, uses the glossary, low effort and a strict schema', () => {
  const p = buildTranslateRequest({ segments, glossary: [{ ko: '정보람', en: 'Jeong Boram' }], article: { title: '빛의 정원', category: 'INTERVIEW' } }, { model: 'm' });
  const body = JSON.parse(p.messages[0].content);
  assert.equal(p.model, 'm');
  assert.equal(p.output_config.effort, 'low');
  assert.equal(p.output_config.format.schema, TRANSLATE_SCHEMA);
  assert.deepEqual(body.segments, segments);
  assert.deepEqual(body.glossary, [{ ko: '정보람', en: 'Jeong Boram' }]);
  assert.match(TRANSLATE_SYSTEM_PROMPT, /<t0>/);
  assert.match(TRANSLATE_SYSTEM_PROMPT, /glossary/);
  assert.equal(p.system, TRANSLATE_SYSTEM_PROMPT);
});

test('runTranslateAi returns only known ids and a mock without a key', async () => {
  const mock = await runTranslateAi(null, buildTranslateRequest({ segments }), { segments });
  assert.ok(mock.mock);
  assert.deepEqual(mock.result.map((s) => s.id), ['title', 'b0']);
  const client = { beta: { messages: { create: async () => ({ stop_reason: 'end_turn', model: 'claude-sonnet-5-5', usage: { input_tokens: 100, output_tokens: 50 }, content: [{ type: 'text', text: JSON.stringify({ translations: [{ id: 'title', text: 'Garden of Light' }, { id: 'zzz', text: 'x' }] }) }] }) } } };
  const out = await runTranslateAi(client, buildTranslateRequest({ segments }), { segments });
  assert.deepEqual(out.result, [{ id: 'title', text: 'Garden of Light' }]);
  assert.ok(out.costKrw >= 0);
});

const request = (body, headers = {}) => new Request('https://magazine.unframe.kr/api/article-translate', { method: 'POST', headers: { origin: 'https://magazine.unframe.kr', authorization: 'Bearer tok', ...headers }, body: JSON.stringify(body) });
const deps = ({ admin = 'ok', usage = { ok: true, count: 1 } } = {}) => {
  const log = [];
  return { log, deps: {
    env: {},
    checkAdmin: async () => admin,
    loadPublishedArticle: async () => ({ editionNo: '012', title: '빛의 정원', category: 'INTERVIEW' }),
    claimDailyUsage: async (token, options) => { log.push(options.counter); return usage; },
    createClient: () => null,
  } };
};

test('handler translates for admins with its own daily counter and validates the pieces', async () => {
  const { log, deps: d } = deps();
  const handler = createHandler(d);
  const ok = await handler(request({ editionNo: '012', segments, glossary: '정보람 = Jeong Boram' }));
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).translations.map((s) => s.id), ['title', 'b0']);
  assert.deepEqual(log, ['translationAiUsage']);
  assert.equal((await handler(request({ editionNo: '012', segments: [] }))).status, 400);
  assert.equal((await handler(request({ editionNo: '012', segments: [{ id: 'x', text: '가'.repeat(20001) }] }))).status, 400);
  assert.equal((await createHandler(deps({ admin: 'forbidden' }).deps)(request({ editionNo: '012', segments }))).status, 403);
  assert.equal((await createHandler(deps({ usage: { ok: false, count: 200 } }).deps)(request({ editionNo: '012', segments }))).status, 429);
});
