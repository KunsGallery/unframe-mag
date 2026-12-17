import assert from 'node:assert/strict';
import test from 'node:test';
import { MAGAZINE_CTA_LINE } from '../src/lib/carouselModel.js';
import {
  EN_MAGAZINE_CTA_LINE,
  applyEnglishTranslation,
  applyGlosses,
  englishCarouselId,
  englishSlides,
  englishSourceItems,
  glossState,
  missingEnglish,
  normalizeEnglishCarousel,
  staleGlossItems,
  withEnglishCaption,
} from '../src/lib/carouselEnglish.js';
import {
  CAROUSEL_TRANSLATE_LIMITS,
  buildEnglishGlossRequest,
  buildEnglishTranslateRequest,
  runCarouselTranslate,
} from '../netlify/lib/carouselTranslate.js';
import { createHandler } from '../netlify/functions/instagram-carousel.mjs';
import { drawCarouselSlide } from '../src/lib/carouselCanvas.js';

const korean = {
  slides: [
    { id: 'a', layout: 'cover', heading: '김기주 작가', body: '정원을 그리는 사람', imageIndex: -1, background: { effect: 'shade', x: 50, y: 50, zoom: 115 } },
    { id: 'b', layout: 'text', heading: '', body: '꽃이 핀 정원을 그린다.', imageIndex: null, background: { effect: 'shade', x: 50, y: 50, zoom: 115 } },
    { id: 'c', layout: 'outro', heading: '인터뷰', body: MAGAZINE_CTA_LINE, imageIndex: null, background: { effect: 'blur', x: 10, y: 20, zoom: 130 } },
  ],
  caption: `[INTERVIEW] 김기주 작가\n\n정원을 그린다.\n\n${MAGAZINE_CTA_LINE}`,
  hashtags: ['언프레임', '김기주'],
};

test('english carousel lives next to the Korean one', () => {
  assert.equal(englishCarouselId('020'), '020-en');
});

test('source items skip empty text, the fixed magazine line and the caption CTA', () => {
  const items = englishSourceItems({ title: '정원의 시간', slides: korean.slides, caption: korean.caption });
  assert.deepEqual(items.map((item) => item.key), ['title', 's:a:heading', 's:a:body', 's:b:body', 's:c:heading', 'caption']);
  assert.equal(items.find((item) => item.key === 's:a:heading').role, 'cover.heading');
  assert.equal(items.find((item) => item.key === 'caption').ko, '[INTERVIEW] 김기주 작가\n\n정원을 그린다.');
});

test('applying a translation fills texts, fixes the CTA lines and keeps glosses keyed by English', () => {
  const english = applyEnglishTranslation(korean, {
    items: [
      { key: 'title', en: 'Time in the Garden', ko: '정원에서의 시간', tone: '담백함' },
      { key: 's:a:heading', en: 'Kim Giju', ko: '김기주', tone: '중립' },
      { key: 's:a:body', en: 'A painter of gardens', ko: '정원을 그리는 화가', tone: '담백함' },
      { key: 's:b:body', en: 'She paints gardens in bloom.', ko: '그녀는 꽃이 핀 정원을 그린다.', tone: '서술적' },
      { key: 's:c:heading', en: 'Interview', ko: '인터뷰', tone: '중립' },
      { key: 'caption', en: '[INTERVIEW] Kim Giju\n\nShe paints gardens.\n\nFull story at the link in bio', ko: '…', tone: '격식' },
      { key: 'unknown', en: 'x', ko: 'x', tone: 'x' },
    ],
    hashtags: ['#unframe', 'KimGiju', 'unframe'],
  });
  assert.equal(english.title, 'Time in the Garden');
  assert.deepEqual(english.texts.a, { heading: 'Kim Giju', body: 'A painter of gardens' });
  assert.deepEqual(english.texts.c, { heading: 'Interview', body: EN_MAGAZINE_CTA_LINE });
  assert.equal(english.caption, `[INTERVIEW] Kim Giju\n\nShe paints gardens.\n\n${EN_MAGAZINE_CTA_LINE}`);
  assert.deepEqual(english.hashtags, ['unframe', 'KimGiju']);
  assert.deepEqual(english.glosses['s:b:body'], { en: 'She paints gardens in bloom.', ko: '그녀는 꽃이 핀 정원을 그린다.', tone: '서술적' });
  assert.equal(english.glosses.unknown, undefined);
  // The magazine line is fixed text: nothing to explain.
  assert.equal(english.glosses['s:c:body'], undefined);
});

test('english slides keep the Korean layout, photo and crop, with English words', () => {
  const english = normalizeEnglishCarousel({ title: 'T', texts: { a: { heading: 'H', body: 'B' }, c: { heading: 'I', body: EN_MAGAZINE_CTA_LINE } } });
  const slides = englishSlides(korean.slides, english);
  assert.deepEqual(slides.map((slide) => [slide.id, slide.layout, slide.heading, slide.body]), [
    ['a', 'cover', 'H', 'B'], ['b', 'text', '', ''], ['c', 'outro', 'I', EN_MAGAZINE_CTA_LINE],
  ]);
  assert.deepEqual(slides[2].background, korean.slides[2].background);
  assert.equal(slides[0].imageIndex, -1);
  assert.deepEqual(missingEnglish(korean.slides, english), ['b']);
});

test('gloss state follows edits to the English', () => {
  const english = normalizeEnglishCarousel({ caption: 'New text', glosses: { caption: { en: 'Old text', ko: '옛 글', tone: '담백' } } });
  assert.equal(glossState(english, 'caption', 'Old text'), 'fresh');
  assert.equal(glossState(english, 'caption', 'New text'), 'stale');
  assert.equal(glossState(english, 'title', 'Anything'), 'none');
  assert.equal(glossState(english, 'title', ''), 'empty');
});

test('stale gloss items are only the changed or unexplained English pieces, with their Korean source', () => {
  const english = normalizeEnglishCarousel({
    title: 'Time',
    texts: { a: { heading: 'Kim Giju', body: 'Edited body' }, b: { heading: '', body: 'Same' }, c: { heading: 'Interview', body: EN_MAGAZINE_CTA_LINE } },
    caption: 'Caption',
    glosses: {
      title: { en: 'Time', ko: '시간', tone: '' },
      's:a:heading': { en: 'Kim Giju', ko: '김기주', tone: '' },
      's:a:body': { en: 'Old body', ko: '옛', tone: '' },
      's:b:body': { en: 'Same', ko: '같음', tone: '' },
    },
  });
  const items = staleGlossItems(korean, english, { title: '정원의 시간' });
  assert.deepEqual(items.map((item) => item.key), ['s:a:body', 's:c:heading', 'caption']);
  assert.deepEqual(items[0], { key: 's:a:body', en: 'Edited body', ko: '정원을 그리는 사람' });
});

test('applyGlosses stores new explanations against the English they explain', () => {
  const english = normalizeEnglishCarousel({ caption: 'Caption', glosses: {} });
  const next = applyGlosses(english, [{ key: 'caption', ko: '캡션', tone: '담백' }], { caption: 'Caption' });
  assert.deepEqual(next.glosses.caption, { en: 'Caption', ko: '캡션', tone: '담백' });
});

test('withEnglishCaption drops link lines and ends with the English magazine line', () => {
  assert.equal(withEnglishCaption('Hello\nLink in bio for more\n'), `Hello\n\n${EN_MAGAZINE_CTA_LINE}`);
  assert.equal(withEnglishCaption(''), EN_MAGAZINE_CTA_LINE);
});

test('translate request carries glossary, roles and asks for back-translation', () => {
  const params = buildEnglishTranslateRequest({ items: [{ key: 'title', role: 'title', ko: '제목' }], hashtags: ['언프레임'], glossary: [{ ko: '김기주', en: 'Kim Giju' }], article: { title: '제목', category: 'interview' } });
  const body = JSON.parse(params.messages[0].content);
  assert.equal(body.task, 'translate');
  assert.deepEqual(body.glossary, [{ ko: '김기주', en: 'Kim Giju' }]);
  assert.deepEqual(params.fallbacks, 'default');
  assert.match(params.system, /back-translation/i);
  const gloss = buildEnglishGlossRequest({ items: [{ key: 'caption', en: 'Hi', ko: '안녕' }] });
  assert.equal(JSON.parse(gloss.messages[0].content).task, 'gloss');
});

test('runCarouselTranslate mock returns every known item and drops unknown keys from the model', async () => {
  const items = [{ key: 'title', role: 'title', ko: '제목' }];
  const mock = await runCarouselTranslate(null, buildEnglishTranslateRequest({ items }), { kind: 'translate', items });
  assert.equal(mock.mock, true);
  assert.equal(mock.result.items[0].key, 'title');
  assert.ok(mock.result.items[0].en);
  const client = { beta: { messages: { create: async () => ({ stop_reason: 'end_turn', model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 1000 }, content: [{ type: 'text', text: JSON.stringify({ items: [{ key: 'title', en: 'Title', ko: '제목', tone: '중립' }, { key: 'zzz', en: 'x', ko: 'x', tone: 'x' }], hashtags: ['unframe'] }) }] }) } } };
  const real = await runCarouselTranslate(client, buildEnglishTranslateRequest({ items }), { kind: 'translate', items });
  assert.deepEqual(real.result.items, [{ key: 'title', en: 'Title', ko: '제목', tone: '중립' }]);
  assert.deepEqual(real.result.hashtags, ['unframe']);
  assert.ok(real.costKrw > 0);
});

const ORIGIN = 'https://magazine.unframe.kr';
const post = (body) => new Request(`${ORIGIN}/api/instagram-carousel`, {
  method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', authorization: 'Bearer tok' }, body: JSON.stringify(body),
});
const handlerDeps = () => ({
  env: {},
  checkAdmin: async () => 'ok',
  loadPublishedArticle: async () => ({ editionNo: '012', title: '제목', contentHTML: '<p>본문</p>' }),
  claimDailyUsage: async () => ({ ok: true, count: 1 }),
  createClient: () => null,
});

test('handler translates and glosses English pieces within limits', async () => {
  const handler = createHandler(handlerDeps());
  const translated = await handler(post({ action: 'translateEnglish', editionNo: '012', items: [{ key: 'title', role: 'title', ko: '제목' }], hashtags: ['언프레임'], glossary: '김기주 = Kim Giju' }));
  assert.equal(translated.status, 200);
  assert.equal((await translated.json()).result.items[0].key, 'title');
  const glossed = await handler(post({ action: 'glossEnglish', editionNo: '012', items: [{ key: 'caption', en: 'Hi', ko: '안녕' }] }));
  assert.equal(glossed.status, 200);
  assert.equal((await glossed.json()).result.items[0].key, 'caption');
  const tooMany = Array.from({ length: CAROUSEL_TRANSLATE_LIMITS.maxItems + 1 }, (_, i) => ({ key: `k${i}`, role: 'body', ko: '글' }));
  assert.equal((await handler(post({ action: 'translateEnglish', editionNo: '012', items: tooMany }))).status, 400);
  assert.equal((await handler(post({ action: 'glossEnglish', editionNo: '012', items: [] }))).status, 400);
});

function fakeCtx() {
  return {
    font: '', fillStyle: '', textAlign: '', textBaseline: '', globalAlpha: 1, filter: 'none', texts: [],
    save() {}, restore() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, drawImage() {},
    measureText(value) { const size = Number(/(\d+)px/.exec(this.font)?.[1] || 10); return { width: [...value].length * size * 0.55 }; },
    fillText(text) { this.texts.push(text); },
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
  };
}

test('drawing reports text that was cut and writes the English swipe hint', () => {
  const long = 'A very long English sentence that keeps going '.repeat(20);
  const ctx = fakeCtx();
  const report = drawCarouselSlide(ctx, { slide: { layout: 'cover', heading: 'Kim', body: long }, title: 'T', lang: 'en' });
  assert.deepEqual(report.clipped, ['body']);
  assert.ok(ctx.texts.includes('Swipe  →'));
  const fine = drawCarouselSlide(fakeCtx(), { slide: { layout: 'text', heading: 'Short', body: 'Short body.' } });
  assert.deepEqual(fine.clipped, []);
  const outro = drawCarouselSlide(fakeCtx(), { slide: { layout: 'text', heading: long, body: long.repeat(4) } });
  assert.deepEqual(outro.clipped, ['heading', 'body']);
});

test('long English is kept whole so the slide shows it as cut, not trimmed mid-word', () => {
  const long = 'word '.repeat(120).trim();
  const english = applyEnglishTranslation(korean, { items: [{ key: 's:b:body', en: long, ko: '뜻', tone: '' }] });
  assert.equal(english.texts.b.body, long);
});
