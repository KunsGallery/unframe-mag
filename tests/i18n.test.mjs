import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { EN } from '../src/i18n/en.js';
import { createLanguageStore, format, resolveLanguage } from '../src/i18n/store.js';

test('resolveLanguage prefers ?lang, then the saved choice, then Korean', () => {
  assert.equal(resolveLanguage({ search: '?lang=en', saved: 'ko' }), 'en');
  assert.equal(resolveLanguage({ search: '?x=1&lang=ko', saved: 'en' }), 'ko');
  assert.equal(resolveLanguage({ search: '?lang=fr', saved: 'en' }), 'en');
  assert.equal(resolveLanguage({ search: '', saved: 'xx' }), 'ko');
  assert.equal(resolveLanguage({}), 'ko');
});

test('the store translates, falls back to Korean, fills {vars}, remembers and notifies', () => {
  const saved = [];
  const store = createLanguageStore({ initial: 'ko', dictionary: { '아카이브': 'Archive', '{n}분 읽기': '{n} min read' }, save: (lang) => saved.push(lang) });
  assert.equal(store.t('아카이브'), '아카이브');
  let calls = 0;
  const off = store.subscribe(() => calls++);
  store.setLang('en');
  assert.equal(store.getLang(), 'en');
  assert.equal(store.t('아카이브'), 'Archive');
  assert.equal(store.t('{n}분 읽기', { n: 3 }), '3 min read');
  assert.equal(store.t('사전에 없는 말'), '사전에 없는 말');
  assert.deepEqual(saved, ['en']);
  assert.equal(calls, 1);
  store.setLang('en');
  assert.equal(calls, 1);
  store.setLang('de');
  assert.equal(store.getLang(), 'en');
  off();
});

test('format leaves unknown placeholders alone', () => {
  assert.equal(format('{a} and {b}', { a: 1 }), '1 and {b}');
});

async function sourceFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...await sourceFiles(path));
    else if (/\.(jsx?|mjs)$/.test(entry.name)) out.push(path);
  }
  return out;
}

test('every t("…") string in the app has an English entry with the same placeholders', async () => {
  const root = fileURLToPath(new URL('../src', import.meta.url));
  const missing = [];
  const badVars = [];
  for (const file of await sourceFiles(root)) {
    const source = await readFile(file, 'utf8');
    for (const [, , text] of source.matchAll(/\bt[k]?\((["'`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
      if (text.includes('${')) continue;
      const key = text.replace(/\\(["'`\\])/g, '$1').replace(/\\n/g, '\n');
      if (!(key in EN)) missing.push(`${file.slice(root.length)}: ${key}`);
      else {
        const vars = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
        if (vars(key) !== vars(EN[key])) badVars.push(key);
      }
    }
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(badVars, []);
  for (const [key, value] of Object.entries(EN)) assert.ok(typeof value === 'string' && value.trim(), key);
});
