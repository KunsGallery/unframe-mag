import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, getDoc, increment, serverTimestamp, writeBatch } from "firebase/firestore";
import { USER_COLLECTIONS, deleteAccountData } from "../src/lib/accountDeletion.js";
import { runPublicationTransaction } from "../src/lib/publicationTransaction.js";

let environment;
const projectId = "demo-unframe-rules";
const user = (uid, email = `${uid}@example.com`, verified = true) => environment.authenticatedContext(uid, { email, email_verified: verified }).firestore();
const published = { status: "published", authorEmail: "editor@example.com", editionNo: "006", sortIndex: 6, title: "Published", contentHTML: "<p>Body</p>", likes: 0, views: 0 };

before(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  assert.ok(host, "Run this test only against a local Firestore emulator.");
  const [hostname, port] = host.split(":");
  environment = await initializeTestEnvironment({ projectId, firestore: { host: hostname, port: Number(port), rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8") } });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users", "editor"), { role: "editor", nickname: "Editor", nicknameChanged: false, xp: 0 });
    await setDoc(doc(db, "users", "reader"), { role: "user", nickname: "Reader", nicknameChanged: false, xp: 0 });
    await setDoc(doc(db, "articles", "existing"), published);
    await setDoc(doc(db, "counters", "articles"), { lastIndex: 6, articleId: "existing", updatedAt: serverTimestamp() });
  });
});
after(async () => { await environment?.cleanup(); });

test("profile changes cannot add or change privileges, including through nickname changes", async () => {
  const db = user("reader");
  await assertFails(updateDoc(doc(db, "users", "reader"), { role: "editor", updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, "users", "reader"), { nickname: "New", nicknameChanged: true, role: "admin" }));
  await assertFails(updateDoc(doc(db, "users", "reader"), { canWrite: true, updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, "users", "reader"), { photoURL: "https://example.com/profile.webp", updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, "users", "reader"), { nickname: "New", nicknameChanged: true, displayName: "New", name: "New", updatedAt: serverTimestamp() }));
});

test("public article metrics cannot alter editorial identity or jump counts", async () => {
  const db = environment.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, "articles", "existing")));
  await assertSucceeds(updateDoc(doc(db, "articles", "existing"), { views: increment(1) }));
  await assertFails(updateDoc(doc(db, "articles", "existing"), { title: "Overwrite", views: increment(1) }));
  await assertFails(updateDoc(doc(db, "articles", "existing"), { authorEmail: "attacker@example.com", views: increment(1) }));
  await assertFails(updateDoc(doc(db, "articles", "existing"), { likes: increment(100) }));
});

test("concurrent publications allocate unique server-validated editions", async () => {
  const db = user("editor");
  const counter = doc(db, "counters", "articles");
  await Promise.all(["new-a", "new-b"].map((id) => runPublicationTransaction(db, counter, async (transaction, noteCounterRead) => {
    const snap = await transaction.get(counter);
    noteCounterRead(snap.data().lastIndex);
    const next = snap.data().lastIndex + 1;
    transaction.set(counter, { lastIndex: next, articleId: id, updatedAt: serverTimestamp() });
    const article = { ...published, sortIndex: next, editionNo: String(next).padStart(3, "0") };
    transaction.set(doc(db, "articles", id), article);
    transaction.set(doc(db, "articleSummaries", id), { editionNo: article.editionNo, sortIndex: next, title: article.title, readMinutes: 2, updatedAt: serverTimestamp() });
  })));
  assert.equal((await getDoc(doc(db, "articleSummaries", "new-a"))).data().title, "Published");
  const a = (await getDoc(doc(db, "articles", "new-a"))).data();
  const b = (await getDoc(doc(db, "articles", "new-b"))).data();
  assert.deepEqual([a.sortIndex, b.sortIndex].sort(), [7, 8]);
  assert.notEqual(a.editionNo, b.editionNo);
  await assertFails(setDoc(doc(db, "articles", "duplicate"), { ...published, editionNo: "007", sortIndex: 7 }));
  await assertFails(updateDoc(doc(db, "articles", "existing"), { editionNo: "099", sortIndex: 99 }));
});

test("revision commit preserves edition and removes only the editor's own draft", async () => {
  const db = user("editor");
  const draftRef = doc(db, "articles", "revision");
  await assertSucceeds(setDoc(draftRef, { status: "draft", authorEmail: "editor@example.com", sourceArticleId: "existing", title: "Revision" }));
  const batch = writeBatch(db);
  batch.update(doc(db, "articles", "existing"), { title: "Revised", contentHTML: "<p>Revision</p>" });
  batch.delete(draftRef);
  await assertSucceeds(batch.commit());
  await environment.withSecurityRulesDisabled(async (context) => setDoc(doc(context.firestore(), "articles", "other-draft"), { status: "draft", authorEmail: "someone@example.com" }));
  await assertFails(updateDoc(doc(db, "articles", "other-draft"), { title: "Not mine" }));
  await assertFails(deleteDoc(doc(db, "articles", "other-draft")));
});

test("only verified configured administrators may save website links", async () => {
  await assertFails(setDoc(doc(user("reader"), "config", "network"), { newsletterUrl: "https://example.com/signup" }));
  await assertFails(setDoc(doc(user("fake-admin", "gallerykuns@gmail.com", false), "config", "network"), { newsletterUrl: "https://example.com/signup" }));
  await assertSucceeds(setDoc(doc(user("admin", "gallerykuns@gmail.com"), "config", "network"), { newsletterUrl: "https://example.com/signup" }));
});

test("revision history stays private, immutable and bound to the article owner", async () => {
  const db = user('editor');
  const ref = doc(db, 'articles', 'existing', 'history', 'own-version');
  const record = { version: 1, userId: 'editor', ownerEmail: 'editor@example.com', label: '저장', savedAt: Date.now(), createdAt: serverTimestamp(), snapshot: { title: '기록', subtitle: '', category: 'EXHIBITION', cover: '', coverMedium: '', contentHTML: '<p>기록</p>' } };
  await assertSucceeds(setDoc(ref, record));
  await assertSucceeds(getDoc(ref));
  await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), 'articles', 'existing', 'history', 'own-version')));
  await assertFails(getDoc(doc(user('reader'), 'articles', 'existing', 'history', 'own-version')));
  await assertFails(setDoc(doc(db, 'articles', 'existing', 'history', 'wrong-owner'), { ...record, ownerEmail: 'someone@example.com' }));
  await assertFails(setDoc(doc(db, 'articles', 'existing', 'history', 'wrong-actor'), { ...record, userId: 'reader' }));
  await assertFails(updateDoc(ref, { label: 'Overwrite' }));
  await assertSucceeds(getDoc(doc(user('admin', 'gallerykuns@gmail.com'), 'articles', 'existing', 'history', 'own-version')));
  const batch = writeBatch(db);
  batch.set(doc(db, 'articles', 'history-new-draft'), { status: 'draft', authorEmail: 'editor@example.com', title: 'New' });
  batch.set(doc(db, 'articles', 'history-new-draft', 'history', 'first'), record);
  await assertSucceeds(batch.commit());
});

test("public profiles never gain a reader's email; contacts stay private", async () => {
  const db = user("fresh");
  await assertFails(setDoc(doc(db, "users", "fresh"), { nickname: "Fresh", nicknameChanged: false, role: "user", email: "fresh@example.com" }));
  await assertSucceeds(setDoc(doc(db, "users", "fresh"), { nickname: "Fresh", nicknameChanged: false, role: "user" }));
  await assertFails(updateDoc(doc(db, "users", "fresh"), { email: "fresh@example.com", updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(user("editor", "editor@example.com"), "users", "editor"), { email: "editor@example.com", updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(user("editor", "editor@example.com"), "users", "editor"), { email: "other@example.com", updatedAt: serverTimestamp() }));

  const contact = doc(db, "users", "fresh", "private", "contact");
  await assertFails(setDoc(contact, { email: "someone-else@example.com", updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(contact, { email: "fresh@example.com", updatedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(contact));
  await assertFails(getDoc(doc(user("reader"), "users", "fresh", "private", "contact")));
  await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), "users", "fresh", "private", "contact")));
  await assertSucceeds(getDoc(doc(user("admin", "gallerykuns@gmail.com"), "users", "fresh", "private", "contact")));

  await environment.withSecurityRulesDisabled(async (context) => setDoc(doc(context.firestore(), "users", "legacy"), { nickname: "Legacy", nicknameChanged: false, role: "user", email: "legacy@example.com" }));
  await assertSucceeds(updateDoc(doc(user("legacy", "legacy@example.com"), "users", "legacy"), { email: deleteField(), updatedAt: serverTimestamp() }));
});

test("progress fields move in small, consistent steps", async () => {
  const db = user("reader");
  const ref = doc(db, "users", "reader");
  await assertFails(updateDoc(ref, { xp: 999999, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { commentCount: 100, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { xp: 6, level: 50, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { xp: 6, tier: "DIAMOND", updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(ref, { xp: 6, level: 1, tier: "ROOKIE", tierLabel: "Rookie", tierColor: "#9CA3AF", commentCount: 1 }));
  await assertFails(updateDoc(ref, { lastVisitDate: "20261025" }));
  await assertFails(updateDoc(ref, { visitDayCount: 1 }));
  await assertFails(setDoc(doc(db, "users", "reader", "achievements", "comments_100"), { achievementId: "comments_100" }));
  await assertSucceeds(setDoc(doc(db, "users", "reader", "achievements", "ach_first_comment"), { achievementId: "ach_first_comment" }));
});

test("a like moves the counter only with the reader's own like record", async () => {
  const db = user("reader");
  const article = doc(db, "articles", "existing");
  const like = doc(db, "articles", "existing", "likes", "reader");
  await assertFails(updateDoc(article, { likes: increment(1) }));
  await assertFails(updateDoc(doc(environment.unauthenticatedContext().firestore(), "articles", "existing"), { likes: increment(1) }));
  const add = writeBatch(db);
  add.set(like, { createdAt: serverTimestamp() });
  add.update(article, { likes: increment(1) });
  await assertSucceeds(add.commit());
  const again = writeBatch(db);
  again.set(like, { createdAt: serverTimestamp() });
  again.update(article, { likes: increment(1) });
  await assertFails(again.commit());
  const remove = writeBatch(db);
  remove.delete(like);
  remove.update(article, { likes: increment(-1) });
  await assertSucceeds(remove.commit());
});

test("a save moves the counter only with the reader's own saved record", async () => {
  const db = user("reader");
  const article = doc(db, "articles", "existing");
  const saved = doc(db, "users", "reader", "saved", "006");
  await assertFails(updateDoc(article, { saves: increment(1) }));
  const add = writeBatch(db);
  add.set(saved, { editionNo: "006", createdAt: serverTimestamp() });
  add.update(article, { saves: increment(1) });
  await assertSucceeds(add.commit());
  await assertFails(updateDoc(article, { saves: increment(1) }));
  const remove = writeBatch(db);
  remove.delete(saved);
  remove.update(article, { saves: increment(-1) });
  await assertSucceeds(remove.commit());
  // Decrementing without removing the saved record is refused.
  await assertSucceeds(setDoc(saved, { editionNo: "006", createdAt: serverTimestamp() }));
  await assertFails(updateDoc(article, { saves: increment(-1) }));
});

test("comments are bound to their author and never carry an email", async () => {
  const db = user("reader");
  const base = { editionNo: "006", text: "좋아요", nickname: "Reader", author: "Reader", authorUid: "reader", authorIsAdmin: false, createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db, "comments", "ok"), base));
  await assertFails(setDoc(doc(db, "comments", "with-email"), { ...base, authorEmail: "reader@example.com" }));
  await assertFails(setDoc(doc(db, "comments", "spoof"), { ...base, authorUid: "editor" }));
  const { authorUid: _omitted, ...withoutUid } = base;
  await assertFails(setDoc(doc(db, "comments", "no-uid"), withoutUid));
  await assertFails(setDoc(doc(db, "comments", "fake-admin"), { ...base, authorIsAdmin: true }));
});

test("home summaries follow their published article", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "articles", "summary-source"), { ...published, editionNo: "005", sortIndex: 5, title: "Summary source" });
    await setDoc(doc(context.firestore(), "articles", "summary-draft"), { status: "draft", authorEmail: "editor@example.com", title: "Draft" });
  });
  const db = user("editor");
  const summary = { editionNo: "005", sortIndex: 5, title: "Summary source", readMinutes: 2, updatedAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db, "articleSummaries", "summary-source"), summary));
  await assertFails(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, editionNo: "099" }));
  await assertFails(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, title: "Different" }));
  await assertFails(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, contentHTML: "<p>Body</p>" }));
  await assertSucceeds(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, relatedEditionNos: ["001", "002"] }));
  await assertFails(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, relatedEditionNos: Array.from({ length: 13 }, (_, index) => String(index)) }));
  await assertSucceeds(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, tags: ["회화", "단체전"] }));
  await assertFails(setDoc(doc(db, "articleSummaries", "summary-source"), { ...summary, tags: Array.from({ length: 11 }, (_, index) => `t${index}`) }));
  await assertFails(setDoc(doc(db, "articleSummaries", "summary-draft"), { ...summary, title: "Draft" }));
  await assertFails(setDoc(doc(user("reader"), "articleSummaries", "summary-source"), summary));
  await assertSucceeds(getDoc(doc(environment.unauthenticatedContext().firestore(), "articleSummaries", "summary-source")));
});

test("poll votes and daily stats accept only their own fields", async () => {
  const db = user("reader");
  await assertFails(setDoc(doc(db, "polls", "p1", "votes", "reader"), { optionId: "a", uid: "reader", xp: 999, createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "polls", "p1", "votes", "reader"), { optionId: "x".repeat(65), uid: "reader", createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "polls", "p1", "votes", "reader"), { optionId: "a", uid: "editor", createdAt: serverTimestamp() }));
  const day = doc(db, "users", "reader", "daily", "20261025");
  await assertFails(setDoc(day, { views: increment(1), note: "extra" }, { merge: true }));
  await assertSucceeds(setDoc(day, { views: increment(1), updatedAt: serverTimestamp(), bucket: "evening", weekend: true }, { merge: true }));
});

test("visit records are readable only by their owner and admins", async () => {
  await environment.withSecurityRulesDisabled(async (context) => setDoc(doc(context.firestore(), "users", "visitor"), { role: "user", nickname: "Visitor", nicknameChanged: false, xp: 0, visitDayCount: 6 }));
  const db = user("visitor");
  const ref = doc(db, "users", "visitor", "private", "activity");
  const visit = { lastVisitDate: "20261222", streakCount: 1, visitDayCount: 7, lastActiveAt: serverTimestamp(), streakUpdatedAt: serverTimestamp() };
  const badge = doc(db, "users", "visitor", "achievements", "visit_7");
  await assertFails(setDoc(badge, { achievementId: "visit_7" }));
  await assertFails(setDoc(ref, { ...visit, visitDayCount: 8 }));
  await assertFails(setDoc(ref, { ...visit, streakCount: 30 }));
  await assertFails(setDoc(ref, { ...visit, note: "extra" }));
  await assertFails(setDoc(doc(user("reader"), "users", "visitor", "private", "activity"), visit));
  // The first private record continues the count kept on the old public profile.
  const batch = writeBatch(db);
  batch.set(ref, visit);
  batch.set(badge, { achievementId: "visit_7" });
  await assertSucceeds(batch.commit());
  await assertFails(updateDoc(ref, { visitDayCount: 9 }));
  await assertSucceeds(updateDoc(ref, { lastVisitDate: "20261223", streakCount: 2, visitDayCount: 8, lastActiveAt: serverTimestamp() }));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(getDoc(doc(user("admin", "gallerykuns@gmail.com"), "users", "visitor", "private", "activity")));
  await assertFails(getDoc(doc(user("reader"), "users", "visitor", "private", "activity")));
  await assertFails(getDoc(doc(environment.unauthenticatedContext().firestore(), "users", "visitor", "private", "activity")));
  await assertFails(setDoc(doc(user("newcomer"), "users", "newcomer"), { nickname: "New", nicknameChanged: false, role: "user", visitDayCount: 29 }));
});

test("a vote stays private while its option total is public", async () => {
  const castVote = (uid, optionId, counted = optionId, amount = 1) => {
    const db = user(uid);
    const batch = writeBatch(db);
    batch.set(doc(db, "polls", "p2", "votes", uid), { optionId, uid, createdAt: serverTimestamp() });
    batch.set(doc(db, "polls", "p2"), { counts: { [counted]: increment(amount) } }, { merge: true });
    return batch.commit();
  };
  const db = user("reader");
  await assertFails(setDoc(doc(db, "polls", "p2", "votes", "reader"), { optionId: "a", uid: "reader", createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "polls", "p2"), { counts: { a: 1 } }));
  await assertFails(castVote("reader", "a", "b"));
  await assertFails(castVote("reader", "a", "a", 5));
  await assertSucceeds(castVote("reader", "a"));
  await assertFails(castVote("reader", "a"));
  await assertFails(updateDoc(doc(db, "polls", "p2"), { "counts.a": increment(1) }));
  await assertSucceeds(castVote("editor", "b"));
  await assertSucceeds(castVote("visitor", "a"));

  const anonymous = environment.unauthenticatedContext().firestore();
  assert.deepEqual((await getDoc(doc(anonymous, "polls", "p2"))).data().counts, { a: 2, b: 1 });
  await assertSucceeds(getDoc(doc(db, "polls", "p2", "votes", "reader")));
  await assertFails(getDoc(doc(db, "polls", "p2", "votes", "editor")));
  await assertFails(getDocs(collection(db, "polls", "p2", "votes")));
  await assertFails(getDocs(collection(anonymous, "polls", "p2", "votes")));

  const admin = user("admin", "gallerykuns@gmail.com");
  await assertSucceeds(setDoc(doc(admin, "polls", "p2"), { closed: true, updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(castVote("late", "a"));
  assert.deepEqual((await getDoc(doc(anonymous, "polls", "p2"))).data().counts, { a: 2, b: 1 });
});

test("instagram carousels and AI usage are admin-only", async () => {
  const admin = user("admin", "gallerykuns@gmail.com");
  const carousel = { editionNo: "006", slides: [{ id: "a", layout: "cover", heading: "h", body: "b", imageIndex: -1 }], caption: "c", hashtags: ["a"] };
  await assertSucceeds(getDoc(doc(admin, "instagramCarousels", "missing")));
  await assertSucceeds(setDoc(doc(admin, "instagramCarousels", "006"), carousel));
  await assertSucceeds(getDoc(doc(admin, "instagramCarousels", "006")));
  await assertSucceeds(setDoc(doc(admin, "carouselAiUsage", "2026-12-16"), { count: 1 }));
  for (const db of [user("editor"), user("reader"), user("fake-admin", "gallerykuns@gmail.com", false), environment.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, "instagramCarousels", "006")));
    await assertFails(setDoc(doc(db, "instagramCarousels", "006"), carousel));
    await assertFails(getDoc(doc(db, "carouselAiUsage", "2026-12-16")));
    await assertFails(setDoc(doc(db, "carouselAiUsage", "2026-12-16"), { count: 0 }));
  }
});

test("the draft review flag stays private and can be saved through existing author permissions", async () => {
  const owner = user("editor");
  const ready = doc(owner, "articles", "review-ready-qa");
  await assertSucceeds(setDoc(ready, { status:"draft", authorEmail:"editor@example.com", title:"QA review draft", editorialReviewState:"ready" }));
  await assertSucceeds(updateDoc(ready, { editorialReviewState:"draft", title:"QA draft revised" }));
  const signedOut = environment.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(signedOut, "articles", "review-ready-qa")));
  await assertFails(updateDoc(doc(signedOut, "articles", "review-ready-qa"), { editorialReviewState:"ready" }));
  await assertFails(updateDoc(doc(user("reader"), "articles", "review-ready-qa"), { editorialReviewState:"ready" }));
  const summary = await getDoc(doc(signedOut, "articleSummaries", "review-ready-qa"));
  assert.equal(summary.exists(), false);
  assert.equal((await getDoc(ready)).data().status, "draft");
});

test("English editions stay hidden until published, and only staff write them", async () => {
  const reader = user("reader");
  const editor = user("editor", "editor@example.com");
  const anonymous = environment.unauthenticatedContext().firestore();
  const ref = (db) => doc(db, "articles", "existing", "translations", "en");
  await assertSucceeds(getDoc(ref(anonymous)));
  await assertFails(setDoc(ref(reader), { status: "draft", title: "x" }));
  await assertSucceeds(setDoc(ref(editor), { status: "draft", title: "Garden", contentHTML: "<p>Body</p>" }));
  await assertFails(getDoc(ref(anonymous)));
  await assertFails(setDoc(ref(editor), { status: "live" }, { merge: true }));
  await assertFails(setDoc(doc(editor, "articles", "existing", "translations", "fr"), { status: "draft" }));
  await assertSucceeds(setDoc(ref(editor), { status: "published" }, { merge: true }));
  await assertSucceeds(getDoc(ref(anonymous)));
  await assertSucceeds(getDoc(doc(anonymous, "translationSummaries", "existing")));
  await assertFails(setDoc(doc(reader, "translationSummaries", "existing"), { title: "x" }));
  await assertSucceeds(setDoc(doc(editor, "translationSummaries", "existing"), { editionNo: "006", title: "Garden" }));
  await assertFails(getDoc(doc(reader, "translationSettings", "glossary")));
  await assertSucceeds(setDoc(doc(editor, "translationSettings", "glossary"), { text: "정보람 = Jeong Boram" }));
});

const deletionRef = (db, uid) => doc(db, "users", uid, "private", "deletion");
const asOwner = (work) => environment.withSecurityRulesDisabled((context) => work(context.firestore()));

async function seedMember(uid) {
  await asOwner(async (db) => {
    const batch = writeBatch(db);
    batch.set(doc(db, "users", uid), { role: "user", nickname: uid, nicknameChanged: false, xp: 12, photoURL: "https://res.cloudinary.com/demo/image/upload/me.webp" });
    for (const name of USER_COLLECTIONS) batch.set(doc(db, "users", uid, name, "one"), { type: "seed" });
    for (let i = 0; i < 230; i += 1) batch.set(doc(db, "users", uid, "events", `e${i}`), { type: "view" });
    batch.set(doc(db, "users", uid, "private", "contact"), { email: `${uid}@example.com` });
    batch.set(doc(db, "users", uid, "private", "activity"), { visitDayCount: 3, streakCount: 1 });
    batch.set(doc(db, "users", uid, "followingEditors", "editor"), { editorUid: "editor" });
    batch.set(doc(db, "users", "editor", "followers", uid), { fanUid: uid });
    batch.set(doc(db, "comments", `${uid}-comment`), { authorUid: uid, text: "Hello", editionNo: "006" });
    batch.set(doc(db, "polls", "leave"), { counts: { a: 2 } });
    batch.set(doc(db, "polls", "leave", "votes", uid), { optionId: "a", uid });
    for (let i = 0; i < 45; i += 1) batch.set(doc(db, "articleSummaries", `leave-${i}`), { title: "T" });
    batch.set(doc(db, "articles", "leave-3"), { ...published, likes: 2 });
    batch.set(doc(db, "articles", "leave-3", "likes", uid), { createdAt: serverTimestamp() });
    // A like whose article is gone must not block the deletion.
    batch.set(doc(db, "articles", "leave-4", "likes", uid), { createdAt: serverTimestamp() });
    await batch.commit();
  });
}

async function recordsOf(uid) {
  const left = [];
  await asOwner(async (db) => {
    const single = [["users", uid], ["comments", `${uid}-comment`], ["polls", "leave", "votes", uid], ["articles", "leave-3", "likes", uid],
      ["articles", "leave-4", "likes", uid], ["users", "editor", "followers", uid]];
    for (const path of single) if ((await getDoc(doc(db, ...path))).exists()) left.push(path.join("/"));
    for (const name of [...USER_COLLECTIONS, "followingEditors", "private"]) {
      for (const d of (await getDocs(collection(db, "users", uid, name))).docs) left.push(d.ref.path);
    }
  });
  return left;
}

test("a member who leaves removes every record of their own and nobody else's", async () => {
  await seedMember("leaver");
  await seedMember("stayer");
  const before = await recordsOf("stayer");
  assert.equal(before.length, 6 + 230 + USER_COLLECTIONS.length + 1 + 2);
  const db = user("leaver");
  await deleteAccountData(db, "leaver");
  assert.deepEqual(await recordsOf("leaver"), ["users/leaver/private/deletion"]);
  assert.deepEqual(await recordsOf("stayer"), before);
  await asOwner(async (admin) => {
    assert.equal((await getDoc(deletionRef(admin, "leaver"))).data().photoURL, "https://res.cloudinary.com/demo/image/upload/me.webp");
    assert.deepEqual((await getDoc(doc(admin, "polls", "leave"))).data().counts, { a: 2 });
    assert.equal((await getDoc(doc(admin, "articles", "leave-3"))).data().likes, 2);
  });
  // Running it again, for example after the login could not be deleted, is harmless.
  await deleteAccountData(db, "leaver");
});

test("a leaving account cannot be recreated or gain new records from another tab", async () => {
  const db = user("leaver");
  const at = serverTimestamp();
  await assertFails(setDoc(doc(db, "users", "leaver"), { nickname: "Back", nicknameChanged: false, role: "user" }));
  await assertFails(setDoc(doc(db, "users", "leaver", "events", "late"), { type: "view" }));
  await assertFails(setDoc(doc(db, "users", "leaver", "daily", "20261222"), { views: 1 }));
  await assertFails(setDoc(doc(db, "users", "leaver", "saved", "006"), { editionNo: "006" }));
  await assertFails(setDoc(doc(db, "users", "leaver", "xpFlags", "x"), { type: "view" }));
  await assertFails(setDoc(doc(db, "users", "leaver", "stickers", "first_save"), { at }));
  await assertFails(setDoc(doc(db, "users", "leaver", "achievements", "ach_first_visit"), { at }));
  await assertFails(setDoc(doc(db, "users", "leaver", "private", "contact"), { email: "leaver@example.com", updatedAt: at }));
  await assertFails(setDoc(doc(db, "users", "leaver", "private", "activity"), { lastVisitDate: "20261222", visitDayCount: 1, streakCount: 1 }));
  await assertFails(setDoc(doc(db, "users", "leaver", "followingEditors", "editor"), { editorUid: "editor" }));
  await assertFails(setDoc(doc(db, "users", "editor", "followers", "leaver"), { fanUid: "leaver" }));
  await assertFails(setDoc(doc(db, "comments", "late"), { editionNo: "006", text: "x", nickname: "L", author: "L", authorUid: "leaver", createdAt: at }));
  const like = writeBatch(db);
  like.set(doc(db, "articles", "leave-3", "likes", "leaver"), { createdAt: at });
  like.update(doc(db, "articles", "leave-3"), { likes: increment(1) });
  await assertFails(like.commit());
  const vote = writeBatch(db);
  vote.set(doc(db, "polls", "leave", "votes", "leaver"), { optionId: "a", uid: "leaver", createdAt: at });
  vote.set(doc(db, "polls", "leave"), { counts: { a: increment(1) } }, { merge: true });
  await assertFails(vote.commit());
  await assertFails(deleteDoc(deletionRef(db, "leaver")));
});

test("records can be deleted only after leaving starts, by their owner, and never by staff accounts", async () => {
  const db = user("stayer");
  for (const path of [["users", "stayer"], ["users", "stayer", "events", "e1"], ["users", "stayer", "xpFlags", "one"], ["users", "stayer", "stickers", "one"],
    ["users", "stayer", "private", "contact"], ["polls", "leave", "votes", "stayer"], ["articles", "leave-3", "likes", "stayer"]]) {
    await assertFails(deleteDoc(doc(db, ...path)));
  }
  await assertFails(setDoc(deletionRef(user("leaver"), "stayer"), { startedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(user("leaver"), "users", "stayer")));
  await assertFails(setDoc(deletionRef(db, "stayer"), { startedAt: serverTimestamp(), photoURL: "https://evil.example/x" }));
  await assertFails(setDoc(deletionRef(user("editor"), "editor"), { startedAt: serverTimestamp() }));
  await assertFails(setDoc(deletionRef(user("admin", "gallerykuns@gmail.com"), "admin"), { startedAt: serverTimestamp() }));
  await assertFails(getDoc(deletionRef(db, "leaver")));
  await assertSucceeds(getDoc(deletionRef(user("admin", "gallerykuns@gmail.com"), "leaver")));
});
