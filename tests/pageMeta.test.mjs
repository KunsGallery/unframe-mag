import assert from 'node:assert/strict';
import test from 'node:test';
import articleMeta from '../netlify/edge-functions/article-meta.js';
import exhibitionMeta from '../netlify/edge-functions/exhibition-meta.js';

const context = { next: async () => new Response('<head><title>U#</title></head><div id="root"></div>', { headers: { 'content-type': 'text/html' } }) };
const doc = (fields) => [{ document: { fields: Object.fromEntries(Object.entries(fields).map(([key, stringValue]) => [key, { stringValue }])) } }];
const visit = async (handler, path, reply) => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply();
  try { return await handler(new Request(`https://magazine.unframe.kr${path}`), context); } finally { globalThis.fetch = original; }
};
const rows = (value) => () => Response.json(value);
const down = () => { throw new Error('offline'); };

test('published articles are 200 with their own title; missing ones are 404 with the same page', async () => {
  const found = await visit(articleMeta, '/article/007', rows(doc({ editionNo: '007', title: '빛' })));
  assert.equal(found.status, 200);
  assert.match(await found.text(), /<title>빛 \| U#/);
  const missing = await visit(articleMeta, '/article/999', rows([{ readTime: 'x' }]));
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /id="root"/);
  assert.equal(missing.headers.get('cache-control'), 'no-cache');
  assert.equal((await visit(articleMeta, '/article/a%20b', down)).status, 404);
  assert.equal((await visit(articleMeta, '/article/%E0%A4%A', down)).status, 404);
});

test('exhibition pages follow the same rule', async () => {
  const one = rows(doc({ editionNo: '007', title: '빛', exhibitionTitle: 'OBLIQUE' }));
  assert.equal((await visit(exhibitionMeta, '/exhibition/oblique', one)).status, 200);
  assert.equal((await visit(exhibitionMeta, '/exhibition/none', one)).status, 404);
  assert.equal((await visit(exhibitionMeta, '/exhibition/%E0%A4%A', one)).status, 404);
});

test('a failed lookup never marks an existing page as missing', async () => {
  assert.equal((await visit(articleMeta, '/article/007', down)).status, 200);
  assert.equal((await visit(exhibitionMeta, '/exhibition/oblique', down)).status, 200);
  assert.equal((await visit(exhibitionMeta, '/exhibition/oblique', rows([]))).status, 200);
});
