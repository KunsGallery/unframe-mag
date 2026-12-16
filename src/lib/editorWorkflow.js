export async function permitDraftSwitch({ dirty, ask, save, stillDirty, preserve }) {
  if (!dirty()) return true;
  const choice = await ask();
  if (choice === 'discard') {
    preserve(); // Keep the per-document recovery, not a silent deletion.
    return true;
  }
  if (choice !== 'save') return false;
  return (await save()) === true && !stillDirty();
}

export const REVIEW_READY = 'ready';
export function draftReviewState(previous, payload, next) {
  if (next === true) return REVIEW_READY;
  if (next === false || previous.status !== 'draft' || previous.editorialReviewState !== REVIEW_READY) return 'draft';
  // Keeping a ready flag on an unchanged save is fine. Any later edit needs review again.
  const comparable = Object.keys(payload).filter((field) => field !== 'editToken');
  const equal = (a, b) => stable(a) === stable(b);
  return comparable.every((field) => equal(previous[field], payload[field])) ? REVIEW_READY : 'draft';
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
