import assert from 'node:assert/strict';
import test from 'node:test';
import { themeColors } from '../src/lib/carouselTheme.js';
import { CAROUSEL_SIZE, backgroundFrame, carouselFileName, drawCarouselSlide, effectiveLayout, moveBackground, resolveSlideImage } from '../src/lib/carouselCanvas.js';

function recorder() {
  const texts = [];
  const images = [];
  const inks = [];
  const ctx = {
    texts, images, inks, rects: [], moves: [], fills: [], filter: 'none', radial: 0,
    getTransform() { return { a: 1 }; },
    font: '', fillStyle: '', strokeStyle: '', textAlign: '', textBaseline: '', globalAlpha: 1, lineWidth: 1,
    save() {}, restore() {}, fillRect(x, y, w, h) { this.fills.push(this.fillStyle); this.rects.push({ style: this.fillStyle, w, h }); }, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText(value) { const size = Number(/(\d+)px/.exec(this.font)?.[1] || 10); return { width: [...value].length * size * 0.9 }; },
    fillText(text) { texts.push(text); inks.push({ text, style: this.fillStyle }); },
    drawImage(image, ...args) { images.push(image); this.moves.push({ args, filter: this.filter }); },
    createRadialGradient() { this.radial++; return { addColorStop() {} }; },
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
      drawCarouselSlide(ctx, { slide: { layout, heading: '제목입니다', body: '본문 문장입니다', imageIndex: image ? 0 : null }, index: 1, total: 7, image, title: '기사 제목', category: 'REVIEW', categoryNumber: 3 });
      assert.ok(ctx.texts.includes('2/7'), `${layout} counter`);
      assert.ok(ctx.texts.some((t) => t.includes('본문') || t.includes('제목입니다')), `${layout} text`);
      if (image) assert.equal(ctx.images[0], image, `${layout} image`);
      else {
        assert.equal(ctx.images.length, 0);
        assert.equal(ctx.fills[0], layout === 'quote' ? '#f6f4ef' : '#004aad');
      }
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

test('carouselFileName includes only the slide sequence', () => {
  assert.equal(carouselFileName(0), 'unframe-carousel-01.png');
  assert.equal(carouselFileName(9), 'unframe-carousel-10.png');
});

test('carousel headers keep the category but never show a category or article number', () => {
  for (const layout of LAYOUTS) {
    const ctx = recorder();
    drawCarouselSlide(ctx, { slide: { layout, heading: 'h', body: 'b', imageIndex: null }, index: 0, total: 3, title: 'T', category: 'Review', categoryNumber: 3, editionNo: '018' });
    assert.ok(ctx.texts.includes('REVIEW'), layout);
    assert.ok(!ctx.texts.some((entry) => /NO\.|018/i.test(entry)), layout);
  }
});

test('all five layouts render the same selected crop and effect in the canvas', () => {
  const image = { width: 900, height: 1800 };
  for (const layout of LAYOUTS) {
    for (const effect of ['shade', 'blur', 'vignette']) {
      const ctx = recorder();
      const background = { effect, x: 42, y: 11, zoom: 149 };
      drawCarouselSlide(ctx, { slide: { layout, background, imageIndex: 0 }, image });
      const { left, top, w, h } = backgroundFrame(image, background);
      assert.deepEqual(ctx.moves[0].args, [left, top, w, h]);
      assert.equal(ctx.moves[0].filter, effect === 'blur' ? 'blur(7px)' : 'none');
      assert.equal(ctx.radial, effect === 'vignette' ? 1 : 0);
      assert.equal(ctx.fills.some((fill) => typeof fill === 'string' && /,\.(08|14)\)/.test(fill)), effect === 'shade');
    }
  }
});

test('drag is one-to-one in both axes and clamps even a 4:5 photo without exposing edges', () => {
  for (const image of [CAROUSEL_SIZE, { width: 2400, height: 900 }, { width: 400, height: 2100 }]) {
    for (const effect of ['shade', 'blur', 'vignette']) {
      const settings = { effect, zoom: 110 };
      const before = backgroundFrame(image, settings);
      const moved = moveBackground(image, settings, 22, -15);
      const after = backgroundFrame(image, moved);
      assert.deepEqual(after, backgroundFrame(image, { ...moved, effect: 'blur' }));
      assert.ok(Math.abs(after.left - before.left - 22) < 1e-6);
      assert.ok(Math.abs(after.top - before.top + 15) < 1e-6);
      for (const amount of [-1e5, 1e5]) {
        const bg = moveBackground(image, settings, amount, amount);
        assert.equal(bg.x, amount > 0 ? 100 : 0);
        assert.equal(bg.y, amount > 0 ? 100 : 0);
        const { left, top, w, h } = backgroundFrame(image, bg);
        const bleed = 21;
        assert.ok(left <= -bleed && top <= -bleed);
        assert.ok(left + w >= 1080 + bleed && top + h >= 1350 + bleed);
      }
    }
  }
});

const fullFills = (ctx) => ctx.rects.filter((f) => f.w === 1080 && f.h === 1350).map((f) => f.style);
const inkOf = (ctx, text) => ctx.inks.find((entry) => entry.text === text)?.style;

test('without a colour the slides keep the UNFRAME blue with white text', () => {
  const ctx = recorder();
  drawCarouselSlide(ctx, { slide: { layout: 'text', heading: '제목', body: '본문', imageIndex: null }, index: 0, total: 2 });
  assert.deepEqual(fullFills(ctx), ['#004aad']);
  assert.equal(inkOf(ctx, '제목'), '#ffffff');
});

test('a pastel carousel colour paints flat slides with dark text', () => {
  for (const layout of ['text', 'outro', 'cover']) {
    const ctx = recorder();
    drawCarouselSlide(ctx, { slide: { layout, heading: '제목', body: '본문', imageIndex: null }, index: 0, total: 2, color: '#f4cfd8' });
    assert.deepEqual(fullFills(ctx), ['#f4cfd8'], layout);
    assert.equal(inkOf(ctx, '제목'), '#111111', layout);
    assert.equal(inkOf(ctx, '1/2'), '#111111', layout);
  }
});

test('quote slides stay on paper and use a readable shade of the colour', () => {
  const ctx = recorder();
  drawCarouselSlide(ctx, { slide: { layout: 'quote', heading: '출처', body: '인용문', imageIndex: null }, index: 0, total: 1, color: '#f4cfd8' });
  assert.deepEqual(fullFills(ctx), ['#f6f4ef']);
  const accent = inkOf(ctx, '\u201c');
  assert.equal(accent, themeColors('#f4cfd8').accent);
  assert.equal(inkOf(ctx, '— 출처'), accent);
  assert.equal(inkOf(ctx, '인용문'), '#111111');
});

test('photo slides keep white text over the shaded photo, whatever the colour', () => {
  const ctx = recorder();
  drawCarouselSlide(ctx, { slide: { layout: 'photo', heading: '제목', body: '본문', imageIndex: 0 }, index: 0, total: 1, image: { width: 10, height: 10 }, color: '#f4cfd8' });
  assert.equal(inkOf(ctx, '제목'), '#fff');
  assert.ok(!fullFills(ctx).includes('#f4cfd8'));
});

test('text slides over a background photo are tinted with the colour and keep readable text', () => {
  const photo = { width: 1600, height: 2000 };
  const pastel = recorder();
  drawCarouselSlide(pastel, { slide: { layout: 'text', heading: '제목', body: '본문', imageIndex: 0 }, index: 0, total: 1, image: photo, color: '#f4cfd8' });
  assert.ok(pastel.fills.includes(themeColors('#f4cfd8').overlay));
  assert.equal(inkOf(pastel, '제목'), '#111111');
  const blue = recorder();
  drawCarouselSlide(blue, { slide: { layout: 'text', heading: '제목', body: '본문', imageIndex: 0 }, index: 0, total: 1, image: photo });
  assert.ok(blue.fills.includes('rgba(0,51,125,.68)'));
  assert.equal(inkOf(blue, '제목'), '#ffffff');
});

test('the cover title breaks where the editor pressed Enter', () => {
  const ctx = recorder();
  drawCarouselSlide(ctx, { slide: { layout: 'cover', heading: '하지 않아도\n좋은 시간', body: '부제', imageIndex: null }, index: 0, total: 3 });
  assert.ok(ctx.texts.includes('하지 않아도'));
  assert.ok(ctx.texts.includes('좋은 시간'));
});

test('the cover title size follows small, normal and large', () => {
  const fontFor = (titleSize) => {
    const ctx = recorder();
    const fonts = [];
    const original = ctx.fillText;
    ctx.fillText = function (text, ...rest) { if (text === '짧은 제목') fonts.push(this.font); return original.call(this, text, ...rest); };
    drawCarouselSlide(ctx, { slide: { layout: 'cover', heading: '짧은 제목', body: '부제', imageIndex: null }, index: 0, total: 3, titleSize });
    return Number(/(\d+)px/.exec(fonts[0])[1]);
  };
  const small = fontFor('small');
  const normal = fontFor('normal');
  const large = fontFor('large');
  assert.equal(fontFor(undefined), normal);
  assert.ok(small < normal && normal < large, `${small} ${normal} ${large}`);
  assert.equal(normal, 96);
});
