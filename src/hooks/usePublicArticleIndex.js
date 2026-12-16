import { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { db } from '../firebase/config';
import { estimateReadMinutes } from '../lib/readingMeta';
import { cardProjection } from '../lib/publicIndex';

let cached, pending;
async function loadIndex() {
  try {
    const response = await fetch('/api/article-index', { signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error('Index unavailable');
    const { articles } = await response.json();
    if (!Array.isArray(articles)) throw new TypeError('Unexpected index response');
    return articles.map(cardProjection).filter(Boolean);
  } catch {
    // Legacy frontend-only development and a temporarily unavailable Netlify endpoint.
    const snap = await getDocs(query(collection(db, 'articles'), where('status', '==', 'published'), orderBy('sortIndex', 'desc')));
    return snap.docs.map((doc) => {
      const article = doc.data();
      return cardProjection({ ...article, readMinutes: estimateReadMinutes(article, { min: 2 }) });
    }).filter(Boolean);
  }
}

function getIndex(refresh) {
  if (!refresh && cached && Date.now() < cached.until) return Promise.resolve(cached.items);
  if (!pending) pending = loadIndex().then((items) => {
    cached = { items, until: Date.now() + 45_000 };
    return items;
  }).finally(() => { pending = undefined; });
  return pending;
}

export default function usePublicArticleIndex() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getIndex(attempt > 0).then((items) => {
      if (alive) setArticles(items);
    }).catch(() => {
      if (alive) setError(true);
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [attempt]);
  return { articles, loading, error, retry: () => { setLoading(true); setError(false); setAttempt((n) => n + 1); } };
}
