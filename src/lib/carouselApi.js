import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { normalizeBackground } from "./carouselModel";
import { auth, db } from "../firebase/config";
import { normalizeTheme } from "./carouselTheme";
import { englishCarouselId, normalizeEnglishCarousel } from "./carouselEnglish";

const carouselRef = (editionNo) => doc(db, "instagramCarousels", String(editionNo));

export async function loadCarousel(editionNo) {
  const snapshot = await getDoc(carouselRef(editionNo));
  return snapshot.exists() ? snapshot.data() : null;
}

export function saveCarousel(editionNo, carousel, user) {
  return setDoc(carouselRef(editionNo), {
    editionNo: String(editionNo),
    version: 1,
    slides: carousel.slides.map(({ id, layout, heading, body, imageIndex, background }) => ({
      id, layout, heading, body, imageIndex: imageIndex ?? null, background: normalizeBackground(background),
    })),
    caption: carousel.caption || "",
    hashtags: carousel.hashtags || [],
    generatedAt: carousel.generatedAt || null,
    model: carousel.model || null,
    options: carousel.options || null,
    theme: normalizeTheme(carousel.theme),
    updatedAt: serverTimestamp(),
    updatedBy: user?.email || "",
  });
}

// The English edition sits beside the Korean one ("020-en"), under the same admin-only rule.
const englishRef = (editionNo) => doc(db, "instagramCarousels", englishCarouselId(String(editionNo)));

export async function loadEnglishCarousel(editionNo) {
  const snapshot = await getDoc(englishRef(editionNo));
  return snapshot.exists() ? normalizeEnglishCarousel(snapshot.data()) : null;
}

export function saveEnglishCarousel(editionNo, english, user) {
  const clean = normalizeEnglishCarousel(english);
  return setDoc(englishRef(editionNo), {
    editionNo: String(editionNo),
    lang: "en",
    version: 1,
    title: clean.title,
    texts: clean.texts,
    caption: clean.caption,
    hashtags: clean.hashtags,
    glosses: clean.glosses,
    generatedAt: clean.generatedAt,
    model: clean.model,
    updatedAt: serverTimestamp(),
    updatedBy: user?.email || "",
  });
}

const MESSAGES = {
  "daily-limit": "오늘 AI 사용 한도에 도달했어요. 내일 다시 시도해 주세요.",
  forbidden: "관리자만 쓸 수 있어요.",
  unauthorized: "로그인이 만료됐어요. 다시 로그인해 주세요.",
  "article-not-found": "발행된 기사를 찾지 못했어요.",
  "ai-refused": "AI가 이 요청을 처리하지 않았어요. 문구를 직접 고쳐 주세요.",
  "ai-timeout": "AI 응답이 1분 안에 오지 않아 멈췄어요. 다시 시도해 주세요. 자주 그러면 운영 문서의 모델 변경을 참고해 주세요.",
};
const FALLBACK = "AI가 응답하지 못했어요. 잠시 뒤 다시 시도해 주세요.";

// The only network call that costs money. Editing never goes through here.
export async function requestCarouselAi(body) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error(MESSAGES.unauthorized);
  let response;
  try {
    response = await fetch("/api/instagram-carousel", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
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
