import assert from 'node:assert/strict';
import test from 'node:test';
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { followBlock } from '../src/lib/editorBlockTracking.js';

const schema = new Schema({ nodes: {
  doc: { content: 'block+' }, text: { group: 'inline' },
  paragraph: { group: 'block', content: 'inline*' },
  ufImage: { group: 'block', atom: true, attrs: { src: { default: '' }, caption: { default: '' } } },
} });
const paragraph = (text) => schema.node('paragraph', {}, text ? schema.text(text) : []);
const image = (src, caption = '') => schema.node('ufImage', { src, caption });
const state = (nodes) => EditorState.create({ doc: schema.node('doc', {}, nodes) });
const posOf = (doc, src) => { let found = null; doc.descendants((node, pos) => { if (node.attrs?.src === src) found = pos; }); return found; };

test('a caption edit keeps the same image as the target', () => {
  const before = state([paragraph('A'), image('a.jpg'), paragraph('B')]);
  const pos = posOf(before.doc, 'a.jpg');
  const tr = before.tr.setNodeMarkup(pos, undefined, { src: 'a.jpg', caption: '캡션' });
  const result = followBlock(tr.mapping, tr.doc, { pos, node: before.doc.nodeAt(pos) });
  assert.equal(result.pos, pos);
  assert.equal(result.node.attrs.caption, '캡션');
});

test('text typed above the image moves the target with it', () => {
  const before = state([paragraph('A'), image('a.jpg')]);
  const pos = posOf(before.doc, 'a.jpg');
  const tr = before.tr.insertText('추가', 2);
  const result = followBlock(tr.mapping, tr.doc, { pos, node: before.doc.nodeAt(pos) });
  assert.equal(result.pos, pos + 2);
  assert.equal(result.node.attrs.src, 'a.jpg');
});

test('deleting the image drops the target, even when another image takes its place', () => {
  const before = state([paragraph('A'), image('a.jpg'), image('b.jpg')]);
  const pos = posOf(before.doc, 'a.jpg');
  const node = before.doc.nodeAt(pos);
  const tr = before.tr.delete(pos, pos + node.nodeSize);
  assert.equal(followBlock(tr.mapping, tr.doc, { pos, node }), null);
});

test('replacing the image with a paragraph drops the target', () => {
  const before = state([paragraph('A'), image('a.jpg'), paragraph('B')]);
  const pos = posOf(before.doc, 'a.jpg');
  const node = before.doc.nodeAt(pos);
  const tr = before.tr.replaceWith(pos, pos + node.nodeSize, paragraph('C'));
  assert.equal(followBlock(tr.mapping, tr.doc, { pos, node }), null);
});
