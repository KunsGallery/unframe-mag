export const DEFAULT_RELATED_CARDS = Object.freeze({ url: '', title: '', size: 'standard', align: 'start' });
export const RELATED_CARD_SIZES = { compact: '작게', standard: '기본', large: '크게' };
export const RELATED_CARD_ALIGN = { start: '왼쪽', center: '가운데', end: '오른쪽' };
export const PLAYLIST_PROVIDERS = { up: 'UP', spotify: 'Spotify', youtube: 'YouTube Music' };
const own = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const id = /^[A-Za-z0-9_-]{1,100}$/;

export const upPlaylistUrl = (id) => `https://up.unframe.kr/?playlist=${encodeURIComponent(id)}`;

// A card is a link, not an embed. Use canonical playlist destinations, never an
// arbitrary redirect or embed src; don't carry tracking parameters into the post.
export function relatedPlaylistLink(value) {
  const input = text(value, 1000);
  if (!input || /[\\\s]/u.test(input) || [...input].some((c) => c.charCodeAt(0) < 32)) return null;
  const withProtocol = /^[a-z][a-z\d+.-]*:/i.test(input) ? input : `https://${input}`;
  let url;
  try { url = new URL(withProtocol); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '') || '/';
  if (host === 'up.unframe.kr') {
    const official = path === '/' ? url.searchParams.get('playlist') : null;
    const shared = path.match(/^\/playlist\/([A-Za-z0-9_-]{1,100})$/)?.[1];
    if (official && id.test(official)) return { provider: 'up', url: upPlaylistUrl(official), id: official };
    if (shared) return { provider: 'up', url: `https://up.unframe.kr/playlist/${shared}` };
  }
  if (host === 'open.spotify.com') {
    const playlist = path.match(/^\/(?:intl-[a-z-]+\/|embed\/)?playlist\/([A-Za-z0-9]{1,100})$/i)?.[1];
    if (playlist) return { provider: 'spotify', url: `https://open.spotify.com/playlist/${playlist}` };
  }
  if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
    const list = url.searchParams.get('list');
    const playlistPath = ['/playlist','/watch','/embed/videoseries'].includes(path) || host === 'youtu.be' && /^\/[A-Za-z0-9_-]{11}$/.test(path);
    if (playlistPath && list && id.test(list)) {
      const destination = host === 'music.youtube.com' ? 'music.youtube.com' : 'www.youtube.com';
      return { provider: 'youtube', url: `https://${destination}/playlist?list=${list}` };
    }
  }
  return null;
}

export function normalizeRelatedCards(value, { keepInvalid = false } = {}) {
  const url = text(value?.url, 1000);
  const link = relatedPlaylistLink(url);
  return {
    url: link?.url || (keepInvalid ? url : ''),
    title: text(value?.title, 140),
    size: own(RELATED_CARD_SIZES, value?.size) ? value.size : DEFAULT_RELATED_CARDS.size,
    align: own(RELATED_CARD_ALIGN, value?.align) ? value.align : DEFAULT_RELATED_CARDS.align,
  };
}

export function playlistCard(value) {
  const settings = normalizeRelatedCards(value);
  const link = relatedPlaylistLink(settings.url);
  if (!link) return null;
  return { ...link, title: settings.title || `${PLAYLIST_PROVIDERS[link.provider]} 플레이리스트` };
}
