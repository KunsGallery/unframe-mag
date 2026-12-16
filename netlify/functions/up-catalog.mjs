const UP_ORIGIN = 'https://up.unframe.kr';
const CATALOG_URL = `${UP_ORIGIN}/api/catalog`;
const validId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const visible = (value) => value && value.status !== 'draft' && value.isPublished !== false && value.isActive !== false && value.isHidden !== true;
const text = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';

function publicUrl(value, test = () => true) {
  if (typeof value !== 'string' || value.length > 1800) return '';
  try {
    const parsed = new URL(value, UP_ORIGIN);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port && test(parsed) ? parsed.href : '';
  } catch { return ''; }
}

export function publicUpCatalog(source) {
  if (!Array.isArray(source?.tracks) || !Array.isArray(source?.playlists)) return null;
  const tracks = source.tracks.slice(0, 2000).filter((item) => visible(item) && validId(item.id)).map((item) => ({
    id: item.id, title: text(item.title, 180), artist: text(item.artist, 120),
    audioUrl: publicUrl(item.audioUrl, (url) =>
      (url.hostname === 'archive.org' || url.hostname.endsWith('.archive.org')) && /\.(mp3|wav|wave|flac|ogg|m4a|aac|aiff?)$/i.test(url.pathname)),
    image: publicUrl(item.image),
  })).filter((item) => item.title && item.audioUrl);
  const ids = new Set(tracks.map((track) => track.id));
  const playlists = source.playlists.slice(0, 400).filter((item) => visible(item) && validId(item.id)).map((item) => ({
    id: item.id, title: text(item.title, 180), image: publicUrl(item.image),
    trackIds: Array.isArray(item.trackIds) ? [...new Set(item.trackIds.filter((id) => ids.has(id)))].slice(0, 150) : [],
  })).filter((item) => item.title && item.trackIds.length);
  return { tracks, playlists };
}

export default async function handler(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } });
  try {
    const response = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(4500), redirect: 'error' });
    if (!response.ok) throw new Error('UP catalog unavailable');
    const source = publicUpCatalog(await response.json());
    if (!source) throw new Error('UP catalog malformed');
    return Response.json(source, { headers: { 'Cache-Control': 'public, max-age=60', 'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=120' } });
  } catch {
    return Response.json({ error: 'up-catalog-unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export const config = { path: '/api/up-catalog' };
