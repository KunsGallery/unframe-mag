// English edition of an Instagram carousel: one call translates every piece and
// explains each English line back in Korean; a second, smaller call explains
// only the pieces an editor changed. Client null = keyless mock, as elsewhere.
import { DEFAULT_MODEL, estimateCostKrw } from './carouselAi.js';

export const CAROUSEL_TRANSLATE_LIMITS = { maxItems: 40, maxChars: 2500, maxKey: 80, maxHashtags: 30 };

const GLOSS_PROPERTIES = {
  key: { type: 'string' },
  ko: { type: 'string' },
  tone: { type: 'string' },
};
export const ENGLISH_TRANSLATE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { key: { type: 'string' }, en: { type: 'string' }, ...GLOSS_PROPERTIES },
        required: ['key', 'en', 'ko', 'tone'],
        additionalProperties: false,
      },
    },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
  required: ['items', 'hashtags'],
  additionalProperties: false,
};
export const ENGLISH_GLOSS_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: { type: 'object', properties: GLOSS_PROPERTIES, required: ['key', 'ko', 'tone'], additionalProperties: false },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

export const CAROUSEL_TRANSLATE_SYSTEM_PROMPT = `You make the English edition of an Instagram carousel for the Korean art magazine UNFRAME (U#), and you explain English text to Korean editors who cannot read English.

Task "translate"
- You receive Korean pieces (items), each with a key and a role such as "cover.heading", "text.body", "quote.body" or "caption". Return one item per input key with:
  - en: the English for that piece.
  - ko: a back-translation of YOUR English into natural Korean, close to literal, so an editor sees exactly what the English says, including anything added, dropped or softened. Never copy the Korean source into ko.
  - tone: a short Korean note (under 25 characters) on the English's tone, and how it differs from the source if it does (e.g. "담담하고 격식 있음", "원문보다 조금 단정적").
- hashtags: English hashtags for the post, without '#' and without spaces (CamelCase names), 10 to 20, keeping unframe. Names follow the same romanization as the text.

Writing the English
- Natural, literary American English in the register of a thoughtful art magazine. Translate meaning, not word by word; do not add facts.
- Slides have little room: keep each heading and body about as short as the Korean, and never longer than needed. Headings: a few words. Cover and photo bodies: one short sentence.
- quote.body is a quotation from the article: translate it faithfully as a quote, without quotation marks.
- caption is the Instagram post text: keep its paragraph breaks and its first line format "[CATEGORY] Subject". Do not mention a link or the profile; that line is added separately.
- Always use the glossary's English for any Korean term it lists. Korean personal names not in the glossary: Family-name Given-name in Revised Romanization without hyphens (정보람 → Jeong Boram), spelled the same everywhere.
- Exhibition and work titles in 《 》 or 〈 〉: keep an English title exactly; otherwise translate it. Write titles in double quotation marks without the Korean brackets.
- Keep UNFRAME, U#, numbers and dates exact. Dates as "December 9, 2026".

Task "gloss"
- You receive English pieces an editor wrote or changed, each with the Korean source it came from (ko may be empty). Return one item per key with ko (back-translation of the English, close to literal) and tone (as above, comparing to the source when there is one). Do not correct or rewrite the English.`;

const request = (model, schema, content) => ({
  model,
  max_tokens: 16000,
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
  output_config: { effort: 'low', format: { type: 'json_schema', schema } },
  system: CAROUSEL_TRANSLATE_SYSTEM_PROMPT,
  messages: [{ role: 'user', content: JSON.stringify(content) }],
});

export function buildEnglishTranslateRequest({ items = [], hashtags = [], glossary = [], article = {} } = {}, { model = DEFAULT_MODEL } = {}) {
  return request(model, ENGLISH_TRANSLATE_SCHEMA, {
    task: 'translate',
    article: { title: String(article.title || ''), category: String(article.category || '') },
    glossary,
    items: items.map(({ key, role, ko }) => ({ key, role, ko })),
    koreanHashtags: hashtags,
  });
}

export function buildEnglishGlossRequest({ items = [], glossary = [] } = {}, { model = DEFAULT_MODEL } = {}) {
  return request(model, ENGLISH_GLOSS_SCHEMA, { task: 'gloss', glossary, items: items.map(({ key, en, ko }) => ({ key, en, ko: ko || '' })) });
}

const str = (value) => (typeof value === 'string' ? value.trim() : '');

export async function runCarouselTranslate(client, params, { kind, items }) {
  const known = new Set(items.map((item) => item.key));
  const keep = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).filter((entry) => {
      if (!entry || !known.has(entry.key) || seen.has(entry.key)) return false;
      seen.add(entry.key);
      return kind === 'gloss' ? !!str(entry.ko) : !!str(entry.en);
    }).map((entry) => (kind === 'gloss'
      ? { key: entry.key, ko: str(entry.ko), tone: str(entry.tone) }
      : { key: entry.key, en: str(entry.en), ko: str(entry.ko), tone: str(entry.tone) }));
  };
  const hashtags = (list) => (Array.isArray(list) ? list.map(str).filter(Boolean) : []);

  if (!client) {
    const result = kind === 'gloss'
      ? { items: keep(items.map(({ key, en }) => ({ key, ko: `(예시 뜻) ${en}`, tone: '예시' }))) }
      : { items: keep(items.map(({ key, ko }) => ({ key, en: `[EN] ${ko}`, ko: `(예시 뜻) ${ko}`, tone: '예시' }))), hashtags: ['unframe'] };
    return { result, mock: true, costKrw: 0, model: 'mock' };
  }

  const response = await client.beta.messages.create(params);
  if (response.stop_reason === 'refusal') throw new Error('ai-refused');
  if (response.stop_reason === 'max_tokens') throw new Error('ai-truncated');
  const text = (response.content || []).find((block) => block.type === 'text')?.text;
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('ai-bad-output'); }
  if (!parsed || typeof parsed !== 'object') throw new Error('ai-bad-output');
  const model = response.model || params.model;
  const result = kind === 'gloss' ? { items: keep(parsed.items) } : { items: keep(parsed.items), hashtags: hashtags(parsed.hashtags) };
  return { result, mock: false, costKrw: estimateCostKrw(model, response.usage), model };
}

// Validates the pieces a browser sends. Returns null when anything is off.
export function parseEnglishItems(list, field) {
  if (!Array.isArray(list) || list.length < 1 || list.length > CAROUSEL_TRANSLATE_LIMITS.maxItems) return null;
  const items = [];
  for (const item of list) {
    if (!item || typeof item.key !== 'string' || !item.key || item.key.length > CAROUSEL_TRANSLATE_LIMITS.maxKey) return null;
    const main = item[field];
    if (typeof main !== 'string' || !main.trim() || main.length > CAROUSEL_TRANSLATE_LIMITS.maxChars) return null;
    const ko = typeof item.ko === 'string' ? item.ko.slice(0, CAROUSEL_TRANSLATE_LIMITS.maxChars) : '';
    items.push(field === 'en' ? { key: item.key, en: main, ko } : { key: item.key, role: String(item.role || '').slice(0, 40), ko: main });
  }
  return items;
}
