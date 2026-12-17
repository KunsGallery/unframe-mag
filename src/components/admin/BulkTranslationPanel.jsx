import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase/config";
import { createEditorConfig } from "../../tiptap/editorConfig";
import { translationState } from "../../lib/articleTranslation";
import { loadGlossary, loadTranslation, saveTranslation } from "../../lib/articleTranslationApi";
import { estimateTranslationKrw, runArticleTranslation } from "../../lib/translationRunner";

async function loadRows() {
  const snap = await getDocs(query(collection(db, "articles"), where("status", "==", "published")));
  const articles = snap.docs.map((entry) => ({ id: entry.id, ...entry.data() }))
    .sort((a, b) => (b.sortIndex || 0) - (a.sortIndex || 0));
  const translations = await Promise.all(articles.map((article) => loadTranslation(article.id)));
  return articles.map((article, index) => ({ article, state: translationState(translations[index], article) }));
}

const LABELS = { none: "영문판 없음", draft: "초안", published: "공개 중", stale: "원문 바뀜" };

// Admin list of English editions, with one button that makes drafts for every
// published article that has none. Drafts stay hidden until staff publish them.
export default function BulkTranslationPanel({ user, onToast }) {
  const [rows, setRows] = useState(null);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const editor = useEditor(createEditorConfig({ onUploadImage: async () => null, onToast }));

  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let alive = true;
    loadRows().then((next) => { if (alive) setRows(next); }).catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [refresh]);


  const missing = (rows || []).filter((row) => row.state === "none");
  const estimate = missing.reduce((sum, row) => sum + estimateTranslationKrw(row.article), 0);

  const runAll = async () => {
    if (!editor || running || !missing.length) return;
    if (!window.confirm(`영문판이 없는 글 ${missing.length}편을 번역해 초안으로 저장할까요? 예상 비용은 약 ${estimate.toLocaleString()}원이에요. 독자에게는 직원이 '영문 공개'를 누른 글만 보여요.`)) return;
    setRunning(true);
    const glossary = await loadGlossary();
    let done = 0;
    let cost = 0;
    const failed = [];
    for (const { article } of missing) {
      setStatus(`${done + failed.length + 1}/${missing.length} · #${article.editionNo} ${article.title || ""} 번역 중…`);
      try {
        const result = await runArticleTranslation({ editor, article, glossary });
        await saveTranslation(article.id, { article, meta: result.meta, contentHTML: result.contentHTML, status: "draft", model: result.mock ? "mock" : "ai", costKrw: result.costKrw }, user);
        cost += result.costKrw;
        done += 1;
      } catch (error) {
        failed.push(`#${article.editionNo} (${error.message})`);
        // A daily limit stops the run; other errors skip to the next article.
        if (/한도/.test(error.message)) break;
      }
    }
    setStatus(`${done}편 번역 완료 · AI 사용 약 ${cost}원${failed.length ? ` · 실패: ${failed.join(", ")}` : ""}. 각 글의 영문판을 검토하고 공개해 주세요.`);
    setRunning(false);
    setRefresh((n) => n + 1);
  };

  return (
    <section className="mt-12 border-t border-[var(--uf-border)] pt-8" aria-label="영문판">
      <h2 className="text-2xl font-black italic uppercase">English Editions</h2>
      {/* The editor that rebuilds each article; mounted so its blocks render. */}
      <div hidden aria-hidden="true"><EditorContent editor={editor} /></div>
      <p className="mt-2 text-sm opacity-70">영문판은 초안으로 만들어지고, 각 글의 영문판 화면에서 검토 후 '영문 공개'를 눌러야 독자에게 보여요.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={running || !rows || !missing.length} onClick={runAll}
          className="px-5 py-3 rounded-2xl bg-[#004aad] text-white font-bold text-sm disabled:opacity-50">
          {running ? "번역 중…" : `영문판 없는 글 모두 번역 (${missing.length}편 · 약 ${estimate.toLocaleString()}원)`}
        </button>
        {status ? <span className="text-sm" role="status">{status}</span> : null}
      </div>
      {rows === null ? <p className="mt-4 text-sm opacity-60">불러오는 중…</p> : (
        <ul className="mt-4 grid gap-1 text-sm">
          {rows.map(({ article, state }) => (
            <li key={article.id} className="flex gap-3">
              <span className="w-14 opacity-60">#{article.editionNo}</span>
              <Link className="flex-1 underline-offset-4 hover:underline" to={`/translate/${article.editionNo}`}>{article.title || "(제목 없음)"}</Link>
              <span className={state === "stale" ? "text-red-600" : "opacity-70"}>{LABELS[state]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
