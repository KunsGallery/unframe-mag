import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase/config";
import { META_FIELDS, sourceHash } from "./articleTranslation";

// English edition of a published article: articles/{id}/translations/en.
// Readers may read it only once staff publish it.
const translationRef = (articleId) => doc(db, "articles", String(articleId), "translations", "en");
// Small public copy of the English card text for archive lists.
const summaryRef = (articleId) => doc(db, "translationSummaries", String(articleId));
const glossaryRef = () => doc(db, "translationSettings", "glossary");

export async function loadTranslation(articleId) {
  try {
    const snapshot = await getDoc(translationRef(articleId));
    return snapshot.exists() ? snapshot.data() : null;
  } catch {
    return null;
  }
}

export function saveTranslation(articleId, { article, meta, contentHTML, status, model, costKrw, keepHash }, user) {
  return setDoc(translationRef(articleId), {
    lang: "en",
    editionNo: String(article.editionNo || ""),
    ...Object.fromEntries(META_FIELDS.map((key) => [key, String(meta?.[key] || "")])),
    contentHTML: String(contentHTML || ""),
    status: status === "published" ? "published" : "draft",
    sourceHash: keepHash || sourceHash(article),
    model: model || null,
    costKrw: Number(costKrw) || 0,
    updatedAt: serverTimestamp(),
    updatedBy: user?.email || "",
  }, { merge: true });
}

export async function setTranslationPublished(articleId, published, { article, meta }) {
  await setDoc(translationRef(articleId), { status: published ? "published" : "draft", updatedAt: serverTimestamp() }, { merge: true });
  if (published) {
    await setDoc(summaryRef(articleId), { editionNo: String(article.editionNo || ""), ...Object.fromEntries(META_FIELDS.map((key) => [key, String(meta?.[key] || "")])), updatedAt: serverTimestamp() });
  } else {
    await deleteDoc(summaryRef(articleId)).catch(() => {});
  }
}

// editionNo → { title, subtitle, excerpt } for every published English edition.
export async function loadTranslationSummaries() {
  try {
    const snapshot = await getDocs(collection(db, "translationSummaries"));
    return Object.fromEntries(snapshot.docs.map((entry) => [entry.data().editionNo, entry.data()]).filter(([key]) => key));
  } catch {
    return {};
  }
}

export async function loadGlossary() {
  try {
    const snapshot = await getDoc(glossaryRef());
    return snapshot.exists() ? String(snapshot.data().text || "") : "";
  } catch {
    return "";
  }
}

export const saveGlossary = (text, user) => setDoc(glossaryRef(), { text: String(text || "").slice(0, 20000), updatedAt: serverTimestamp(), updatedBy: user?.email || "" });

const MESSAGES = {
  "daily-limit": "오늘 번역 한도에 도달했어요. 내일 다시 시도해 주세요.",
  forbidden: "관리자만 번역할 수 있어요.",
  unauthorized: "로그인이 만료됐어요. 다시 로그인해 주세요.",
  "article-not-found": "발행된 기사를 찾지 못했어요.",
  "ai-refused": "AI가 이 부분을 번역하지 않았어요. 직접 번역해 주세요.",
  "ai-timeout": "AI 응답이 1분 안에 오지 않아 멈췄어요. 다시 시도해 주세요.",
  "invalid-request": "번역할 내용이 너무 길거나 비어 있어요.",
};
const FALLBACK = "번역 AI가 응답하지 못했어요. 잠시 뒤 다시 시도해 주세요.";

// The only call that costs money. One chunk of pieces per call.
export async function requestTranslation(editionNo, { segments, glossary }) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error(MESSAGES.unauthorized);
  let response;
  try {
    response = await fetch("/api/article-translate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ editionNo: String(editionNo), segments, glossary }),
      signal: AbortSignal.timeout(70_000),
    });
  } catch {
    throw new Error(FALLBACK);
  }
  let data = {};
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) throw new Error(MESSAGES[data.error] || FALLBACK);
  return data;
}
