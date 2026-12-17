// English edition of an Instagram carousel. It borrows the Korean carousel's
// slides (order, layout, photo, crop) and keeps only its own words, so the
// colours, photos and layout always match the Korean one.
// Each English piece can carry a "gloss": the English put back into plain
// Korean plus a note on its tone, for editors who do not read English. A gloss
// remembers the English it explains, so an edit marks it out of date.
import { MAGAZINE_CTA_LINE, normalizeHashtags } from './carouselModel.js';

export const EN_MAGAZINE_CTA_LINE = 'Read the full story at the link in our profile';
// Storage ceilings only: what does not fit on a slide is shown as cut, never trimmed silently.
export const EN_LIMITS = { title: 300, heading: 300, body: 1200, caption: 2200, gloss: 1200, tone: 80 };

export const englishCarouselId = (editionNo) => `${editionNo}-en`;
export const fieldKey = (slideId, field) => `s:${slideId}:${field}`;

const text = (value, max) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const isProfileLine = (line) => /프로필\s*링크|link in (our )?(bio|profile)/i.test(line);
const isFixedCta = (slide) => slide?.layout === 'outro' && String(slide.body || '').trim() === MAGAZINE_CTA_LINE;

// Korean caption without the magazine line: the English one gets its own.
const captionSource = (caption) => {
  const lines = String(caption || '').split('\n').filter((line) => !isProfileLine(line) && line.trim() !== MAGAZINE_CTA_LINE);
  return lines.join('\n').trim();
};

export function withEnglishCaption(value) {
  const lines = String(value || '').split('\n').filter((line) => !isProfileLine(line) && line.trim() !== EN_MAGAZINE_CTA_LINE);
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  const body = lines.join('\n').slice(0, EN_LIMITS.caption - EN_MAGAZINE_CTA_LINE.length - 2).trimEnd();
  return body ? `${body}\n\n${EN_MAGAZINE_CTA_LINE}` : EN_MAGAZINE_CTA_LINE;
}

// The Korean pieces to translate, each with a key and a role the AI can size to.
export function englishSourceItems({ title = '', slides = [], caption = '' } = {}) {
  const items = [];
  if (String(title).trim()) items.push({ key: 'title', role: 'title', ko: String(title).trim() });
  for (const slide of slides) {
    for (const field of ['heading', 'body']) {
      const ko = String(slide[field] || '').trim();
      if (!ko || (field === 'body' && isFixedCta(slide))) continue;
      items.push({ key: fieldKey(slide.id, field), role: `${slide.layout}.${field}`, ko });
    }
  }
  const source = captionSource(caption);
  if (source) items.push({ key: 'caption', role: 'caption', ko: source });
  return items;
}

function normalizeGloss(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const en = text(raw.en, EN_LIMITS.caption);
  const ko = text(raw.ko, EN_LIMITS.gloss);
  return en && ko ? { en, ko, tone: text(raw.tone, EN_LIMITS.tone) } : null;
}

export function normalizeEnglishCarousel(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const texts = {};
  for (const [id, value] of Object.entries(source.texts && typeof source.texts === 'object' ? source.texts : {})) {
    texts[id] = { heading: text(value?.heading, EN_LIMITS.heading), body: text(value?.body, EN_LIMITS.body) };
  }
  const glosses = {};
  for (const [key, value] of Object.entries(source.glosses && typeof source.glosses === 'object' ? source.glosses : {})) {
    const gloss = normalizeGloss(value);
    if (gloss) glosses[key] = gloss;
  }
  return {
    title: text(source.title, EN_LIMITS.title),
    texts,
    caption: typeof source.caption === 'string' ? source.caption.slice(0, EN_LIMITS.caption) : '',
    hashtags: normalizeHashtags(source.hashtags),
    glosses,
    generatedAt: source.generatedAt || null,
    model: source.model || null,
  };
}

// Turns the AI's answer into an English carousel for these Korean slides.
export function applyEnglishTranslation(korean, { items = [], hashtags = [] } = {}) {
  const byKey = new Map(items.filter((item) => item && typeof item.key === 'string').map((item) => [item.key, item]));
  const en = (key) => text(byKey.get(key)?.en, EN_LIMITS.caption);
  const texts = {};
  for (const slide of korean.slides || []) {
    texts[slide.id] = {
      heading: en(fieldKey(slide.id, 'heading')).slice(0, EN_LIMITS.heading),
      body: isFixedCta(slide) ? EN_MAGAZINE_CTA_LINE : en(fieldKey(slide.id, 'body')).slice(0, EN_LIMITS.body),
    };
  }
  const english = normalizeEnglishCarousel({
    title: en('title'),
    texts,
    caption: withEnglishCaption(en('caption')),
    hashtags,
  });
  return applyGlosses(english, items, currentEnglish(korean.slides || [], english));
}

// What each key currently says in English.
function currentEnglish(slides, english) {
  const now = { title: english.title };
  for (const slide of slides) {
    const words = english.texts[slide.id] || {};
    now[fieldKey(slide.id, 'heading')] = words.heading || '';
    if (!(slide.layout === 'outro' && words.body === EN_MAGAZINE_CTA_LINE)) now[fieldKey(slide.id, 'body')] = words.body || '';
  }
  now.caption = captionSource(english.caption);
  return now;
}

// Stores glosses for keys whose English is known, against that English.
export function applyGlosses(english, items = [], current = null) {
  const now = current || { title: english.title, caption: english.caption };
  const glosses = { ...english.glosses };
  for (const item of items) {
    if (!item || !Object.hasOwn(now, item.key) || !now[item.key]) continue;
    const gloss = normalizeGloss({ en: now[item.key], ko: item.ko, tone: item.tone });
    if (gloss) glosses[item.key] = gloss;
  }
  return { ...english, glosses };
}

export function englishSlides(koreanSlides = [], english) {
  return koreanSlides.map((slide) => {
    const words = english.texts[slide.id] || { heading: '', body: '' };
    return { ...slide, heading: words.heading, body: words.body };
  });
}

// Korean slides with words that have no English yet (a slide added after translating).
export function missingEnglish(koreanSlides = [], english) {
  return koreanSlides.filter((slide) => {
    const words = english.texts[slide.id];
    const needsHeading = String(slide.heading || '').trim() && !words?.heading;
    const needsBody = String(slide.body || '').trim() && !words?.body;
    return needsHeading || needsBody;
  }).map((slide) => slide.id);
}

export function glossState(english, key, currentText) {
  if (!String(currentText || '').trim()) return 'empty';
  const gloss = english.glosses[key];
  if (!gloss) return 'none';
  return gloss.en === String(currentText).trim() ? 'fresh' : 'stale';
}

// The English pieces whose explanation is missing or out of date, with the Korean they came from.
export function staleGlossItems(korean, english, { title = '' } = {}) {
  const now = currentEnglish(korean.slides || [], english);
  const source = new Map(englishSourceItems({ title, slides: korean.slides || [], caption: korean.caption }).map((item) => [item.key, item.ko]));
  return Object.entries(now)
    .filter(([key, value]) => value && glossState(english, key, value) !== 'fresh')
    .map(([key, value]) => ({ key, en: value, ko: source.get(key) || '' }));
}

// Current English per key, for the gloss request and the screen.
export const englishTextsByKey = (koreanSlides, english) => currentEnglish(koreanSlides, english);
