// Instagram carousel slides (1080×1350), drawn with the same type and brand rules as the share card.
import { clampLines, drawCover, drawLines, fitText, wrapText } from './shareCard.js';

export const CAROUSEL_SIZE = { width: 1080, height: 1350 };

const FONT = '"Pretendard", system-ui, sans-serif';
const BRAND = '#004aad';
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

export function carouselFileName(editionNo, index) {
  return `unframe-${editionNo || 'article'}-carousel-${String(index + 1).padStart(2, '0')}.png`;
}

const setFont = (ctx, size, weight = 700, style = '') => { ctx.font = `${style ? `${style} ` : ''}${weight} ${size}px ${FONT}`; };

// Fixed-size text wrapped to the width and cut to maxLines with an ellipsis.
function fixedLines(ctx, text, { size, weight = 700, maxLines, width = INNER }) {
  if (!text) return [];
  setFont(ctx, size, weight);
  const measure = (value) => ctx.measureText(value).width;
  return clampLines(measure, wrapText(measure, text, width), maxLines, width);
}

function photoBackground(ctx, image, stops) {
  const { width, height } = CAROUSEL_SIZE;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, width, height);
  drawCover(ctx, image, width, height);
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  stops.forEach(([at, alpha]) => shade.addColorStop(at, `rgba(0,0,0,${alpha})`));
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
}

function flat(ctx, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, CAROUSEL_SIZE.width, CAROUSEL_SIZE.height);
}

// Matches the article page: the category, then the article's own number ("No.018").
export function carouselMeta(category, editionNo) {
  const number = editionNo == null ? '' : String(editionNo).trim();
  return [String(category || '').trim(), number ? `No.${number}` : ''].filter(Boolean).join('  ·  ').toUpperCase();
}

function brandRow(ctx, { category, editionNo, color }) {
  ctx.fillStyle = color;
  setFont(ctx, 40, 900, 'italic');
  ctx.textAlign = 'left';
  ctx.fillText('U#', MARGIN, TOP);
  const meta = carouselMeta(category, editionNo);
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

function drawCoverSlide(ctx, { slide, title }) {
  const bottom = FOOTER_Y - 72;
  const titleLines = fixedLines(ctx, slide.body || title, { size: 36, weight: 600, maxLines: 2 });
  const titleTop = bottom - titleLines.length * 50;
  const fitted = fitText(ctx, slide.heading || title, { maxWidth: INNER, maxHeight: 520, maxSize: 96, minSize: 56, weight: 800, lineHeight: 1.22 });
  const headingTop = titleTop - 56 - fitted.lines.length * fitted.lineHeight;
  ctx.fillStyle = '#fff';
  setFont(ctx, fitted.size, 800);
  drawLines(ctx, fitted.lines, MARGIN, headingTop, fitted.lineHeight);
  rule(ctx, titleTop - 30, '#fff');
  setFont(ctx, 36, 600);
  ctx.globalAlpha = 0.92;
  drawLines(ctx, titleLines, MARGIN, titleTop, 50);
  ctx.globalAlpha = 1;
  setFont(ctx, 26, 700);
  ctx.textAlign = 'right';
  ctx.fillText('넘겨 보기  →', CAROUSEL_SIZE.width - MARGIN, FOOTER_Y - 48);
  ctx.textAlign = 'left';
}

function drawPhotoSlide(ctx, { slide }) {
  const bodyLines = fixedLines(ctx, slide.body, { size: 34, weight: 500, maxLines: 4 });
  const headingLines = fixedLines(ctx, slide.heading, { size: 52, weight: 800, maxLines: 2 });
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

function drawTextSlide(ctx, { slide }) {
  let y = TOP + 190;
  ctx.fillStyle = '#fff';
  const headingLines = fixedLines(ctx, slide.heading, { size: 56, weight: 800, maxLines: 3 });
  if (headingLines.length) {
    setFont(ctx, 56, 800);
    y = drawLines(ctx, headingLines, MARGIN, y, 74) + 36;
    rule(ctx, y, '#fff');
    y += 60;
  }
  const fitted = fitText(ctx, slide.body, { maxWidth: INNER, maxHeight: FOOTER_Y - 80 - y, maxSize: 44, minSize: 30, weight: 500, lineHeight: 1.62 });
  setFont(ctx, fitted.size, 500);
  drawLines(ctx, fitted.lines, MARGIN, y, fitted.lineHeight);
}

function drawQuoteSlide(ctx, { slide }) {
  ctx.fillStyle = BRAND;
  setFont(ctx, 160, 900);
  ctx.fillText('“', MARGIN - 8, TOP + 110);
  const top = TOP + 330;
  const sourceLines = fixedLines(ctx, slide.heading ? `— ${slide.heading}` : '', { size: 28, weight: 600, maxLines: 1 });
  const maxHeight = FOOTER_Y - 120 - top - (sourceLines.length ? 80 : 0);
  const fitted = fitText(ctx, slide.body, { maxWidth: INNER, maxHeight, maxSize: 64, minSize: 40, weight: 700, lineHeight: 1.45 });
  ctx.fillStyle = INK;
  setFont(ctx, fitted.size, 700);
  const end = drawLines(ctx, fitted.lines, MARGIN, top, fitted.lineHeight);
  if (sourceLines.length) {
    ctx.fillStyle = BRAND;
    setFont(ctx, 28, 600);
    drawLines(ctx, sourceLines, MARGIN, end + 44, 40);
  }
}

function drawOutroSlide(ctx, { slide, title }) {
  const center = CAROUSEL_SIZE.width / 2;
  const headingLines = fixedLines(ctx, slide.heading, { size: 64, weight: 800, maxLines: 3 });
  const bodyLines = fixedLines(ctx, slide.body, { size: 34, weight: 600, maxLines: 2 });
  const titleLines = fixedLines(ctx, title, { size: 28, weight: 500, maxLines: 2 });
  const blockHeight = headingLines.length * 84 + (bodyLines.length ? 48 + bodyLines.length * 50 : 0);
  let y = (CAROUSEL_SIZE.height - blockHeight) / 2 - 40;
  ctx.fillStyle = '#fff';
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
 * without one is drawn as a text slide, a cover without one on the brand colour.
 */
export function drawCarouselSlide(ctx, { slide, index = 0, total = 1, image = null, title = '', category = '', editionNo = null } = {}) {
  const layout = effectiveLayout(slide, image);
  const data = { slide: slide || {}, image, title };
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  let chrome = '#fff';
  if (layout === 'cover' && image) photoBackground(ctx, image, [[0, 0.45], [0.25, 0.05], [0.5, 0.25], [1, 0.9]]);
  else if (layout === 'photo') photoBackground(ctx, image, [[0, 0.4], [0.22, 0.02], [0.55, 0.18], [1, 0.88]]);
  else if (layout === 'quote') { flat(ctx, PAPER); chrome = INK; }
  else flat(ctx, BRAND);

  brandRow(ctx, { category, editionNo, color: chrome });
  if (layout === 'cover') drawCoverSlide(ctx, data);
  else if (layout === 'photo') drawPhotoSlide(ctx, data);
  else if (layout === 'quote') drawQuoteSlide(ctx, data);
  else if (layout === 'outro') drawOutroSlide(ctx, data);
  else drawTextSlide(ctx, data);
  footer(ctx, { index, total, color: chrome, site: layout === 'cover' || layout === 'outro' });
  ctx.restore();
}
