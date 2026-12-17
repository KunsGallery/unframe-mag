import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAROUSEL_LIMITS,
  MAGAZINE_CTA_LINE,
  SLIDE_RANGES,
  applyMagazineCta,
  findBaitPhrases,
  recommendSlideRange,
  resolveSlideRange,
  articlePlainText,
  extractArticleImages,
  formatHashtags,
  insertSlide,
  moveSlide,
  normalizeBackground,
  normalizeCarousel,
  normalizeHashtags,
  normalizeSlide,
  removeSlide,
  replaceSlide,
} from '../src/lib/carouselModel.js';

test('normalizeSlide clamps unknown layout, long text and out-of-range image', () => {
  const s = normalizeSlide({ layout: 'poster', heading: '가'.repeat(80), body: 'x', imageIndex: 7 }, { imageCount: 3 });
  assert.equal(s.layout, 'text');
  assert.ok(s.heading.length <= CAROUSEL_LIMITS.heading);
  assert.equal(s.imageIndex, null);
  assert.ok(s.id);
});

test('normalizeSlide keeps cover image -1 and a given id', () => {
  const s = normalizeSlide({ id: 'keep', layout: 'cover', imageIndex: -1 }, { imageCount: 0 });
  assert.equal(s.imageIndex, -1);
  assert.equal(s.id, 'keep');
});

test('normalizeSlide rejects non-integer image indexes and non-string text', () => {
  const s = normalizeSlide({ layout: 'photo', heading: 5, body: null, imageIndex: 1.5 }, { imageCount: 3 });
  assert.equal(s.imageIndex, null);
  assert.equal(s.heading, '');
  assert.equal(s.body, '');
});

test('normalizeCarousel trims AI output to the requested maximum and cleans hashtags', () => {
  const raw = { slides: Array.from({ length: 11 }, () => ({ layout: 'text', heading: 'h', body: 'b' })), caption: 'c', hashtags: ['#아트', '아트', '전시 '] };
  const c = normalizeCarousel(raw, { imageCount: 0, maxSlides: 4 });
  assert.equal(c.slides.length, 4);
  assert.deepEqual(c.hashtags, ['아트', '전시']);
  assert.equal(c.caption, 'c');
});

test('normalizeCarousel always keeps at least one slide and caps edits at 10', () => {
  assert.equal(normalizeCarousel({ slides: [] }, { imageCount: 0 }).slides.length, 1);
  const many = { slides: Array.from({ length: 14 }, () => ({ layout: 'text' })) };
  assert.equal(normalizeCarousel(many, { imageCount: 0 }).slides.length, 10);
  assert.equal(normalizeCarousel(null, { imageCount: 0 }).slides.length, 1);
});

test('replaceSlide ignores a slide that was deleted meanwhile', () => {
  const slides = [{ id: 'a' }, { id: 'b' }];
  assert.equal(replaceSlide(slides, 'zz', { id: 'zz' }), slides);
  assert.equal(replaceSlide(slides, 'b', { id: 'b', body: 'new' })[1].body, 'new');
});

test('removeSlide keeps the last slide', () => {
  const one = [{ id: 'a' }];
  assert.equal(removeSlide(one, 'a'), one);
  assert.deepEqual(removeSlide([{ id: 'a' }, { id: 'b' }], 'a').map((s) => s.id), ['b']);
});

test('moveSlide reorders and insertSlide adds after the index', () => {
  assert.deepEqual(moveSlide([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 0, 2).map((s) => s.id), ['b', 'c', 'a']);
  const added = insertSlide([{ id: 'a' }, { id: 'b' }], 0);
  assert.equal(added.length, 3);
  assert.equal(added[1].layout, 'text');
  assert.equal(insertSlide(Array.from({ length: 10 }, (_, i) => ({ id: String(i) })), 9).length, 10);
});

test('extractArticleImages returns order, alt and nearby text', () => {
  const html = "<p>앞 문단</p><figure><img src='https://res.cloudinary.com/x/a.jpg' alt='작품'></figure><p>뒤 문단</p><img src=\"b.jpg\">";
  const images = extractArticleImages(html);
  assert.equal(images.length, 2);
  assert.equal(images[0].index, 0);
  assert.equal(images[0].src, 'https://res.cloudinary.com/x/a.jpg');
  assert.equal(images[0].alt, '작품');
  assert.match(images[0].context, /앞 문단/);
  assert.match(images[0].context, /뒤 문단/);
  assert.ok(images[0].context.length <= 160);
});

test('articlePlainText keeps paragraph breaks, decodes entities and caps length', () => {
  assert.equal(articlePlainText('<h2>제목</h2><p>하나 &amp; 둘</p><p>셋</p>'), '제목\n하나 & 둘\n셋');
  assert.equal(articlePlainText(`<p>${'가'.repeat(50)}</p>`, 10).length, 10);
  assert.equal(articlePlainText('<style>p{}</style><p>a<br>b</p>'), 'a\nb');
});

test('normalizeHashtags splits strings and formatHashtags prefixes', () => {
  assert.deepEqual(normalizeHashtags('#a, b  #A c'), ['a', 'b', 'c']);
  assert.equal(normalizeHashtags(Array.from({ length: 40 }, (_, i) => `t${i}`)).length, 30);
  assert.equal(formatHashtags(['a', 'b']), '#a #b');
});

test('slide ranges follow article length', () => {
  assert.deepEqual(SLIDE_RANGES.short, { min: 3, max: 4 });
  assert.deepEqual(SLIDE_RANGES.medium, { min: 5, max: 6 });
  assert.deepEqual(SLIDE_RANGES.long, { min: 7, max: 8 });
  assert.equal(recommendSlideRange(1200), 'short');
  assert.equal(recommendSlideRange(2000), 'short');
  assert.equal(recommendSlideRange(2001), 'medium');
  assert.equal(recommendSlideRange(4999), 'medium');
  assert.equal(recommendSlideRange(5000), 'long');
});

test('resolveSlideRange keeps a manual choice and maps auto by length', () => {
  assert.equal(resolveSlideRange('long', 500), 'long');
  assert.equal(resolveSlideRange('auto', 500), 'short');
  assert.equal(resolveSlideRange('bogus', 9000), 'long');
});

test('findBaitPhrases flags clickbait but not plain editorial lines', () => {
  assert.deepEqual(findBaitPhrases('이 작가의 비밀, 알고 계셨나요?!'), ['알고 계셨나요', '?!']);
  assert.ok(findBaitPhrases('충격적인 전시').includes('충격'));
  assert.deepEqual(findBaitPhrases('그림은 바닥에서 시작됐다'), []);
});

test('applyMagazineCta puts the magazine line only on the outro and the caption end', () => {
  const carousel = {
    slides: [
      { id: 'a', layout: 'cover', heading: 'h', body: '제목', imageIndex: -1 },
      { id: 'b', layout: 'text', heading: '', body: '내용', imageIndex: null },
      { id: 'c', layout: 'outro', heading: '마무리', body: '전문은 프로필 링크에서', imageIndex: null },
    ],
    caption: '첫 줄\n\n내용\n\n전문은 프로필 링크에서',
    hashtags: [],
  };
  const out = applyMagazineCta(carousel);
  assert.equal(out.slides[2].body, MAGAZINE_CTA_LINE);
  assert.equal(out.caption, `첫 줄\n\n내용\n\n${MAGAZINE_CTA_LINE}`);
  assert.equal(out.caption.split(MAGAZINE_CTA_LINE).length, 2);
  // An outro is added when the AI forgot one.
  const noOutro = applyMagazineCta({ ...carousel, slides: carousel.slides.slice(0, 2) });
  assert.equal(noOutro.slides.at(-1).layout, 'outro');
  assert.equal(noOutro.slides.at(-1).body, MAGAZINE_CTA_LINE);
});

test('saved backgrounds survive normalizing and reordering; legacy slides get safe defaults', () => {
  const background = { x: 0, y: 64.123, zoom: 150, effect: 'vignette' };
  const { slides } = normalizeCarousel({ slides: [
    { id: 'a', layout: 'quote', imageIndex: 0, background },
    { id: 'b', layout: 'text', imageIndex: null },
  ] }, { imageCount: 1 });
  assert.deepEqual(moveSlide(slides, 0, 1)[1].background, background);
  assert.deepEqual(slides[1].background, { x: 50, y: 50, zoom: 115, effect: 'shade' });
  assert.deepEqual(normalizeBackground({ x: -1, y: 102, zoom: 900, effect: '__proto__', url: 'reject' }),
    { x: 0, y: 100, zoom: 200, effect: 'shade' });
  assert.deepEqual(normalizeBackground({ x: Infinity, y: null, zoom: '130', effect: 'invalid' }), slides[1].background);
});

test('normalizeSlide keeps line breaks typed into a heading, tidied', () => {
  assert.equal(normalizeSlide({ heading: '아무것도 하지 않아도\n좋은 시간' }).heading, '아무것도 하지 않아도\n좋은 시간');
  assert.equal(normalizeSlide({ heading: '첫 줄\r\n둘째 줄' }).heading, '첫 줄\n둘째 줄');
  assert.equal(normalizeSlide({ heading: '첫 줄 \n\n\n\n 둘째 줄\n' }).heading, '첫 줄\n둘째 줄');
  assert.equal(normalizeSlide({ body: '문단 하나\n\n문단 둘' }).body, '문단 하나\n\n문단 둘');
});
