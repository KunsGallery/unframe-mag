// Members who left (src/lib/accountDeletion.js) leave only users/{uid}/private/deletion:
// when it started and, if they had uploaded one, the address of their profile photo.
//   node scripts/account-deletions.mjs                       -> list only, writes nothing
//   node scripts/account-deletions.mjs clear                 -> removes finished records without a photo
//   node scripts/account-deletions.mjs clear photos-removed  -> also those with a photo, once deleted in Cloudinary
// Needs FIREBASE_CLI_AUTH_MODULE (see docs/operations.md).
import { fieldsOf, firestore, firestoreApi } from './lib/firestoreRest.mjs';

const api = firestoreApi('uarchive-8e437');
const clear = process.argv[2] === 'clear';
const photosRemoved = process.argv[3] === 'photos-removed';
// Open tabs of a deleted login can keep writing for up to an hour, so records stay a day.
const DAY = 24 * 60 * 60 * 1000;

const rows = await firestore(`${api}:runQuery`, {
  method: 'POST',
  body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'private', allDescendants: true }] } }),
});

const report = { total: 0, unfinished: 0, waitingADay: 0, cleared: 0, photosToDelete: [] };
for (const { document } of rows) {
  if (!document?.name.endsWith('/private/deletion')) continue;
  report.total += 1;
  const { startedAt, photoURL } = fieldsOf(document);
  const profile = document.name.split('/documents/')[1].replace('/private/deletion', '');
  const finished = await firestore(`${api}/${profile}`).then(() => false, (error) => {
    if (error.code === 'NOT_FOUND') return true;
    throw error;
  });
  if (!finished) { report.unfinished += 1; continue; }
  if (photoURL && !(clear && photosRemoved)) report.photosToDelete.push(photoURL);
  if (Date.now() - new Date(startedAt).getTime() < DAY) { report.waitingADay += 1; continue; }
  if (!clear || (photoURL && !photosRemoved)) continue;
  await firestore(`https://firestore.googleapis.com/v1/${document.name}`, { method: 'DELETE' });
  report.cleared += 1;
}
console.log(JSON.stringify({ mode: clear ? 'clear' : 'list', ...report }, null, 2));
