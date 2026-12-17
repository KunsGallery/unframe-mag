import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

// Captions are written by editors in mixed case (names, titles, URLs); the
// page must show them exactly as typed.
test('no caption style changes the letter case editors typed', async () => {
  const dir = new URL('../src/styles/', import.meta.url);
  const offenders = [];
  for (const name of (await readdir(dir)).filter((file) => file.endsWith('.css'))) {
    const css = (await readFile(new URL(name, dir), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/caption/i.test(selector) && /text-transform\s*:\s*(uppercase|lowercase|capitalize)/i.test(body)) offenders.push(`${name}: ${selector.trim()}`);
    }
  }
  assert.deepEqual(offenders, []);
});
