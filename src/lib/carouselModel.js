// Instagram carousel data shared by the browser studio and the Netlify AI function.
// Everything here is plain data in, plain data out: no DOM, no network.

export const CAROUSEL_LAYOUTS = ['cover', 'photo', 'text', 'quote', 'outro'];
export const CAROUSEL_LIMITS = {
  minSlides: 1,
  maxSlides: 10,
  aiMinSlides: 6,
  aiMaxSlides: 8,
  heading: 60,
  body: 220,
  caption: 2000,
  hashtags: 30,
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const decode = (value) => value.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name) => ENTITIES[name]);

const newId = () => (globalThis.crypto?.randomUUID?.() || `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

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

export function normalizeSlide(raw, { imageCount = 0 } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const index = source.imageIndex;
  const validImage = Number.isInteger(index) && index >= -1 && index < imageCount;
  return {
    id: typeof source.id === 'string' && source.id ? source.id : newId(),
    layout: CAROUSEL_LAYOUTS.includes(source.layout) ? source.layout : 'text',
    heading: clip(source.heading, CAROUSEL_LIMITS.heading),
    body: clip(source.body, CAROUSEL_LIMITS.body),
    imageIndex: validImage ? index : null,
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

export function normalizeCarousel(raw, { imageCount = 0, ai = false } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const max = ai ? CAROUSEL_LIMITS.aiMaxSlides : CAROUSEL_LIMITS.maxSlides;
  const slides = (Array.isArray(source.slides) ? source.slides : []).slice(0, max).map((slide) => normalizeSlide(slide, { imageCount }));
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
