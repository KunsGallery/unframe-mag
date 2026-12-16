import { listArticleIndex } from '../lib/publishedArticles.js';

export default async function handler(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } });
  try {
    return Response.json({ articles: await listArticleIndex() }, {
      headers: { 'Cache-Control': 'public, max-age=0', 'Netlify-CDN-Cache-Control': 'public, s-maxage=45, stale-while-revalidate=60' },
    });
  } catch {
    return Response.json({ error: 'archive-unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export const config = { path: '/api/article-index' };
