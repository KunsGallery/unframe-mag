// One-off move of visit records from public profiles to users/{uid}/private/activity (2026-12).
//   node scripts/private-reader-data.mjs          -> audit only, writes nothing
//   node scripts/private-reader-data.mjs apply    -> applies the changes
// Deploy firestore.rules first. Needs FIREBASE_CLI_AUTH_MODULE (see docs/operations.md).
import { visitFieldsOf } from '../src/lib/visitActivity.js';
import { documentId, fieldsOf, firestore, firestoreApi, listDocuments, patchFields } from './lib/firestoreRest.mjs';

const api = firestoreApi('uarchive-8e437');
const apply = process.argv[2] === 'apply';
const report = { users: 0, publicVisitRecords: 0, copiedToPrivate: 0, alreadyPrivate: 0, removedFromPublic: 0 };

for await (const document of listDocuments(api, 'users')) {
  report.users += 1;
  const uid = documentId(document);
  const visits = visitFieldsOf(fieldsOf(document));
  if (!Object.keys(visits).length) continue;
  report.publicVisitRecords += 1;
  for (const key of ['lastActiveAt', 'streakUpdatedAt']) if (visits[key]) visits[key] = new Date(visits[key]);

  // A reader who already came back has a newer private record; keep that one.
  const existing = await firestore(`${api}/users/${uid}/private/activity`).catch((error) => {
    if (error.code === 'NOT_FOUND') return null;
    throw error;
  });
  report[existing ? 'alreadyPrivate' : 'copiedToPrivate'] += 1;
  if (!apply) continue;
  if (!existing) await patchFields(api, `users/${uid}/private/activity`, visits);
  await patchFields(api, `users/${uid}`, {}, Object.keys(visits));
  report.removedFromPublic += 1;
}

console.log(JSON.stringify({ mode: apply ? 'apply' : 'audit', ...report }, null, 2));
