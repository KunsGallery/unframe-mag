import assert from 'node:assert/strict';
import test from 'node:test';
import { CAROUSEL_SIZE, carouselFileName, carouselMeta, drawCarouselSlide, effectiveLayout, resolveSlideImage } from '../src/lib/carouselCanvas.js';

function recorder() {
  const texts = [];
  const images = [];
  const ctx = {
    texts, images,
    font: '', fillStyle: '', strokeStyle: '', textAlign: '', textBaseline: '', globalAlpha: 1, lineWidth: 1,
    save() {}, restore() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText(value) { const size = Number(/(\d+)px/.exec(this.font)?.[1] || 10); return { width: [...value].length * size * 0.9 }; },
    fillText(text) { texts.push(text); },
    drawImage(image) { images.push(image); },
    createLinearGradient() { return { addColorStop() {} }; },
  };
  return ctx;
}

const LAYOUTS = ['cover', 'photo', 'text', 'quote', 'outro'];

test('size is the Instagram 4:5 post', () => {
  assert.deepEqual(CAROUSEL_SIZE, { width: 1080, height: 1350 });
});

test('photo without image falls back to text; others keep their layout', () => {
  assert.equal(effectiveLayout({ layout: 'photo' }, null), 'text');
  assert.equal(effectiveLayout({ layout: 'photo' }, {}), 'photo');
  assert.equal(effectiveLayout({ layout: 'cover' }, null), 'cover');
  assert.equal(effectiveLayout({ layout: 'nope' }, null), 'text');
});

test('resolveSlideImage maps -1 to cover and indexes to body images', () => {
  const cover = {};
  const second = {};
  assert.equal(resolveSlideImage({ imageIndex: -1 }, { cover, images: [] }), cover);
  assert.equal(resolveSlideImage({ imageIndex: 1 }, { cover, images: [null, second] }), second);
  assert.equal(resolveSlideImage({ imageIndex: 0 }, { cover, images: [null] }), null);
  assert.equal(resolveSlideImage({ imageIndex: null }, { cover, images: [] }), null);
});

test('every layout draws its text and the page counter, with or without an image', () => {
  for (const layout of LAYOUTS) {
    for (const image of [null, { width: 1600, height: 1000 }]) {
      const ctx = recorder();
      drawCarouselSlide(ctx, { slide: { layout, heading: '제목입니다', body: '본문 문장입니다', imageIndex: null }, index: 1, total: 7, image, title: '기사 제목', category: 'REVIEW', editionNo: '018' });
      assert.ok(ctx.texts.includes('2/7'), `${layout} counter`);
      assert.ok(ctx.texts.some((t) => t.includes('본문') || t.includes('제목입니다')), `${layout} text`);
      if (image && (layout === 'cover' || layout === 'photo')) assert.equal(ctx.images[0], image, `${layout} image`);
    }
  }
});

test('site footer only on cover and outro', () => {
  for (const layout of LAYOUTS) {
    const ctx = recorder();
    drawCarouselSlide(ctx, { slide: { layout, heading: 'h', body: 'b', imageIndex: null }, index: 0, total: 6, image: null, title: 'T', category: 'REVIEW' });
    assert.equal(ctx.texts.includes('magazine.unframe.kr'), layout === 'cover' || layout === 'outro', layout);
  }
});

test('very long text is clamped instead of overflowing', () => {
  const ctx = recorder();
  drawCarouselSlide(ctx, { slide: { layout: 'text', heading: '긴 '.repeat(60), body: '아주 긴 문장 '.repeat(200), imageIndex: null }, index: 0, total: 1, image: null, title: 'T', category: '' });
  assert.ok(ctx.texts.some((t) => t.endsWith('…')));
});

test('carouselFileName pads', () => {
  assert.equal(carouselFileName('012', 0), 'unframe-012-carousel-01.png');
  assert.equal(carouselFileName('', 9), 'unframe-article-carousel-10.png');
});

test('carouselMeta shows the category and the article number from the article page', () => {
  assert.equal(carouselMeta('Review', '018'), 'REVIEW  ·  NO.018');
  assert.equal(carouselMeta('Interview', 7), 'INTERVIEW  ·  NO.7');
  assert.equal(carouselMeta('Review', null), 'REVIEW');
  assert.equal(carouselMeta('', '018'), 'NO.018');
  assert.equal(carouselMeta('', ''), '');
});

test('every slide draws the category and article number in the top row', () => {
  for (const layout of LAYOUTS) {
    const ctx = recorder();
    drawCarouselSlide(ctx, { slide: { layout, heading: 'h', body: 'b', imageIndex: null }, index: 0, total: 3, title: 'T', category: 'Review', editionNo: '018' });
    assert.ok(ctx.texts.some((entry) => entry === 'REVIEW  ·  NO.018'), layout);
  }
});
