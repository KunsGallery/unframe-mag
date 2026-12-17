// Instagram carousel data shared by the browser studio and the Netlify AI function.
// Everything here is plain data in, plain data out: no DOM, no network.

export const CAROUSEL_LAYOUTS = ['cover', 'photo', 'text', 'quote', 'outro'];
export const CAROUSEL_LIMITS = {
  minSlides: 1,
  maxSlides: 10,
  heading: 60,
  body: 220,
  caption: 2000,
  hashtags: 30,
};

// Slides per article length; the AI may go below min when a short piece has less to say.
export const SLIDE_RANGES = { short: { min: 3, max: 4 }, medium: { min: 5, max: 6 }, long: { min: 7, max: 8 } };
export const SLIDE_RANGE_LABELS = { short: '3~4장', medium: '5~6장', long: '7~8장' };
// Plain-text characters (spaces included): ≤2,000 short editorial, ≥5,000 long interview or review.
const SHORT_MAX = 2000;
const LONG_MIN = 5000;
export const CTA_LEVELS = ['soft', 'strong'];
export const MAGAZINE_CTA_LINE = '전문은 프로필 링크의 매거진에서';

// Clickbait the prompt forbids; the studio also flags any that slip through.
export const BAIT_PHRASES = [
  '알고 계셨나요', '알고 계신가요', '아시나요', '충격', '경악', '소름', '실화', '역대급', '레전드', '미쳤다',
  '꼭 알아야', '모르면 손해', '놓치면 후회', '끝까지 보세요', '주목하세요', '지금 바로', '정체는', '비밀은', '!!', '?!',
];

export function findBaitPhrases(text = '') {
  const value = String(text || '');
  return BAIT_PHRASES.filter((phrase) => value.includes(phrase));
}

export function recommendSlideRange(textLength = 0) {
  if (textLength <= SHORT_MAX) return 'short';
  if (textLength >= LONG_MIN) return 'long';
  return 'medium';
}

export function resolveSlideRange(choice, textLength) {
  return SLIDE_RANGES[choice] ? choice : recommendSlideRange(textLength);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const decode = (value) => value.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name) => ENTITIES[name]);

const newId = () => (globalThis.crypto?.randomUUID?.() || `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const clip = (value, max) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
// Headings may break where the editor pressed Enter: one break at a time, no
// stray spaces around it.
const clipHeading = (value, max) => clip(typeof value === 'string' ? value.replace(/[ \t]*\n[\s]*/g, '\n') : value, max);

// HTML → text with block boundaries kept as line breaks.
export function articlePlainText(contentHTML = '', max = 12000) {
  const text = decode(String(contentHTML || '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|blockquote|figcaption|div|figure|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
  return text.slice(0, max);
}

const attribute = (tag, name) => {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match ? decode(match[2] ?? match[3] ?? match[4] ?? '').trim() : '';
};

// Body images in order, with alt text and the words around them so the AI can pick fitting ones.
export function extractArticleImages(contentHTML = '') {
  const html = String(contentHTML || '');
  const images = [];
  const pattern = /<img\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(html))) {
    const src = attribute(match[0], 'src');
    if (!src) continue;
    const before = articlePlainText(html.slice(Math.max(0, match.index - 1200), match.index)).replace(/\n/g, ' ');
    const after = articlePlainText(html.slice(match.index + match[0].length, match.index + match[0].length + 1200)).replace(/\n/g, ' ');
    const context = `${before.slice(-80)} … ${after.slice(0, 77)}`.trim().slice(0, 160);
    images.push({ index: images.length, src, alt: attribute(match[0], 'alt').slice(0, 120), context });
  }
  return images;
}

// Coordinates describe image movement, not focus: 0 = left/up, 100 = right/down.
// A little overscan keeps both axes movable even when the image is already 4:5.
export const BACKGROUND_EFFECTS = { shade: '어둡게', vignette: '비네팅', blur: '블러' };
export const BACKGROUND_ZOOM = { min: 110, max: 200 };
const bounded = (value, fallback, min = 0, max = 100) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function normalizeBackground(raw) {
  return {
    effect: typeof raw?.effect === 'string' && Object.hasOwn(BACKGROUND_EFFECTS, raw.effect) ? raw.effect : 'shade',
    x: bounded(raw?.x, 50),
    y: bounded(raw?.y, 50),
    zoom: bounded(raw?.zoom, 115, BACKGROUND_ZOOM.min, BACKGROUND_ZOOM.max),
  };
}

export function normalizeSlide(raw, { imageCount = 0 } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const index = source.imageIndex;
  const validImage = Number.isInteger(index) && index >= -1 && index < imageCount;
  return {
    id: typeof source.id === 'string' && source.id ? source.id : newId(),
    layout: CAROUSEL_LAYOUTS.includes(source.layout) ? source.layout : 'text',
    heading: clipHeading(source.heading, CAROUSEL_LIMITS.heading),
    body: clip(source.body, CAROUSEL_LIMITS.body),
    imageIndex: validImage ? index : null,
    background: normalizeBackground(source.background),
  };
}

export function normalizeHashtags(value) {
  const parts = Array.isArray(value) ? value.flatMap((item) => String(item ?? '').split(/[\s,#]+/)) : String(value ?? '').split(/[\s,#]+/);
  const seen = new Set();
  const tags = [];
  for (const part of parts) {
    const tag = part.trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= CAROUSEL_LIMITS.hashtags) break;
  }
  return tags;
}

export const formatHashtags = (tags = []) => tags.map((tag) => `#${tag}`).join(' ');

export function normalizeCarousel(raw, { imageCount = 0, maxSlides = CAROUSEL_LIMITS.maxSlides } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const all = Array.isArray(source.slides) ? source.slides : [];
  // When trimming, keep the closing slide: it carries the magazine line.
  const last = all.at(-1);
  const kept = all.length > maxSlides && last?.layout === 'outro' ? [...all.slice(0, Math.max(0, maxSlides - 1)), last] : all.slice(0, maxSlides);
  const slides = kept.map((slide) => normalizeSlide(slide, { imageCount }));
  if (!slides.length) slides.push(normalizeSlide({ layout: 'cover' }, { imageCount }));
  return {
    slides,
    caption: typeof source.caption === 'string' ? source.caption.trim().slice(0, CAROUSEL_LIMITS.caption) : '',
    hashtags: normalizeHashtags(source.hashtags),
  };
}

export function moveSlide(slides, from, to) {
  if (from === to || from < 0 || to < 0 || from >= slides.length || to >= slides.length) return slides;
  const next = slides.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function replaceSlide(slides, id, nextSlide) {
  const at = slides.findIndex((slide) => slide.id === id);
  if (at < 0) return slides;
  const next = slides.slice();
  next[at] = nextSlide;
  return next;
}

export function insertSlide(slides, afterIndex, layout = 'text') {
  if (slides.length >= CAROUSEL_LIMITS.maxSlides) return slides;
  const next = slides.slice();
  next.splice(Math.min(slides.length, Math.max(0, afterIndex + 1)), 0, normalizeSlide({ layout }));
  return next;
}

export function removeSlide(slides, id) {
  if (slides.length <= CAROUSEL_LIMITS.minSlides) return slides;
  const next = slides.filter((slide) => slide.id !== id);
  return next.length === slides.length ? slides : next;
}

const mentionsProfileLink = (line) => /프로필\s*링크/.test(line);

// The magazine line appears exactly twice: the outro's body and the caption's last line.
export function applyMagazineCta(carousel) {
  let slides = carousel.slides.slice();
  const last = slides.at(-1);
  if (last?.layout === 'outro') slides[slides.length - 1] = { ...last, body: MAGAZINE_CTA_LINE };
  else if (slides.length < CAROUSEL_LIMITS.maxSlides) slides = [...slides, normalizeSlide({ layout: 'outro', body: MAGAZINE_CTA_LINE })];
  return { ...carousel, slides, caption: withMagazineCaption(carousel.caption) };
}

// Drops any line pointing at the profile link and ends the post with the magazine line.
export function withMagazineCaption(text) {
  const lines = String(text || '').split('\n').filter((line) => !mentionsProfileLink(line));
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  const body = lines.join('\n').slice(0, CAROUSEL_LIMITS.caption - MAGAZINE_CTA_LINE.length - 2).trimEnd();
  return body ? `${body}\n\n${MAGAZINE_CTA_LINE}` : MAGAZINE_CTA_LINE;
}
