import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GENERATE_SCHEMA,
  SLIDE_SCHEMA,
  buildArticleBrief,
  buildGenerateRequest,
  buildRewriteRequest,
  estimateCostKrw,
  runCarouselAi,
} from '../netlify/lib/carouselAi.js';

const article = {
  editionNo: '012',
  title: '빛의 정원',
  subtitle: '작가 인터뷰',
  excerpt: '빛을 따라 걷는 전시.',
  category: 'EXHIBITION',
  tags: ['설치미술', '빛'],
  author: '김에디터',
  contentHTML: '<p>첫 문단입니다.</p><img src="https://res.cloudinary.com/x/image/upload/a.jpg" alt="설치 전경"><p>둘째 문단입니다.</p>',
};

const fakeClient = (response) => {
  const calls = [];
  return { calls, beta: { messages: { create: async (params) => { calls.push(params); return response; } } } };
};

test('buildArticleBrief carries text, tags and images without image URLs', () => {
  const brief = buildArticleBrief(article);
  assert.equal(brief.title, '빛의 정원');
  assert.deepEqual(brief.tags, ['설치미술', '빛']);
  assert.match(brief.text, /둘째 문단/);
  assert.equal(brief.images.length, 1);
  assert.equal(brief.images[0].alt, '설치 전경');
  assert.equal('src' in brief.images[0], false);
});

test('schemas are strict objects', () => {
  for (const schema of [GENERATE_SCHEMA, SLIDE_SCHEMA]) {
    assert.equal(schema.type, 'object');
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort());
  }
});

test('generate request uses json schema, fallbacks and the article only', () => {
  const p = buildGenerateRequest(buildArticleBrief(article), { model: 'claude-opus-5-5' });
  assert.equal(p.model, 'claude-opus-5-5');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.equal(p.output_config.format.schema, GENERATE_SCHEMA);
  assert.equal(p.output_config.effort, 'medium');
  assert.equal(p.fallbacks, 'default');
  assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
  assert.equal('temperature' in p, false);
  assert.equal(JSON.parse(p.messages[0].content).task, 'generate');
});

test('rewrite request carries current edited slides and shorter text', () => {
  const brief = buildArticleBrief({ ...article, contentHTML: `<p>${'가'.repeat(9000)}</p>` });
  const p = buildRewriteRequest(brief, { slides: [{ id: 'a', layout: 'text', heading: '내가 고친 문구', body: '', imageIndex: null }], index: 0, note: '더 짧게' }, { model: 'm' });
  const body = JSON.parse(p.messages[0].content);
  assert.equal(body.task, 'rewriteSlide');
  assert.equal(body.slides[0].heading, '내가 고친 문구');
  assert.equal(body.slideNumber, 1);
  assert.equal(body.note, '더 짧게');
  assert.ok(body.article.text.length <= 4000);
  assert.equal(p.output_config.format.schema, SLIDE_SCHEMA);
});

test('runCarouselAi without client returns a flagged mock built from the article', async () => {
  const out = await runCarouselAi(null, {}, { kind: 'generate', brief: buildArticleBrief(article), imageCount: 1 });
  assert.equal(out.mock, true);
  assert.ok(out.result.slides.length >= 6);
  assert.equal(out.result.slides[0].layout, 'cover');
  assert.equal(out.result.slides.at(-1).layout, 'outro');
  assert.equal(out.costKrw, 0);
  const rewrite = await runCarouselAi(null, {}, { kind: 'rewrite', brief: buildArticleBrief(article), imageCount: 1 });
  assert.equal(rewrite.mock, true);
  assert.ok(rewrite.result.slide.layout);
});

test('runCarouselAi normalizes model JSON and reports cost', async () => {
  const client = fakeClient({
    stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 1000 },
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({ slides: [{ layout: 'photo', heading: 'h', body: 'b', imageIndex: 99 }], caption: 'c', hashtags: ['a'] }) }],
  });
  const out = await runCarouselAi(client, { model: 'claude-opus-5-5' }, { kind: 'generate', brief: buildArticleBrief(article), imageCount: 1 });
  assert.equal(out.mock, false);
  assert.equal(out.result.slides[0].imageIndex, null);
  assert.equal(out.costKrw, Math.round(((1000 * 4 + 1000 * 20) / 1e6) * 1450));
  assert.equal(client.calls.length, 1);
});

test('refusal, truncation and bad JSON become named errors', async () => {
  const brief = buildArticleBrief(article);
  const run = (response) => runCarouselAi(fakeClient(response), {}, { kind: 'generate', brief, imageCount: 0 });
  await assert.rejects(run({ stop_reason: 'refusal', content: [], usage: {} }), /ai-refused/);
  await assert.rejects(run({ stop_reason: 'max_tokens', content: [], usage: {} }), /ai-truncated/);
  await assert.rejects(run({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'nope' }], usage: {} }), /ai-bad-output/);
});

test('estimateCostKrw uses known prices and opus for unknown models', () => {
  const usage = { input_tokens: 1e6, output_tokens: 0 };
  assert.equal(estimateCostKrw('claude-sonnet-5-5', usage), 2900);
  assert.equal(estimateCostKrw('mystery', usage), 5800);
});
