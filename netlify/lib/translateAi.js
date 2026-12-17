import { DEFAULT_MODEL, estimateCostKrw } from './carouselAi.js';

export const TRANSLATE_LIMITS = { maxSegments: 400, maxChars: 20000, maxGlossary: 300 };

export const TRANSLATE_SCHEMA = {
  type: 'object',
  properties: {
    translations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, text: { type: 'string' } },
        required: ['id', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['translations'],
  additionalProperties: false,
};

// Fixed text first so repeated calls share a cacheable prefix.
export const TRANSLATE_SYSTEM_PROMPT = `You translate the Korean art magazine UNFRAME (U#) into English for international readers.

You receive numbered pieces of one article (segments) and return every piece translated, with the same id.

Voice
- Natural, literary American English, the register of a thoughtful art magazine. Keep the author's tone, rhythm and paragraph sense; do not summarise, add, explain or omit.
- Translate meaning, not word by word. Korean sentence endings (한다/했다) become plain past or present tense prose.

Names and titles
- Always use the glossary's English for any Korean term it lists.
- Korean personal names not in the glossary: romanize as Family-name Given-name in Revised Romanization without hyphens (정보람 → Jeong Boram), and spell each name the same way in every piece.
- Exhibition and work titles in 《 》 or 〈 〉: if the title is already English keep it exactly; otherwise translate it. Write titles inside double quotation marks, without the Korean brackets.
- Keep UNFRAME, U#, edition numbers, dates and numbers exact. Write dates as "December 9, 2026".

Tags
- Pieces may contain tags: <t0>…</t0> marks formatted text, <x0/> marks an inline element such as a footnote. Keep every tag exactly as written, wrapped around the English words that match, and keep every <xN/> once, at the matching place.
- &lt; &gt; &amp; are escaped characters; keep them escaped.

Output
- Return {"translations": [{"id", "text"}]} with one entry per input segment, ids unchanged. A piece that is a name or a label (such as NOTE) is translated or kept as fits.`;

export function parseGlossary(text = '') {
  return String(text).split('\n').map((line) => line.split('=')).filter((parts) => parts.length === 2)
    .map(([ko, en]) => ({ ko: ko.trim(), en: en.trim() })).filter((entry) => entry.ko && entry.en).slice(0, TRANSLATE_LIMITS.maxGlossary);
}

export function buildTranslateRequest({ segments = [], glossary = [], article = {} } = {}, { model = DEFAULT_MODEL } = {}) {
  return {
    model,
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: TRANSLATE_SCHEMA } },
    system: TRANSLATE_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: JSON.stringify({ article: { title: article.title || '', category: article.category || '' }, glossary, segments }) }],
  };
}

export async function runTranslateAi(client, params, { segments }) {
  const known = new Set(segments.map((segment) => segment.id));
  const keep = (list) => (Array.isArray(list) ? list : [])
    .filter((entry) => entry && known.has(entry.id) && typeof entry.text === 'string' && entry.text.trim())
    .map(({ id, text }) => ({ id, text }));
  // Keyless stand-in so the screen works locally.
  if (!client) return { result: keep(segments.map(({ id, text }) => ({ id, text: `[EN] ${text}` }))), mock: true, costKrw: 0, model: 'mock' };

  const response = await client.beta.messages.create(params);
  if (response.stop_reason === 'refusal') throw new Error('ai-refused');
  if (response.stop_reason === 'max_tokens') throw new Error('ai-truncated');
  const text = (response.content || []).find((block) => block.type === 'text')?.text;
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('ai-bad-output'); }
  const model = response.model || params.model;
  return { result: keep(parsed?.translations), mock: false, costKrw: estimateCostKrw(model, response.usage), model };
}
