import assert from 'node:assert/strict';
import test from 'node:test';
import { nextVisit, visitFieldsOf } from '../src/lib/visitActivity.js';

const today = { dayId: '20261222', yesterday: '20261221' };

test('the first visit starts at one day', () => {
  assert.deepEqual(nextVisit(undefined, today), { isNewDay: true, streakCount: 1, visitDayCount: 1 });
});

test('a second visit on the same day changes nothing', () => {
  assert.deepEqual(nextVisit({ lastVisitDate: '20261222', streakCount: 4, visitDayCount: 9 }, today), { isNewDay: false, streakCount: 4, visitDayCount: 9 });
});

test('consecutive days extend the streak; a gap restarts it', () => {
  assert.deepEqual(nextVisit({ lastVisitDate: '20261221', streakCount: 4, visitDayCount: 9 }, today), { isNewDay: true, streakCount: 5, visitDayCount: 10 });
  assert.deepEqual(nextVisit({ lastVisitDate: '20261201', streakCount: 4, visitDayCount: 9 }, today), { isNewDay: true, streakCount: 1, visitDayCount: 10 });
});

test('only visit fields leave the public profile', () => {
  assert.deepEqual(visitFieldsOf({ nickname: 'A', xp: 3, streakCount: 2, lastVisitDate: '20261221' }), { lastVisitDate: '20261221', streakCount: 2 });
});
