import test from 'node:test';
import assert from 'node:assert/strict';
import { editionMetadata, exhibitionOf, groupExhibitions, exhibitionPath } from '../src/lib/exhibitionEditions.js';
import { cardProjection } from '../src/lib/publicIndex.js';
import { filterHomeArchive, sortHomeArchive } from '../src/lib/homeEditorial.js';
import { lastReadArticle, rememberArticle } from '../src/lib/recentArticle.js';
import articleIndex from '../netlify/functions/article-index.mjs';

const subtitle = '2026 UNFRAME GROUP EXHIBITION 《All I Want For Christmas Is Art》';
const legacy = Array.from({ length: 14 }, (_, index) => ({ editionNo: String(index + 12).padStart(3, '0'), sortIndex: index + 12, title: `기록 ${index}`, subtitle, category: index < 7 ? "CURATOR'S NOTE" : 'INTERVIEW' }));
test('all 14 confirmed Christmas articles group by seven artists without changing their content or number', () => {
  const copy = structuredClone(legacy);
  const [edition] = groupExhibitions([...legacy].reverse());
  assert.equal(exhibitionPath(edition.slug), '/exhibition/christmas-2026');
  assert.equal(edition.articles.length, 14);
  assert.equal(edition.artists.size, 7);
  assert.deepEqual([...edition.artists.get('김기주')].map((a) => a.editionNo), ['013','024']);
  assert.deepEqual([...edition.artists.get('정건우')].map((a) => a.editionNo), ['016','025']);
  assert.equal(edition.introductions.length, 0);
  assert.deepEqual(legacy, copy);
  assert.equal(exhibitionOf({ editionNo: '012', subtitle: 'Unrelated' }), null);
  assert.equal(exhibitionOf({ editionNo: '099', subtitle }), null);
});

test('editor metadata is bounded and preferred; new typed entries surface without a manual list', () => {
  const info = { exhibitionTitle: '  다음   전시 ', exhibitionArtist: '  작가 A  ' };
  assert.deepEqual(editionMetadata(info), { exhibitionTitle: '다음 전시', exhibitionArtist: '작가 A' });
  assert.equal(editionMetadata({ exhibitionTitle: 'a'.repeat(241) }).exhibitionTitle.length, 120);
  const newArticle = { ...legacy[0], editionNo: '026', sortIndex: 26, ...info };
  const intro = { ...newArticle, editionNo: '027', exhibitionArtist: '' };
  const [edition, christmas] = groupExhibitions([...legacy, newArticle, intro]);
  assert.equal(exhibitionPath(edition.slug), '/exhibition/%EB%8B%A4%EC%9D%8C-%EC%A0%84%EC%8B%9C');
  assert.equal(edition.artists.get('작가 A')[0].editionNo, '026');
  assert.equal(edition.introductions[0].editionNo, '027');
  assert.equal(christmas.articles.length, 14);
  assert.deepEqual(filterHomeArchive([newArticle], "CURATOR'S NOTE", '다음 작가 A'), [newArticle]);
});

test('the public projection excludes the body and contact fields while preserving search and ranking', () => {
  const row = cardProjection({ ...legacy[0], likes: '12', views: '34', readMinutes:'5', author:'Editor P', authorEmail:'unused@example.test',
    contentHTML:'<p>not part of the index</p>', tags:['두 번째 카드'], exhibitionTitle:'다음 전시', exhibitionArtist:'작가 A' });
  assert.equal(row.likes, 12);
  assert.equal(row.views, 34);
  assert.equal(row.readMinutes, 5);
  assert.equal(row.authorEmail, undefined);
  assert.equal(row.contentHTML, undefined);
  assert.deepEqual(filterHomeArchive([row], 'All', '#012 두번째카드'), [row]);
  assert.deepEqual(sortHomeArchive([{ ...row, editionNo: '013', views: 6 }, row], 'views')[0], row);
});

test('the index fetches only published cards and summary read times, with an explicit allow-list and no credentials', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    const query = JSON.parse(request.body).structuredQuery;
    calls.push({ query, headers: request.headers });
    const fields = query.from[0].collectionId === 'articles'
      ? { status: { stringValue: 'published' }, editionNo: { stringValue: '020' }, title: { stringValue: 'Title' }, tags: { arrayValue: { values: [{ stringValue: 'Tag' }] } }, authorEmail: { stringValue: 'hidden@example.test' } }
      : { editionNo: { stringValue: '020' }, readMinutes: { integerValue: '5' } };
    const docs = [{ document: { fields } }];
    if (query.from[0].collectionId === 'articles') docs.push({ document: { fields: { ...fields, editionNo: { stringValue: '099' }, status: { stringValue: 'draft' } } } });
    return Response.json(docs);
  });
  const response = await articleIndex(new Request('https://example.test/api/article-index'));
  assert.equal(response.status, 200);
  assert.equal(calls[0].query.where.fieldFilter.value.stringValue, 'published');
  assert.ok(calls[0].query.select.fields.every(({ fieldPath }) => !['contentHTML','authorEmail'].includes(fieldPath)));
  assert.deepEqual(Object.keys(calls[0].headers), ['Content-Type']);
  assert.deepEqual((await response.json()).articles, [{ editionNo: '020', title: 'Title', tags: ['Tag'], readMinutes: 5 }]);
  assert.equal((await articleIndex(new Request('https://example.test/api/article-index', { method: 'POST' }))).status, 405);
});

test('guest recent article keeps only the validated edition number/title and works without storage', () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key), setItem: (key, value) => store.set(key, value) };
  assert.equal(lastReadArticle(storage), null);
  rememberArticle({ editionNo: '../write', title: 'Invalid' }, storage);
  rememberArticle({ editionNo: '020', title: '제목', contentHTML: 'body', authorEmail: 'a@b.test' }, storage);
  assert.deepEqual(lastReadArticle(storage), { editionNo: '020', title: '제목' });
  assert.doesNotThrow(() => rememberArticle({ editionNo: '020', title: '제목' }, { setItem() { throw Error('denied'); } }));
});
