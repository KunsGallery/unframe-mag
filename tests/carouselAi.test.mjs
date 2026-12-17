import assert from 'node:assert/strict';
import test from 'node:test';
import { MAGAZINE_CTA_LINE } from '../src/lib/carouselModel.js';
import {
  CAPTION_SCHEMA,
  CAPTION_STYLE_REFERENCE,
  CAROUSEL_SYSTEM_PROMPT,
  DEFAULT_MODEL,
  GENERATE_SCHEMA,
  SLIDE_SCHEMA,
  buildArticleBrief,
  buildCaptionRequest,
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

test('default model is Sonnet 5.5', () => {
  assert.equal(DEFAULT_MODEL, 'claude-sonnet-5-5');
  assert.equal(buildGenerateRequest(buildArticleBrief(article)).model, 'claude-sonnet-5-5');
});

test('generate request states the slide range, CTA level and article length', () => {
  const body = JSON.parse(buildGenerateRequest(buildArticleBrief(article), { slideRange: 'short', cta: 'strong' }).messages[0].content);
  assert.deepEqual(body.slideCount, { min: 3, max: 4 });
  assert.equal(body.cta, 'strong');
  assert.equal(body.article.length, buildArticleBrief(article).length);
  const auto = JSON.parse(buildGenerateRequest(buildArticleBrief(article)).messages[0].content);
  assert.deepEqual(auto.slideCount, { min: 3, max: 4 });
  assert.equal(auto.cta, 'soft');
});

test('system prompt bans bait, repetition and carries tone examples and the CTA line', () => {
  for (const phrase of ['알고 계셨나요', '충격', '바꿔 쓰', '억지로', MAGAZINE_CTA_LINE, '톤 예시']) {
    assert.ok(CAROUSEL_SYSTEM_PROMPT.includes(phrase), phrase);
  }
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
  assert.ok(out.result.slides.length >= 3 && out.result.slides.length <= 4);
  assert.equal(out.result.slides[0].layout, 'cover');
  assert.equal(out.result.slides.at(-1).body, MAGAZINE_CTA_LINE);
  assert.ok(out.result.caption.endsWith(MAGAZINE_CTA_LINE));
  assert.equal(out.result.slides.at(-1).layout, 'outro');
  assert.equal(out.costKrw, 0);
  const rewrite = await runCarouselAi(null, {}, { kind: 'rewrite', brief: buildArticleBrief(article), imageCount: 1 });
  assert.equal(rewrite.mock, true);
  assert.ok(rewrite.result.slide.layout);
});

test('AI output longer than the range is trimmed but keeps its outro', async () => {
  const slides = [{ layout: 'cover', heading: 'h', body: 't', imageIndex: -1 }, ...Array.from({ length: 6 }, () => ({ layout: 'text', heading: '', body: 'b', imageIndex: null })), { layout: 'outro', heading: 'end', body: 'x', imageIndex: null }];
  const client = fakeClient({ stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify({ slides, caption: 'c', hashtags: [] }) }] });
  const out = await runCarouselAi(client, { model: 'm' }, { kind: 'generate', brief: buildArticleBrief(article), imageCount: 0, slideRange: 'short' });
  assert.equal(out.result.slides.length, 4);
  assert.equal(out.result.slides.at(-1).layout, 'outro');
  assert.equal(out.result.slides.at(-1).heading, 'end');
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

test('the caption follows the UNFRAME reference post, kept in the prompt as a style example', () => {
  assert.ok(CAROUSEL_SYSTEM_PROMPT.includes(CAPTION_STYLE_REFERENCE));
  assert.match(CAPTION_STYLE_REFERENCE, /^\[INTERVIEW\] 김기주 작가/);
  assert.match(CAROUSEL_SYSTEM_PROMPT, /\[카테고리\]/);
  assert.match(CAROUSEL_SYSTEM_PROMPT, /한다체/);
  assert.match(CAROUSEL_SYSTEM_PROMPT, /레퍼런스의 사실/);
});

test('the brief carries the exhibition title and artist for the caption', () => {
  const brief = buildArticleBrief({ ...article, exhibitionTitle: 'All I Want For Christmas Is Art', exhibitionArtist: '김기주' });
  assert.equal(brief.exhibitionTitle, 'All I Want For Christmas Is Art');
  assert.equal(brief.exhibitionArtist, '김기주');
  assert.equal(buildArticleBrief(article).exhibitionTitle, '');
});

test('caption request rewrites only the caption, with the current slides as context', () => {
  const brief = buildArticleBrief(article);
  const p = buildCaptionRequest(brief, { slides: [{ id: 'a', layout: 'cover', heading: '표지 문구', body: '', imageIndex: -1, background: {} }], cta: 'strong' }, { model: 'm' });
  const body = JSON.parse(p.messages[0].content);
  assert.equal(body.task, 'rewriteCaption');
  assert.equal(body.cta, 'strong');
  assert.deepEqual(body.slides, [{ layout: 'cover', heading: '표지 문구', body: '' }]);
  assert.equal(p.output_config.format.schema, CAPTION_SCHEMA);
  assert.deepEqual(CAPTION_SCHEMA.required, ['caption']);
  assert.equal(CAPTION_SCHEMA.additionalProperties, false);
  assert.equal(p.system, CAROUSEL_SYSTEM_PROMPT);
});

test('a rewritten caption still ends with the single magazine line', async () => {
  const client = fakeClient({ stop_reason: 'end_turn', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 300 }, content: [{ type: 'text', text: JSON.stringify({ caption: '[EXHIBITION] 빛의 정원\n\n전시를 둘러보았다.\n전문은 프로필 링크에서 볼 수 있다.' }) }] });
  const out = await runCarouselAi(client, buildCaptionRequest(buildArticleBrief(article), { slides: [] }), { kind: 'caption', brief: buildArticleBrief(article) });
  assert.equal(out.result.caption, `[EXHIBITION] 빛의 정원\n\n전시를 둘러보았다.\n\n${MAGAZINE_CTA_LINE}`);
  assert.deepEqual(Object.keys(out.result), ['caption']);
  const mock = await runCarouselAi(null, buildCaptionRequest(buildArticleBrief(article), { slides: [] }), { kind: 'caption', brief: buildArticleBrief(article) });
  assert.ok(mock.mock);
  assert.match(mock.result.caption, /^\[EXHIBITION\] 빛의 정원/);
  assert.ok(mock.result.caption.endsWith(MAGAZINE_CTA_LINE));
});
