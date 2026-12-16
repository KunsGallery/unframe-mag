import assert from 'node:assert/strict';
import test from 'node:test';
import { categoryRank } from '../src/lib/categoryPosition.js';

test('categoryRank counts the article and every earlier one in its category', () => {
  assert.deepEqual(categoryRank([5, 12, 30, 41], 30), { rank: 3, total: 4 });
  assert.deepEqual(categoryRank([5], 5), { rank: 1, total: 1 });
  assert.deepEqual(categoryRank(['12', 5, '30'], '30'), { rank: 3, total: 3 });
});

test('categoryRank ignores entries without a usable sortIndex', () => {
  assert.deepEqual(categoryRank([5, null, undefined, 'x', 12], 12), { rank: 2, total: 2 });
});

test('categoryRank gives null when the article cannot be placed', () => {
  assert.equal(categoryRank([5, 12], null), null);
  assert.equal(categoryRank([5, 12], 'abc'), null);
  assert.equal(categoryRank([], 3), null);
  assert.equal(categoryRank([10, 20], 3), null);
});
