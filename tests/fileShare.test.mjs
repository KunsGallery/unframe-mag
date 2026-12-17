import assert from 'node:assert/strict';
import test from 'node:test';
import { shareFiles, shareName } from '../src/lib/fileShare.js';
import { shareCardFileName } from '../src/lib/shareCard.js';

const file = { name: 'a.jpg', type: 'image/jpeg' };

test('shareFiles hands over only the files, with no title or text', async () => {
  let sent;
  const nav = { canShare: () => true, share: async (data) => { sent = data; } };
  assert.equal(await shareFiles([file], nav), 'shared');
  assert.deepEqual(Object.keys(sent), ['files']);
});

test('shareFiles reports unsupported, cancelled and failed shares', async () => {
  assert.equal(await shareFiles([file], { canShare: () => false, share: async () => {} }), 'unsupported');
  assert.equal(await shareFiles([file], {}), 'unsupported');
  assert.equal(await shareFiles([file], { canShare: () => { throw new Error('x'); } }), 'unsupported');
  const abort = Object.assign(new Error('no'), { name: 'AbortError' });
  assert.equal(await shareFiles([file], { canShare: () => true, share: async () => { throw abort; } }), 'cancelled');
  assert.equal(await shareFiles([file], { canShare: () => true, share: async () => { throw new Error('NotAllowed'); } }), 'failed');
});

test('shared images are JPEG files named like the saved PNG', () => {
  assert.equal(shareName('unframe-7-story.png'), 'unframe-7-story.jpg');
  assert.equal(shareCardFileName({ editionNo: 7, format: 'story' }), 'unframe-7-story.png');
});
