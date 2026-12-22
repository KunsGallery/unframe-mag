import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const legal = JSON.parse(await readFile(new URL('../src/data/legal.json', import.meta.url), 'utf8'));

test('legal pages have no draft placeholders and share one effective date', () => {
  const dates = Object.values(legal).map((doc) => {
    const text = JSON.stringify(doc);
    assert.doesNotMatch(text, /[【】]|초안|게시 전에/);
    return text.match(/(\d{4}년 \d+월 \d+일)부터 (?:적용|시행)/)?.[1];
  });
  assert.ok(dates[0]);
  assert.equal(new Set(dates).size, 1);
});

test('legal sections are numbered in order and none is empty', () => {
  legal.privacy.sections.forEach(({ title }, i) => assert.ok(title.startsWith(`${i + 1}. `), title));
  legal.terms.sections.slice(0, -1).forEach(({ title }, i) => assert.ok(title.startsWith(`제${i + 1}조 `), title));
  for (const { sections } of Object.values(legal)) {
    for (const { title, blocks } of sections) {
      assert.ok(blocks.length, title);
      for (const { table } of blocks) if (table) assert.ok(table.every((row) => row.length === table[0].length), title);
    }
  }
});
