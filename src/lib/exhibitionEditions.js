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
  const title = tidy(raw?.exhibitionTitle, 120);
  const exhibitionTitle = key(title) === key(christmas.title) ? christmas.title : title;
  return { exhibitionTitle, exhibitionArtist: canonicalExhibitionArtist(exhibitionTitle, raw?.exhibitionArtist) };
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

export const EXHIBITION_EDITOR_SUGGESTIONS = [christmas.title, 'OBLIQUE'];
export const CHRISTMAS_ARTISTS = [...new Set(legacy.values())];
const artistKey = (name) => name.normalize('NFKC').toLocaleLowerCase().replace(/\s/g, '');
const christmasAliases = new Map([
  ...CHRISTMAS_ARTISTS.map((artist) => [artistKey(artist), artist]),
  ['기주', '김기주'], ['kiju', '김기주'], ['kikichuxx', '김기주'],
  ['neilwheelock', 'Neil'],
]);

export function canonicalExhibitionArtist(exhibitionTitle, rawArtist) {
  const artist = tidy(rawArtist, 80);
  return key(tidy(exhibitionTitle, 120)) === key(christmas.title)
    ? christmasAliases.get(artistKey(artist)) || artist : artist;
}

export function exhibitionEditorOptions(articles = []) {
  const shows = new Map(EXHIBITION_EDITOR_SUGGESTIONS.map((title) => [key(title), { title, artistNames: new Map(title === christmas.title ? CHRISTMAS_ARTISTS.map((name) => [artistKey(name), name]) : []) }]));
  for (const article of articles) {
    const item = exhibitionOf(article);
    if (!item) continue;
    const slug = key(item.title);
    if (!shows.has(slug)) shows.set(slug, { title: item.title, artistNames: new Map() });
    const names = shows.get(slug).artistNames;
    if (item.artist && !names.has(artistKey(item.artist))) names.set(artistKey(item.artist), item.artist);
  }
  return [...shows.values()].map(({ title, artistNames }) => ({ title, artists: [...artistNames.values()] }));
}

export function exhibitionTaskRows(title, published, drafts) {
  const places = exhibitionEditorOptions([...published, ...drafts]);
  const show = places.find((item) => key(item.title) === key(title));
  if (!show) return [];
  const lookup = (items, name, category) => items.filter((article) => {
    const item = exhibitionOf(article);
    return item && key(item.title) === key(title) && artistKey(item.artist) === artistKey(name) && article.category === category;
  });
  return show.artists.map((artist) => ({
    artist,
    cells: ["CURATOR'S NOTE", 'INTERVIEW'].map((category) => ({
      category,
      published: lookup(published, artist, category),
      drafts: lookup(drafts.filter((draft) => draft.status === 'draft'), artist, category),
    })),
  }));
}

export function exhibitionPublicationHints(article) {
  const { exhibitionTitle, exhibitionArtist } = editionMetadata(article);
  const actual = exhibitionOf(article);
  const legacyHint = /(?:UNFRAME GROUP EXHIBITION|UNFRAME OPEN CALL|All I Want For Christmas Is Art)/i.test(article.subtitle || '');
  const artistFeature = ["CURATOR'S NOTE", 'INTERVIEW'].includes(article.category);
  if (!actual && (exhibitionTitle || exhibitionArtist || legacyHint)) {
    return [{ code: 'missing-exhibition', message: '연결할 전시를 선택해 주세요.' }];
  }
  if (actual && artistFeature && !actual.artist) {
    return [{ code: 'missing-exhibition-artist', message: '작가별 글이라면 전시 참여 작가를 지정해 주세요.' }];
  }
  if (actual?.slug === christmas.slug && actual.artist && !CHRISTMAS_ARTISTS.includes(actual.artist)) {
    return [{ code: 'unmatched-exhibition-artist', message: '선택한 전시의 참여 작가 이름을 한 번 확인해 주세요.' }];
  }
  return [];
}
