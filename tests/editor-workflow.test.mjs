import test from 'node:test';
import assert from 'node:assert/strict';
import { draftReviewState, permitDraftSwitch } from '../src/lib/editorWorkflow.js';
import { exhibitionTaskRows, editionMetadata } from '../src/lib/exhibitionEditions.js';
import { publicationChecks } from '../src/lib/publicationChecks.js';

test('draft switch only proceeds after verified save, and cannot lose a concurrent edit', async () => {
  const calls = [];
  const options = (answer, result, stillDirty) => ({
    dirty: () => true, ask: async () => answer,
    save: async () => { calls.push('save'); return result; },
    stillDirty: () => stillDirty,
    preserve: () => calls.push('recover'),
  });
  assert.equal(await permitDraftSwitch(options(false,true,false)), false);
  assert.deepEqual(calls, []);
  assert.equal(await permitDraftSwitch(options('save',false,false)), false);
  assert.equal(await permitDraftSwitch(options('save',true,true)), false);
  assert.equal(await permitDraftSwitch(options('save',true,false)), true);
  assert.equal(await permitDraftSwitch(options('discard',false,true)), true);
  assert.deepEqual(calls, ['save','save','save','recover']);
  const clean = { ...options('cancel', false, true), dirty: () => false };
  assert.equal(await permitDraftSwitch(clean), true);
});

test('review readiness survives a no-op save but not a later edit or explicit reset', () => {
  const prev = { status: 'draft', editorialReviewState: 'ready', title: 'A', tags: ['B'], headingStyle: { z:1, a:2 }, editToken: 'old' };
  const payload = { title:'A', tags:['B'], headingStyle:{ a:2, z:1 }, editToken:'new' };
  assert.equal(draftReviewState(prev, payload), 'ready');
  assert.equal(draftReviewState(prev, { ...payload, tags:['C'] }), 'draft');
  assert.equal(draftReviewState(prev, payload, false), 'draft');
  assert.equal(draftReviewState({ ...prev, status:'published' }, payload), 'draft');
  assert.equal(draftReviewState(prev, { ...payload, title:'C' }, true), 'ready');
});

const show = 'All I Want For Christmas Is Art';
const body = { type:'doc', content:[{ type:'paragraph', content:[{ type:'text', text:'Body' }] }] };
test('workboard has seven canonical artist rows and groups aliases without conflating publication and readiness', () => {
  const post = { editionNo:'013', subtitle:show, category:"CURATOR'S NOTE" };
  const draft = { id:'draft', status:'draft', exhibitionTitle:show, exhibitionArtist:'기주', category:'INTERVIEW', editorialReviewState:'ready' };
  const unrelated = { ...draft, id:'removed', status:'published' };
  const rows = exhibitionTaskRows(show,[post],[draft,unrelated]);
  assert.equal(rows.length,7);
  const kiju = rows.find(x=>x.artist==='김기주');
  assert.deepEqual(kiju.cells.map(x=>[x.published.length,x.drafts.length]),[[1,0],[0,1]]);
  assert.equal(kiju.cells[1].drafts[0].editorialReviewState,'ready');
  assert.equal(editionMetadata({ exhibitionTitle:'임의 전시', exhibitionArtist:'기주' }).exhibitionArtist,'기주');
});

test('only relevant tagged articles get non-blocking exhibition checks', () => {
  const issues = (fields) => publicationChecks({ title:'Entry', excerpt:'Summary', cover:'/cover.jpg', content:body, ...fields }).issues;
  assert.deepEqual(issues({ category:'ESSAY' }),[]);
  assert.equal(issues({ category:'INTERVIEW', exhibitionTitle:show })[0].code,'missing-exhibition-artist');
  assert.equal(issues({ category:'INTERVIEW', exhibitionTitle:show, exhibitionArtist:'새 이름' })[0].severity,'warning');
  assert.deepEqual(issues({ category:'INTERVIEW', exhibitionTitle:show, exhibitionArtist:'기주' }),[]);
  assert.deepEqual(issues({ category:"CURATOR'S NOTE",editionNo:'013',subtitle:show }),[]);
  assert.equal(issues({ category:'INTERVIEW',exhibitionArtist:'이름' })[0].code,'missing-exhibition');
});
