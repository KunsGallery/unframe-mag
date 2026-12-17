import { applyTranslations, collectSegments } from './translationSegments.js';

// The article fields translated besides the body.
export const META_FIELDS = ['title', 'subtitle', 'excerpt'];
export const CHUNK_CHARS = 5000;

// FNV-1a over the translated fields: tells staff the Korean changed since the
// English edition was made. Not a security hash.
export function sourceHash(article = {}) {
  const text = [...META_FIELDS.map((key) => article[key] || ''), article.contentHTML || ''].join('\u0000');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function chunkSegments(segments, maxChars = CHUNK_CHARS) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const segment of segments) {
    if (current.length && size + segment.text.length > maxChars) { chunks.push(current); current = []; size = 0; }
    current.push(segment);
    size += segment.text.length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

// Translates title, subtitle, excerpt and the editor document. `request` sends
// one chunk to the server and resolves to { translations, costKrw }.
export async function translateArticleDoc({ article, doc, request, glossary = '', maxChars = CHUNK_CHARS, onProgress = () => {} }) {
  const meta = META_FIELDS.filter((key) => (article[key] || '').trim()).map((key) => ({ id: `m.${key}`, text: article[key] }));
  const { segments } = collectSegments(doc);
  const chunks = chunkSegments([...meta, ...segments], maxChars);
  const map = {};
  let costKrw = 0;
  let mock = false;
  for (let i = 0; i < chunks.length; i++) {
    onProgress(i, chunks.length);
    const data = await request({ segments: chunks[i], glossary });
    for (const { id, text } of data.translations || []) map[id] = text;
    costKrw += data.costKrw || 0;
    mock = mock || !!data.mock;
  }
  onProgress(chunks.length, chunks.length);
  const { doc: english, problems } = applyTranslations(doc, map);
  const metaOut = Object.fromEntries(META_FIELDS.map((key) => [key, (article[key] || '').trim() ? (map[`m.${key}`] || article[key]) : '']));
  for (const { id } of meta) if (!map[id]) problems.push({ id, kind: 'missing' });
  return { meta: metaOut, doc: english, problems, costKrw, mock };
}

export function translationState(translation, article) {
  if (!translation) return 'none';
  if (translation.sourceHash !== sourceHash(article)) return 'stale';
  return translation.status === 'published' ? 'published' : 'draft';
}

// Puts English card text (by edition number) over the Korean index entries.
export function localizeCards(items = [], summaries = {}) {
  return items.map((item) => {
    const english = summaries?.[item.editionNo];
    if (!english) return item;
    const patch = Object.fromEntries(META_FIELDS.filter((key) => english[key]).map((key) => [key, english[key]]));
    return { ...item, ...patch, lang: 'en' };
  });
}
