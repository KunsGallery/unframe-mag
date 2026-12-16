const KEY = 'unframe:last-read:v1';
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(id);

export function rememberArticle(article, storage) {
  if (!validId(article?.editionNo) || typeof article.title !== 'string') return;
  try { (storage || window.localStorage).setItem(KEY, JSON.stringify({ editionNo: article.editionNo, title: article.title.slice(0, 240) })); }
  catch { /* Guest reading must work even when storage is unavailable. */ }
}

export function lastReadArticle(storage) {
  try {
    const item = JSON.parse((storage || window.localStorage).getItem(KEY));
    return validId(item?.editionNo) && typeof item?.title === 'string' ? item : null;
  } catch { return null; }
}
