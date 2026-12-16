const christmas = {
  slug: 'christmas-2026',
  title: 'All I Want For Christmas Is Art',
  year: '2026',
  description: '한 해를 마무리하며 언프레임에 모인 일곱 작가의 작은 작품들. 작품을 읽는 큐레토리얼 노트와 작업을 돌아보는 작가 인터뷰를 함께 모았습니다.',
  gallery: 'https://main.unframe.kr/exhibition/7a93615e-98e5-4194-87ca-7ee5dab6126d#ex-online',
  ost: 'https://up.unframe.kr/exhibitions/All%20I%20Want%20For%20Christmas%20Is%20Art',
};
const legacy = new Map([
  ['012', '강로사'], ['019', '강로사'],
  ['013', '김기주'], ['024', '김기주'],
  ['014', '문스데반'], ['021', '문스데반'],
  ['015', '이성택'], ['022', '이성택'],
  ['016', '정건우'], ['025', '정건우'],
  ['017', '정보람'], ['020', '정보람'],
  ['018', 'Neil'], ['023', 'Neil'],
]);

const tidy = (value, max) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
const key = (name) => name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

export function editionMetadata(raw) {
  return { exhibitionTitle: tidy(raw?.exhibitionTitle, 120), exhibitionArtist: tidy(raw?.exhibitionArtist, 80) };
}

export function exhibitionOf(article) {
  const { exhibitionTitle, exhibitionArtist } = editionMetadata(article);
  const edition = String(article?.editionNo || '').padStart(3, '0');
  // Older published articles predate metadata; match the verified number AND show in the subtitle.
  const oldArtist = /All I Want For Christmas Is Art/i.test(article?.subtitle || '') ? legacy.get(edition) : null;
  const name = exhibitionTitle || (oldArtist && christmas.title);
  if (!name) return null;
  const slug = key(name);
  if (!slug) return null;
  return key(christmas.title) === slug
    ? { ...christmas, artist: exhibitionArtist || oldArtist || '' }
    : { slug, title: name, artist: exhibitionArtist };
}

export function groupExhibitions(articles) {
  const collections = new Map();
  const byDate = [...articles].sort((a, b) => (Number(a.sortIndex) || 0) - (Number(b.sortIndex) || 0));
  for (const article of byDate) {
    const exhibition = exhibitionOf(article);
    if (!exhibition) continue;
    const { artist, ...edition } = exhibition;
    if (!collections.has(edition.slug)) collections.set(edition.slug, { ...edition, articles: [], artists: new Map(), introductions: [] });
    const group = collections.get(edition.slug);
    group.articles.push(article);
    if (!artist) group.introductions.push(article);
    else {
      if (!group.artists.has(artist)) group.artists.set(artist, []);
      group.artists.get(artist).push(article);
    }
  }
  return [...collections.values()].sort((a, b) => (
    Number(b.articles.at(-1)?.sortIndex || 0) - Number(a.articles.at(-1)?.sortIndex || 0)
  ));
}

export function exhibitionPath(slug) {
  return `/exhibition/${encodeURIComponent(slug)}`;
}
