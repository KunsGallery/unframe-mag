export const ARTICLE_INDEX_FIELDS = [
  'editionNo', 'sortIndex', 'title', 'subtitle', 'excerpt', 'category', 'author',
  'cover', 'coverMedium', 'coverThumb', 'tags', 'likes', 'views', 'readMinutes',
  'exhibitionTitle', 'exhibitionArtist',
];
const textFields = new Set(ARTICLE_INDEX_FIELDS.filter((f) => !['sortIndex','likes','views','readMinutes','tags'].includes(f)));

export function cardProjection(value) {
  if (!value || !/^[A-Za-z0-9_-]{1,32}$/.test(value.editionNo || '') || typeof value.title !== 'string') return null;
  const card = {};
  for (const field of ARTICLE_INDEX_FIELDS) {
    const entry = value[field];
    if (field === 'tags' && Array.isArray(entry)) card.tags = entry.filter((tag) => typeof tag === 'string').slice(0, 10);
    else if (textFields.has(field) && typeof entry === 'string') card[field] = entry;
    else if (!textFields.has(field) && field !== 'tags' && ['string','number'].includes(typeof entry) && Number.isSafeInteger(Number(entry)) && Number(entry) >= 0) card[field] = Number(entry);
  }
  return card;
}
