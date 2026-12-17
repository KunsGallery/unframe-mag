// Instagram carousel slides (1080×1350), drawn with the same type and brand rules as the share card.
import { normalizeBackground } from './carouselModel.js';
import { TITLE_SIZES, themeColors } from './carouselTheme.js';
import { clampLines, drawLines, fitText, wrapText } from './shareCard.js';

export const CAROUSEL_SIZE = { width: 1080, height: 1350 };

const FONT = '"Pretendard", system-ui, sans-serif';
const INK = '#111111';
const PAPER = '#f6f4ef';
const MARGIN = 88;
const TOP = 120;
const FOOTER_Y = 1200;
const INNER = CAROUSEL_SIZE.width - MARGIN * 2;

export function resolveSlideImage(slide, { cover = null, images = [] } = {}) {
  const index = slide?.imageIndex;
  if (index === -1) return cover || null;
  if (Number.isInteger(index) && index >= 0) return images[index] || null;
  return null;
}

export function effectiveLayout(slide, image) {
  const layout = ['cover', 'photo', 'text', 'quote', 'outro'].includes(slide?.layout) ? slide.layout : 'text';
  return layout === 'photo' && !image ? 'text' : layout;
}

export function carouselFileName(index) {
  return `unframe-carousel-${String(index + 1).padStart(2, '0')}.png`;
}

const setFont = (ctx, size, weight = 700, style = '') => { ctx.font = `${style ? `${style} ` : ''}${weight} ${size}px ${FONT}`; };

// Fields cut short while drawing the current slide ('heading', 'body', 'title').
let clippedFields = null;
const noteClipped = (field) => { if (field && clippedFields && !clippedFields.includes(field)) clippedFields.push(field); };

// Fixed-size text wrapped to the width and cut to maxLines with an ellipsis.
function fixedLines(ctx, text, { size, weight = 700, maxLines, width = INNER, field }) {
  if (!text) return [];
  setFont(ctx, size, weight);
  const measure = (value) => ctx.measureText(value).width;
  const lines = wrapText(measure, text, width);
  if (lines.length > maxLines) noteClipped(field);
  return clampLines(measure, lines, maxLines, width);
}

// fitText, noting when even the smallest size had to cut the text.
function fitted(ctx, text, options, field) {
  const result = fitText(ctx, text, options);
  const measure = (value) => ctx.measureText(value).width;
  if (text && wrapText(measure, text, options.maxWidth).length > result.lines.length) noteClipped(field);
  return result;
}

const BLUR_RADIUS = 7;

// Shared by the pointer controls, thumbnail, full-size preview and PNG export.
// Keep blur kernels inside the source even at the extremes of a drag.
export function backgroundFrame(image, settings) {
  const { width, height } = CAROUSEL_SIZE;
  const { zoom, x, y } = normalizeBackground(settings);
  const bleed = 3 * BLUR_RADIUS; // Switching effects should not shift a finished crop.
  const scale = Math.max(width / image.width, height / image.height) * zoom / 100;
  const w = image.width * scale;
  const h = image.height * scale;
  const travelX = w - width - 2 * bleed;
  const travelY = h - height - 2 * bleed;
  return { left: -bleed - travelX * (1 - x / 100), top: -bleed - travelY * (1 - y / 100), w, h, travelX, travelY };
}

export function moveBackground(image, settings, dx, dy) {
  const start = normalizeBackground(settings);
  const { travelX, travelY } = backgroundFrame(image, start);
  return normalizeBackground({ ...start, x: start.x + dx * 100 / travelX, y: start.y + dy * 100 / travelY });
}

function drawBackgroundImage(ctx, image, background) {
  const { left, top, w, h } = backgroundFrame(image, background);
  if (background.effect !== 'blur') {
    ctx.drawImage(image, left, top, w, h);
    return;
  }
  ctx.save();
  if ('filter' in ctx) {
    // Canvas filters use device pixels, even on a scaled thumbnail.
    ctx.filter = `blur(${BLUR_RADIUS * ctx.getTransform().a}px)`;
    ctx.drawImage(image, left, top, w, h);
  } else {
    // Browsers without canvas filters: soften the same crop by downsampling it.
    const small = document.createElement('canvas');
    small.width = CAROUSEL_SIZE.width / 10;
    small.height = CAROUSEL_SIZE.height / 10;
    const buffer = small.getContext('2d');
    buffer.imageSmoothingQuality = 'high';
    buffer.drawImage(image, left / 10, top / 10, w / 10, h / 10);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, CAROUSEL_SIZE.width, CAROUSEL_SIZE.height);
  }
  ctx.restore();
}

function photoBackground(ctx, image, layout, settings, overlay) {
  const { width, height } = CAROUSEL_SIZE;
  const background = normalizeBackground(settings);
  flat(ctx, INK);
  drawBackgroundImage(ctx, image, background);

  // Keep the original photo layouts' text-safe gradients and the ink/paper
  // palette of the other layouts. Effects apply to the photo, never the type.
  if (layout === 'cover' || layout === 'photo') {
    const stops = layout === 'cover'
      ? [[0, 0.45], [0.25, 0.05], [0.5, 0.25], [1, 0.9]]
      : [[0, 0.4], [0.22, 0.02], [0.55, 0.18], [1, 0.88]];
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    stops.forEach(([at, alpha]) => shade.addColorStop(at, `rgba(0,0,0,${alpha})`));
    flat(ctx, shade);
  } else {
    flat(ctx, layout === 'quote' ? 'rgba(246,244,239,.78)' : overlay);
  }
  if (background.effect === 'vignette') {
    const cx = width / 2, cy = height / 2;
    const vignette = ctx.createRadialGradient(cx, cy, 160, cx, cy, Math.hypot(cx, cy));
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, layout === 'quote' ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.52)');
    flat(ctx, vignette);
  } else if (background.effect === 'shade') {
    flat(ctx, layout === 'quote' ? 'rgba(0,0,0,.08)' : 'rgba(0,0,0,.14)');
  }
}

function flat(ctx, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, CAROUSEL_SIZE.width, CAROUSEL_SIZE.height);
}

function brandRow(ctx, { category, color }) {
  ctx.fillStyle = color;
  setFont(ctx, 40, 900, 'italic');
  ctx.textAlign = 'left';
  ctx.fillText('U#', MARGIN, TOP);
  const meta = String(category || '').trim().toUpperCase();
  if (meta) {
    setFont(ctx, 24, 700);
    ctx.globalAlpha = 0.85;
    ctx.textAlign = 'right';
    ctx.fillText(meta, CAROUSEL_SIZE.width - MARGIN, TOP + 10);
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}

function footer(ctx, { index, total, color, site }) {
  ctx.fillStyle = color;
  setFont(ctx, 26, 600);
  ctx.globalAlpha = 0.8;
  if (site) {
    ctx.textAlign = 'left';
    ctx.fillText('magazine.unframe.kr', MARGIN, FOOTER_Y);
  }
  ctx.textAlign = 'right';
  ctx.fillText(`${index + 1}/${total}`, CAROUSEL_SIZE.width - MARGIN, FOOTER_Y);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
}

function rule(ctx, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(MARGIN, y, 64, 4);
}

function drawCoverSlide(ctx, { slide, title, ink, titleSize, lang }) {
  const size = TITLE_SIZES[titleSize] || TITLE_SIZES.normal;
  const bottom = FOOTER_Y - 72;
  const titleLines = fixedLines(ctx, slide.body || title, { size: 36, weight: 600, maxLines: 2, field: slide.body ? 'body' : 'title' });
  const titleTop = bottom - titleLines.length * 50;
  const head = fitted(ctx, slide.heading || title, { maxWidth: INNER, maxHeight: titleSize === 'large' ? 620 : 520, maxSize: size.max, minSize: size.min, weight: 800, lineHeight: 1.22 }, slide.heading ? 'heading' : 'title');
  const headingTop = titleTop - 56 - head.lines.length * head.lineHeight;
  ctx.fillStyle = ink;
  setFont(ctx, head.size, 800);
  drawLines(ctx, head.lines, MARGIN, headingTop, head.lineHeight);
  rule(ctx, titleTop - 30, ink);
  ctx.fillStyle = ink;
  setFont(ctx, 36, 600);
  ctx.globalAlpha = 0.92;
  drawLines(ctx, titleLines, MARGIN, titleTop, 50);
  ctx.globalAlpha = 1;
  setFont(ctx, 26, 700);
  ctx.textAlign = 'right';
  ctx.fillText(lang === 'en' ? 'Swipe  →' : '넘겨 보기  →', CAROUSEL_SIZE.width - MARGIN, FOOTER_Y - 48);
  ctx.textAlign = 'left';
}

function drawPhotoSlide(ctx, { slide }) {
  const bodyLines = fixedLines(ctx, slide.body, { size: 34, weight: 500, maxLines: 4, field: 'body' });
  const headingLines = fixedLines(ctx, slide.heading, { size: 52, weight: 800, maxLines: 2, field: 'heading' });
  const bodyTop = FOOTER_Y - 64 - bodyLines.length * 52;
  const headingTop = bodyTop - (bodyLines.length ? 28 : 0) - headingLines.length * 66;
  ctx.fillStyle = '#fff';
  setFont(ctx, 52, 800);
  drawLines(ctx, headingLines, MARGIN, headingTop, 66);
  setFont(ctx, 34, 500);
  ctx.globalAlpha = 0.92;
  drawLines(ctx, bodyLines, MARGIN, bodyTop, 52);
  ctx.globalAlpha = 1;
}

function drawTextSlide(ctx, { slide, ink }) {
  let y = TOP + 190;
  ctx.fillStyle = ink;
  const headingLines = fixedLines(ctx, slide.heading, { size: 56, weight: 800, maxLines: 3, field: 'heading' });
  if (headingLines.length) {
    setFont(ctx, 56, 800);
    y = drawLines(ctx, headingLines, MARGIN, y, 74) + 36;
    rule(ctx, y, ink);
    ctx.fillStyle = ink;
    y += 60;
  }
  const body = fitted(ctx, slide.body, { maxWidth: INNER, maxHeight: FOOTER_Y - 80 - y, maxSize: 44, minSize: 30, weight: 500, lineHeight: 1.62 }, 'body');
  setFont(ctx, body.size, 500);
  drawLines(ctx, body.lines, MARGIN, y, body.lineHeight);
}

function drawQuoteSlide(ctx, { slide, accent }) {
  ctx.fillStyle = accent;
  setFont(ctx, 160, 900);
  ctx.fillText('“', MARGIN - 8, TOP + 110);
  const top = TOP + 330;
  const sourceLines = fixedLines(ctx, slide.heading ? `— ${slide.heading}` : '', { size: 28, weight: 600, maxLines: 1, field: 'heading' });
  const maxHeight = FOOTER_Y - 120 - top - (sourceLines.length ? 80 : 0);
  const quote = fitted(ctx, slide.body, { maxWidth: INNER, maxHeight, maxSize: 64, minSize: 40, weight: 700, lineHeight: 1.45 }, 'body');
  ctx.fillStyle = INK;
  setFont(ctx, quote.size, 700);
  const end = drawLines(ctx, quote.lines, MARGIN, top, quote.lineHeight);
  if (sourceLines.length) {
    ctx.fillStyle = accent;
    setFont(ctx, 28, 600);
    drawLines(ctx, sourceLines, MARGIN, end + 44, 40);
  }
}

function drawOutroSlide(ctx, { slide, title, ink }) {
  const center = CAROUSEL_SIZE.width / 2;
  const headingLines = fixedLines(ctx, slide.heading, { size: 64, weight: 800, maxLines: 3, field: 'heading' });
  const bodyLines = fixedLines(ctx, slide.body, { size: 34, weight: 600, maxLines: 2, field: 'body' });
  const titleLines = fixedLines(ctx, title, { size: 28, weight: 500, maxLines: 2, field: 'title' });
  const blockHeight = headingLines.length * 84 + (bodyLines.length ? 48 + bodyLines.length * 50 : 0);
  let y = (CAROUSEL_SIZE.height - blockHeight) / 2 - 40;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  setFont(ctx, 64, 800);
  headingLines.forEach((line) => { ctx.fillText(line, center, y); y += 84; });
  if (bodyLines.length) {
    y += 48;
    setFont(ctx, 34, 600);
    ctx.globalAlpha = 0.9;
    bodyLines.forEach((line) => { ctx.fillText(line, center, y); y += 50; });
    ctx.globalAlpha = 1;
  }
  setFont(ctx, 28, 500);
  ctx.globalAlpha = 0.75;
  let titleY = FOOTER_Y - 70 - titleLines.length * 40;
  titleLines.forEach((line) => { ctx.fillText(line, center, titleY); titleY += 40; });
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

/**
 * Draws one slide. `image` is a decoded, CORS-clean image or null; a photo slide
 * without one is drawn as a text slide, a cover without one on the carousel colour.
 * `color` is the carousel colour (#rrggbb): flat slides are painted with it, and
 * text and closing slides over a photo are tinted with it. Text on it turns white
 * or near-black to stay readable. Cover and photo slides over a photo keep white
 * text on the dark gradient; quote slides stay on paper.
 * `lang: 'en'` writes the slide's own fixed words in English.
 * Returns { clipped }: the fields ('heading', 'body', 'title') cut short to fit.
 */
export function drawCarouselSlide(ctx, { slide, index = 0, total = 1, image = null, title = '', category = '', color = null, titleSize = 'normal', lang = 'ko' } = {}) {
  const layout = effectiveLayout(slide, image);
  const { surface, ink, accent, overlay } = themeColors(color);
  const onPhoto = image && (layout === 'cover' || layout === 'photo');
  const data = { slide: slide || {}, image, title, ink: onPhoto ? '#fff' : ink, accent, titleSize, lang };
  clippedFields = [];
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const chrome = layout === 'quote' ? INK : data.ink;
  if (image) photoBackground(ctx, image, layout, slide?.background, overlay);
  else flat(ctx, layout === 'quote' ? PAPER : surface);

  brandRow(ctx, { category, color: chrome });
  if (layout === 'cover') drawCoverSlide(ctx, data);
  else if (layout === 'photo') drawPhotoSlide(ctx, data);
  else if (layout === 'quote') drawQuoteSlide(ctx, data);
  else if (layout === 'outro') drawOutroSlide(ctx, data);
  else drawTextSlide(ctx, data);
  footer(ctx, { index, total, color: chrome, site: layout === 'cover' || layout === 'outro' });
  ctx.restore();
  const clipped = clippedFields;
  clippedFields = null;
  return { clipped };
}
