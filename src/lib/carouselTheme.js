// Carousel colour: one colour per carousel, from the UNFRAME key colour, a set of
// pastels, or colours picked out of a poster in the browser (no upload, no AI).

export const CAROUSEL_COLORS = [
  { hex: '#004aad', label: 'UNFRAME 블루' },
  { hex: '#d9d2f2', label: '라벤더' },
  { hex: '#cfe3f5', label: '스카이' },
  { hex: '#cfebdd', label: '민트' },
  { hex: '#dce5cf', label: '세이지' },
  { hex: '#f6ebb5', label: '버터' },
  { hex: '#f8d9c4', label: '피치' },
  { hex: '#f4cfd8', label: '로즈' },
];

// Cover title size, picked in the editor. Values are the largest font size (px on
// the 1080-wide slide) the title may use; long titles still shrink to fit.
export const TITLE_SIZES = { small: { label: '작게', max: 72, min: 44 }, normal: { label: '보통', max: 96, min: 56 }, large: { label: '크게', max: 120, min: 64 } };

export const DEFAULT_THEME = Object.freeze({ color: CAROUSEL_COLORS[0].hex, palette: [], titleSize: 'normal' });
export const PALETTE_MAX = 5;

const INK = '#111111';
const WHITE = '#ffffff';
const PAPER = '#f6f4ef';
const HEX = /^#[0-9a-f]{6}$/;

const cleanHex = (value) => {
  const hex = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return HEX.test(hex) ? hex : null;
};
const toRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// WCAG contrast ratio between two #rrggbb colours (1 to 21).
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The same hue, darkened until it reads as text on `background`.
function readableOn(hex, background, ratio = 4.5) {
  let rgb = toRgb(hex);
  let out = hex;
  for (let step = 0; step < 40 && contrastRatio(out, background) < ratio; step += 1) {
    rgb = rgb.map((v) => v * 0.92);
    out = toHex(rgb);
  }
  return contrastRatio(out, background) >= ratio ? out : INK;
}

/**
 * Colours a slide is drawn with: `surface` for flat slides, `ink` for text on it
 * (white or near-black, whichever reads better), `accent` for the quote mark
 * and source line on the paper-coloured quote slide, and `overlay` for the tint
 * over a background photo.
 */
export function themeColors(color) {
  const chosen = cleanHex(color) || DEFAULT_THEME.color;
  const { surface, ink } = readableSurface(chosen);
  return { surface, ink, accent: readableOn(chosen, PAPER), overlay: photoOverlay(chosen, surface, ink) };
}

// Tint laid over a background photo on text and closing slides. The key colour
// keeps its original deeper blue; light colours need a stronger tint so dark
// text still reads over the photo.
function photoOverlay(chosen, surface, ink) {
  if (chosen === DEFAULT_THEME.color) return 'rgba(0,51,125,.68)';
  return `rgba(${toRgb(surface).join(',')},${ink === WHITE ? '.68' : '.82'})`;
}

// Mid tones (a mid grey, a bright orange) leave neither white nor near-black text
// readable. Then the background is nudged darker or lighter, whichever is the
// smaller change, until one of them is.
function readableSurface(color) {
  const ink = contrastRatio(WHITE, color) >= contrastRatio(INK, color) ? WHITE : INK;
  if (contrastRatio(ink, color) >= 4.5) return { surface: color, ink };
  const shift = (towards, text) => {
    let rgb = toRgb(color);
    let out = color;
    let steps = 0;
    while (steps < 40 && contrastRatio(text, out) < 4.5) {
      rgb = rgb.map((v) => v + (towards - v) * 0.06);
      out = toHex(rgb);
      steps += 1;
    }
    return { surface: out, ink: text, steps };
  };
  const darker = shift(0, WHITE);
  const lighter = shift(255, INK);
  const { surface, ink: text } = darker.steps <= lighter.steps ? darker : lighter;
  return { surface, ink: text };
}

export function normalizeTheme(raw) {
  const color = cleanHex(raw?.color) || DEFAULT_THEME.color;
  const palette = [...new Set((Array.isArray(raw?.palette) ? raw.palette : []).map(cleanHex).filter(Boolean))].slice(0, PALETTE_MAX);
  const titleSize = Object.hasOwn(TITLE_SIZES, raw?.titleSize) ? raw.titleSize : DEFAULT_THEME.titleSize;
  return { color, palette, titleSize };
}

const MAX_SAMPLES = 40000;
const BOXES = 16;
const MERGE_DISTANCE = 36;
const MIN_SHARE = 0.02;

function channelRange(pixels) {
  const lo = [255, 255, 255];
  const hi = [0, 0, 0];
  for (const p of pixels) for (let c = 0; c < 3; c += 1) { if (p[c] < lo[c]) lo[c] = p[c]; if (p[c] > hi[c]) hi[c] = p[c]; }
  const ranges = hi.map((v, c) => v - lo[c]);
  const channel = ranges.indexOf(Math.max(...ranges));
  return { channel, range: ranges[channel] };
}

/**
 * The main colours of an image, most used first, as #rrggbb. `data` is RGBA
 * pixel data (ImageData.data). Median cut, then near-identical shades are merged
 * and colours covering under 2% of the picture are dropped.
 */
export function extractPalette(data, { count = PALETTE_MAX } = {}) {
  const total = Math.floor((data?.length || 0) / 4);
  const stride = Math.max(1, Math.ceil(total / MAX_SAMPLES));
  const pixels = [];
  for (let i = 0; i < total; i += stride) {
    const o = i * 4;
    if (data[o + 3] >= 128) pixels.push([data[o], data[o + 1], data[o + 2]]);
  }
  if (!pixels.length) return [];

  let boxes = [pixels];
  while (boxes.length < BOXES) {
    let pick = -1;
    let best = 0;
    boxes.forEach((box, index) => {
      if (box.length < 2) return;
      const { range } = channelRange(box);
      const score = range * box.length;
      if (range > 0 && score > best) { best = score; pick = index; }
    });
    if (pick < 0) break;
    const box = boxes[pick];
    const { channel } = channelRange(box);
    box.sort((a, b) => a[channel] - b[channel]);
    const middle = Math.floor(box.length / 2);
    boxes = [...boxes.slice(0, pick), box.slice(0, middle), box.slice(middle), ...boxes.slice(pick + 1)];
  }

  const clusters = boxes
    .map((box) => ({ count: box.length, rgb: [0, 1, 2].map((c) => box.reduce((sum, p) => sum + p[c], 0) / box.length) }))
    .sort((a, b) => b.count - a.count);
  const merged = [];
  for (const cluster of clusters) {
    const near = merged.find((kept) => Math.hypot(...kept.rgb.map((v, c) => v - cluster.rgb[c])) < MERGE_DISTANCE);
    if (!near) { merged.push({ ...cluster }); continue; }
    const sum = near.count + cluster.count;
    near.rgb = near.rgb.map((v, c) => (v * near.count + cluster.rgb[c] * cluster.count) / sum);
    near.count = sum;
  }
  merged.sort((a, b) => b.count - a.count);
  const kept = merged.filter((cluster, index) => index === 0 || cluster.count / pixels.length >= MIN_SHARE);
  return [...new Set(kept.slice(0, count).map((cluster) => toHex(cluster.rgb)))];
}
