// Firestore REST calls for the carousel function. Every authenticated call carries the
// caller's own Firebase ID token, so firestore.rules (isAdmin) decides who gets through.
const PROJECT = 'uarchive-8e437';
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const TIMEOUT_MS = 5000;

export function kstDateKey(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

function decodeValue(value = {}) {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  return null;
}
const decodeFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));

// Rules let only admins read instagramCarousels, even a missing document (404).
export async function checkAdmin(idToken, editionNo, { fetch = globalThis.fetch } = {}) {
  if (!idToken) return 'unauthorized';
  const response = await fetch(`${DOCS}/instagramCarousels/${encodeURIComponent(editionNo)}?mask.fieldPaths=editionNo`, {
    headers: bearer(idToken),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 200 || response.status === 404) return 'ok';
  if (response.status === 401) return 'unauthorized';
  if (response.status === 403) return 'forbidden';
  throw new Error(`firestore-${response.status}`);
}

// Read-then-write counter; good enough to stop runaway clicks, not a strict quota.
export async function claimDailyUsage(idToken, { limit = 40, now = new Date(), fetch = globalThis.fetch, counter = 'carouselAiUsage' } = {}) {
  const url = `${DOCS}/${counter}/${kstDateKey(now)}`;
  const current = await fetch(url, { headers: bearer(idToken), signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!current.ok && current.status !== 404) throw new Error(`firestore-${current.status}`);
  const count = current.status === 404 ? 0 : Number((await current.json()).fields?.count?.integerValue || 0);
  if (count >= limit) return { ok: false, count };
  const next = count + 1;
  const write = await fetch(`${url}?updateMask.fieldPaths=count&updateMask.fieldPaths=updatedAt`, {
    method: 'PATCH',
    headers: { ...bearer(idToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { count: { integerValue: String(next) }, updatedAt: { timestampValue: now.toISOString() } } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!write.ok) throw new Error(`firestore-${write.status}`);
  return { ok: true, count: next };
}

// Published articles are public, so this read needs no token.
export async function loadPublishedArticle(editionNo, { fetch = globalThis.fetch } = {}) {
  const equals = (fieldPath, stringValue) => ({ fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: { stringValue } } });
  const response = await fetch(`${DOCS}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'articles' }],
      where: { compositeFilter: { op: 'AND', filters: [equals('editionNo', editionNo), equals('status', 'published')] } },
      limit: 1,
    } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`firestore-${response.status}`);
  const [row] = await response.json();
  return row?.document ? decodeFields(row.document.fields) : null;
}
