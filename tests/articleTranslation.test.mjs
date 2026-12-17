import assert from 'node:assert/strict';
import test from 'node:test';
import { META_FIELDS, chunkSegments, localizeCards, sourceHash, translateArticleDoc, translationState } from '../src/lib/articleTranslation.js';

const article = { title: '빛의 정원', subtitle: '인터뷰', excerpt: '', contentHTML: '<p>본문</p>' };
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '본문 문장' }] }, { type: 'paragraph', content: [{ type: 'text', text: '둘째 문장' }] }] };

test('sourceHash changes when any translated field of the original changes', () => {
  assert.equal(sourceHash(article), sourceHash({ ...article, views: 9 }));
  assert.notEqual(sourceHash(article), sourceHash({ ...article, contentHTML: '<p>본문!</p>' }));
  assert.notEqual(sourceHash(article), sourceHash({ ...article, title: '빛' }));
  assert.deepEqual(META_FIELDS, ['title', 'subtitle', 'excerpt']);
});

test('chunkSegments keeps pieces whole and each chunk under the limit', () => {
  const segments = [{ id: 'a', text: '가'.repeat(30) }, { id: 'b', text: '나'.repeat(30) }, { id: 'c', text: '다'.repeat(80) }];
  assert.deepEqual(chunkSegments(segments, 70).map((chunk) => chunk.map((s) => s.id)), [['a', 'b'], ['c']]);
});

test('translateArticleDoc sends meta and body pieces in chunks, and returns the English edition', async () => {
  const calls = [];
  const request = async ({ segments }) => {
    calls.push(segments.map((s) => s.id));
    return { translations: segments.map(({ id, text }) => ({ id, text: `EN:${text}` })), costKrw: 10 };
  };
  const progress = [];
  const out = await translateArticleDoc({ article, doc, request, maxChars: 8, onProgress: (done, total) => progress.push([done, total]) });
  assert.deepEqual(out.meta, { title: 'EN:빛의 정원', subtitle: 'EN:인터뷰', excerpt: '' });
  assert.equal(out.doc.content[0].content[0].text, 'EN:본문 문장');
  assert.equal(out.costKrw, 10 * calls.length);
  assert.ok(calls.length >= 2);
  assert.deepEqual(progress.at(-1), [calls.length, calls.length]);
  assert.deepEqual(out.problems, []);
});

test('translationState tells staff whether the edition is missing, a draft, published or out of date', () => {
  assert.equal(translationState(null, article), 'none');
  assert.equal(translationState({ status: 'draft', sourceHash: sourceHash(article) }, article), 'draft');
  assert.equal(translationState({ status: 'published', sourceHash: sourceHash(article) }, article), 'published');
  assert.equal(translationState({ status: 'published', sourceHash: 'old' }, article), 'stale');
});

test('localizeCards swaps in English card text only where an English edition exists', () => {
  const items = [{ editionNo: '012', title: '빛', subtitle: '부제', category: 'REVIEW' }, { editionNo: '013', title: '물' }];
  const out = localizeCards(items, { '012': { title: 'Light', subtitle: '', excerpt: 'About light' } });
  assert.deepEqual(out[0], { editionNo: '012', title: 'Light', subtitle: '부제', category: 'REVIEW', excerpt: 'About light', lang: 'en' });
  assert.equal(out[1], items[1]);
});
