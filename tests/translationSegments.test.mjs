import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTranslations, collectSegments, decodeInline, encodeInline } from '../src/lib/translationSegments.js';

const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '빛의 정원' }] },
    { type: 'paragraph', content: [
      { type: 'text', text: '작가는 ' },
      { type: 'text', marks: [{ type: 'bold' }], text: '정원' },
      { type: 'text', text: '을 그린다' },
      { type: 'ufFootnote', attrs: { note: '2026년 작품' } },
      { type: 'text', text: ' 그리고 <빛>.' },
    ] },
    { type: 'ufImage', attrs: { src: 'a.jpg', alt: '설치 전경', caption: '전시 전경' } },
    { type: 'gallery', attrs: { images: [{ src: 'b.jpg', caption: '첫 작품', alt: '' }, { src: 'c.jpg', caption: '' }] } },
    { type: 'ufPoll', attrs: { pollKey: 'k', question: '어느 작품?', options: [{ id: 'a', text: '정원' }, { id: 'b', text: '건물' }] } },
    { type: 'ufCallout', attrs: { label: 'NOTE' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: '메모' }] }] },
    { type: 'codeBlock', content: [{ type: 'text', text: 'const 코드 = 1' }] },
    { type: 'paragraph' },
  ],
};

test('collectSegments lists block text with inline tags and translatable attributes, in order', () => {
  const { segments } = collectSegments(doc);
  assert.deepEqual(segments.map((s) => s.text), [
    '빛의 정원',
    '작가는 <t0>정원</t0>을 그린다<x0/> 그리고 &lt;빛&gt;.',
    '2026년 작품',
    '설치 전경',
    '전시 전경',
    '첫 작품',
    '어느 작품?',
    '정원',
    '건물',
    'NOTE',
    '메모',
  ]);
  assert.equal(new Set(segments.map((s) => s.id)).size, segments.length);
});

test('applyTranslations rebuilds the same structure with translated text, marks and atoms', () => {
  const { segments } = collectSegments(doc);
  const english = ['Garden of Light', 'The artist paints <t0>gardens</t0><x0/> and &lt;light&gt;.', '2026 work', 'Installation view', 'Exhibition view', 'First work', 'Which work?', 'Garden', 'Building', 'NOTE', 'Memo'];
  const map = Object.fromEntries(segments.map((s, i) => [s.id, english[i]]));
  const { doc: out, problems } = applyTranslations(doc, map);
  assert.deepEqual(problems, []);
  assert.equal(out.content[0].content[0].text, 'Garden of Light');
  assert.deepEqual(out.content[1].content, [
    { type: 'text', text: 'The artist paints ' },
    { type: 'text', marks: [{ type: 'bold' }], text: 'gardens' },
    { type: 'ufFootnote', attrs: { note: '2026 work' } },
    { type: 'text', text: ' and <light>.' },
  ]);
  assert.deepEqual(out.content[2].attrs, { src: 'a.jpg', alt: 'Installation view', caption: 'Exhibition view' });
  assert.deepEqual(out.content[3].attrs.images, [{ src: 'b.jpg', caption: 'First work', alt: '' }, { src: 'c.jpg', caption: '' }]);
  assert.deepEqual(out.content[4].attrs.options, [{ id: 'a', text: 'Garden' }, { id: 'b', text: 'Building' }]);
  assert.equal(out.content[6].content[0].text, 'const 코드 = 1');
  assert.equal(doc.content[0].content[0].text, '빛의 정원', 'input is not changed');
});

test('a dropped inline atom is kept at the end and reported; a missing translation keeps the Korean', () => {
  const { segments } = collectSegments(doc);
  const map = { [segments[1].id]: 'The artist paints gardens.' };
  const { doc: out, problems } = applyTranslations(doc, map);
  assert.equal(out.content[0].content[0].text, '빛의 정원');
  assert.equal(out.content[1].content.at(-1).type, 'ufFootnote');
  assert.ok(problems.some((p) => p.id === segments[1].id && p.kind === 'atom-restored'));
  assert.ok(problems.some((p) => p.kind === 'missing'));
});

test('encodeInline and decodeInline round-trip', () => {
  const nodes = doc.content[1].content;
  const { text, marks, atoms } = encodeInline(nodes);
  assert.deepEqual(decodeInline(text, { marks, atoms }).nodes, nodes);
});

test('music and podcast embeds and parallax images give their captions to the translator', () => {
  const embeds = { type: 'doc', content: [
    { type: 'ufPlaylist', attrs: { url: 'u', caption: '글자에 이는 바람' } },
    { type: 'ufPodcast', attrs: { url: 'p', caption: '인터뷰 녹음' } },
    { type: 'parallaxImage', attrs: { src: 's', alt: '', caption: '전경' } },
  ] };
  assert.deepEqual(collectSegments(embeds).segments.map((s) => s.text), ['글자에 이는 바람', '인터뷰 녹음', '전경']);
});
