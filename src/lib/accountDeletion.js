// src/lib/accountDeletion.js
import {
  collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, where, writeBatch,
} from "firebase/firestore";

const BATCH = 200;

// Everything a reader keeps under users/{uid}, besides users/{uid}/private.
export const USER_COLLECTIONS = ["events", "daily", "xpFlags", "saved", "stickers", "achievements", "followers"];

// While this record exists the account can only be deleted: firestore.rules lets its
// owner delete their data and refuses anything new, even from another open tab.
export function deletionRef(db, uid) {
  return doc(db, "users", uid, "private", "deletion");
}

export async function deletionStarted(db, uid) {
  return (await getDoc(deletionRef(db, uid))).exists();
}

async function deleteRefs(db, refs) {
  for (let i = 0; i < refs.length; i += BATCH) {
    const batch = writeBatch(db);
    refs.slice(i, i + BATCH).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

async function deleteMatching(db, source) {
  for (;;) {
    const snap = await getDocs(query(source, limit(BATCH)));
    if (snap.empty) return;
    await deleteRefs(db, snap.docs.map((d) => d.ref));
  }
}

// Deletes every record that carries this member's id. Safe to run again after an
// interruption. Totals (likes, saves, votes) stay: they do not say who was counted.
export async function deleteAccountData(db, uid) {
  const profileRef = doc(db, "users", uid);

  if (!(await deletionStarted(db, uid))) {
    // Only staff can remove an uploaded photo from Cloudinary, so its address is kept for them.
    const photoURL = (await getDoc(profileRef)).data()?.photoURL;
    const uploaded = typeof photoURL === "string" && photoURL.startsWith("https://res.cloudinary.com/");
    await setDoc(deletionRef(db, uid), { startedAt: serverTimestamp(), ...(uploaded ? { photoURL } : {}) });
  }

  // Likes and votes are stored under the article or poll, with the member id as their name.
  const [articles, polls, following] = await Promise.all([
    getDocs(collection(db, "articleSummaries")),
    getDocs(collection(db, "polls")),
    getDocs(collection(db, "users", uid, "followingEditors")),
  ]);

  await Promise.all([
    deleteMatching(db, query(collection(db, "comments"), where("authorUid", "==", uid))),
    deleteRefs(db, articles.docs.map((d) => doc(db, "articles", d.id, "likes", uid))),
    deleteRefs(db, polls.docs.map((d) => doc(db, "polls", d.id, "votes", uid))),
    deleteRefs(db, following.docs.flatMap((d) => [doc(db, "users", d.id, "followers", uid), d.ref])),
    ...USER_COLLECTIONS.map((name) => deleteMatching(db, collection(db, "users", uid, name))),
  ]);

  // The profile goes last, so a member who stopped halfway can still open My page and finish.
  await deleteRefs(db, [
    doc(db, "users", uid, "private", "contact"),
    doc(db, "users", uid, "private", "activity"),
    profileRef,
  ]);
}

export function clearAccountStorage(storage, uid) {
  try {
    Object.keys(storage).filter((key) => key.startsWith("uf_comment_") && key.includes(`_${uid}_`)).forEach((key) => storage.removeItem(key));
  } catch {
    // Storage can be blocked; nothing else depends on it.
  }
}
