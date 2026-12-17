import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../firebase/config";
import { createEditorConfig } from "../tiptap/editorConfig";
import { uploadImageWithProgress } from "../lib/uploadWithProgress";
import { isAdminEmail } from "../constants/admin";
import { META_FIELDS, sourceHash, translationState } from "../lib/articleTranslation";
import { loadGlossary, loadTranslation, saveGlossary, saveTranslation, setTranslationPublished } from "../lib/articleTranslationApi";
import { estimateTranslationKrw, runArticleTranslation } from "../lib/translationRunner";

const STATE_LABELS = {
  none: "영문판 없음",
  draft: "영문 초안 · 독자에게 안 보여요",
  published: "영문 공개 중",
  stale: "원문이 바뀌었어요 · 영문판을 다시 번역하거나 직접 고쳐 주세요",
};
const FIELD_LABELS = { title: "영문 제목", subtitle: "영문 부제", excerpt: "영문 요약" };

async function loadPublished(editionNo) {
  const snap = await getDocs(query(collection(db, "articles"), where("editionNo", "==", String(editionNo)), where("status", "==", "published"), limit(1)));
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

// Staff screen for one article's English edition. It is separate from the
// Korean editor so that English text can never be autosaved into a Korean draft.
export default function TranslationEditor({ user, isDarkMode, onToast }) {
  const { editionNo } = useParams();
  const isAdmin = !!user && isAdminEmail(user.email);
  const [article, setArticle] = useState(null);
  const [translation, setTranslation] = useState(null);
  const [meta, setMeta] = useState({ title: "", subtitle: "", excerpt: "" });
  const [glossary, setGlossary] = useState("");
  const [showGlossary, setShowGlossary] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [progress, setProgress] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const config = useMemo(() => ({
    ...createEditorConfig({ onUploadImage: (file, options) => uploadImageWithProgress(file, options), onToast }),
    onUpdate: () => setDirty(true),
  }), [onToast]);
  const editor = useEditor(config);

  useEffect(() => {
    if (!editor) return undefined;
    let alive = true;
    (async () => {
      setLoading(true);
      const found = await loadPublished(editionNo);
      if (!alive) return;
      setArticle(found);
      if (!found) { setLoading(false); return; }
      const [saved, terms] = await Promise.all([loadTranslation(found.id), loadGlossary()]);
      if (!alive) return;
      setTranslation(saved);
      setGlossary(terms);
      setMeta(Object.fromEntries(META_FIELDS.map((key) => [key, saved?.[key] || ""])));
      editor.commands.setContent(saved?.contentHTML || "", { emitUpdate: false });
      setDirty(false);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [editionNo, editor]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const state = translationState(translation, article);

  const translate = async () => {
    if (!article || busy) return;
    if (translation && !window.confirm("지금 영문판을 새 번역으로 바꿀까요? 직접 고친 내용도 사라져요(저장 전까지는 되돌릴 수 있어요).")) return;
    setBusy("translate");
    setError("");
    setNotice("");
    try {
      const result = await runArticleTranslation({ editor, article, glossary, onProgress: (done, total) => setProgress({ done, total }) });
      setMeta(result.meta);
      setDirty(true);
      const missing = result.problems.filter((p) => p.kind === "missing").length;
      setNotice([
        result.mock ? "API 키가 없어 예시 번역([EN])으로 채웠어요." : `번역 완료 · AI 사용 약 ${result.costKrw}원`,
        missing ? `번역되지 않은 ${missing}곳은 한국어로 남아 있어요. 직접 고쳐 주세요.` : "",
        "검토한 뒤 저장해 주세요.",
      ].filter(Boolean).join(" "));
      setTranslation((current) => ({ ...(current || {}), model: result.mock ? "mock" : "ai", costKrw: result.costKrw, pendingHash: sourceHash(article) }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const save = async (status = translation?.status || "draft") => {
    if (!article || !editor) return;
    setBusy("save");
    setError("");
    try {
      // A hand-edited save keeps the hash of the Korean it was made from;
      // only a fresh translation marks it as up to date.
      const keepHash = translation?.pendingHash || translation?.sourceHash || sourceHash(article);
      await saveTranslation(article.id, { article, meta, contentHTML: editor.getHTML(), status, model: translation?.model, costKrw: translation?.costKrw, keepHash }, user);
      if (status === "published") await setTranslationPublished(article.id, true, { article, meta });
      const saved = await loadTranslation(article.id);
      setTranslation(saved);
      setDirty(false);
      onToast?.(status === "published" ? "영문판을 저장하고 공개했어요." : "영문판을 저장했어요.");
    } catch {
      setError("저장하지 못했어요. 권한이나 연결을 확인해 주세요.");
    } finally {
      setBusy(null);
    }
  };

  const unpublish = async () => {
    if (!article) return;
    setBusy("save");
    try {
      await setTranslationPublished(article.id, false, { article, meta });
      setTranslation(await loadTranslation(article.id));
      onToast?.("영문판 공개를 취소했어요. 독자에게는 한국어 원문이 보여요.");
    } catch {
      setError("공개를 취소하지 못했어요.");
    } finally {
      setBusy(null);
    }
  };

  const storeGlossary = async () => {
    try {
      await saveGlossary(glossary, user);
      onToast?.("용어집을 저장했어요. 다음 번역부터 적용돼요.");
    } catch {
      setError("용어집을 저장하지 못했어요.");
    }
  };

  if (!loading && !article) {
    return <div className="max-w-3xl mx-auto px-6 py-24"><p>발행된 기사를 찾지 못했어요.</p><Link to="/" className="underline">홈으로</Link></div>;
  }

  const published = translation?.status === "published";
  const inputClass = `w-full rounded-lg border px-3 py-2 text-sm bg-transparent ${isDarkMode ? "border-zinc-800" : "border-zinc-300"}`;

  return (
    <div className="uf-translation max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <p className="text-[11px] font-black tracking-[0.3em] text-[#004aad]">ENGLISH EDITION · #{editionNo}</p>
      <h1 className="mt-2 text-2xl font-black leading-tight">{article?.title || "불러오는 중…"}</h1>
      <p className="mt-2 text-sm opacity-70">
        <span className="font-semibold">{STATE_LABELS[state]}</span>
        {article ? <> · <Link className="underline" to={`/article/${editionNo}`}>원문 보기</Link></> : null}
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="uf-primary" disabled={!isAdmin || !!busy || loading} onClick={translate}
          title={isAdmin ? undefined : "번역 실행은 관리자만 할 수 있어요."}>
          {busy === "translate"
            ? `번역 중… ${progress ? `${progress.done}/${progress.total}` : ""}`
            : `${translation ? "다시 번역" : "영문판 만들기"} · 약 ${estimateTranslationKrw(article || {})}원`}
        </button>
        <button type="button" disabled={!!busy || loading || !dirty} onClick={() => save()}>{busy === "save" ? "저장 중…" : dirty ? "저장" : "저장됨"}</button>
        {published
          ? <button type="button" disabled={!!busy} onClick={unpublish}>공개 취소</button>
          : <button type="button" disabled={!!busy || loading || (!translation && !dirty)} onClick={() => save("published")}>저장하고 영문 공개</button>}
        <button type="button" aria-expanded={showGlossary} onClick={() => setShowGlossary(!showGlossary)}>용어집</button>
      </div>
      {notice ? <p className="mt-3 text-sm" role="status">{notice}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-600" role="alert">{error}</p> : null}

      {showGlossary ? (
        <section className="mt-5" aria-label="용어집">
          <label className="block text-sm font-semibold">용어집 · 한 줄에 하나씩 "한국어 = English"
            <textarea className={`${inputClass} mt-2 font-mono`} rows={6} value={glossary} onChange={(event) => setGlossary(event.target.value)} placeholder={"정보람 = Jeong Boram\n언프레임 = UNFRAME"} />
          </label>
          <small className="opacity-70">작가·전시·공간 이름을 적어 두면 모든 글에서 같은 영어 표기로 번역해요.</small>
          <div className="mt-2"><button type="button" onClick={storeGlossary}>용어집 저장</button></div>
        </section>
      ) : null}

      <section className="mt-8 grid gap-4" aria-label="영문 제목과 요약">
        {META_FIELDS.map((key) => (
          <label key={key} className="block text-sm font-semibold">{FIELD_LABELS[key]}
            <span className="block text-xs font-normal opacity-60 mt-1">원문: {article?.[key] || "—"}</span>
            {key === "excerpt"
              ? <textarea lang="en" className={`${inputClass} mt-2`} rows={3} value={meta[key]} onChange={(event) => { setMeta({ ...meta, [key]: event.target.value }); setDirty(true); }} />
              : <input lang="en" className={`${inputClass} mt-2`} value={meta[key]} onChange={(event) => { setMeta({ ...meta, [key]: event.target.value }); setDirty(true); }} />}
          </label>
        ))}
      </section>

      <section className="mt-8" aria-label="영문 본문" lang="en">
        <p className="text-sm font-semibold mb-2">영문 본문</p>
        {!loading && !translation && !dirty ? <p className="text-sm opacity-70 mb-3">아직 영문판이 없어요. '영문판 만들기'를 누르면 원문과 같은 구성으로 번역해 채워요.</p> : null}
        <div className={`rounded-xl border p-4 ${isDarkMode ? "border-zinc-800" : "border-zinc-200"}`}>
          <EditorContent editor={editor} />
        </div>
      </section>
    </div>
  );
}
