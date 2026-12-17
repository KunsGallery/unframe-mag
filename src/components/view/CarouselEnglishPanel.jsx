import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Download, Languages, RefreshCw, Save, Share } from "lucide-react";
import SlideCanvas from "./CarouselSlideCanvas";
import { CLIPPED_LABELS, copyText } from "../../lib/carouselExport";
import { useCarouselExport } from "./useCarouselExport";
import { loadEnglishCarousel, requestCarouselAi, saveEnglishCarousel } from "../../lib/carouselApi";
import { loadGlossary } from "../../lib/articleTranslationApi";
import { formatHashtags, normalizeHashtags } from "../../lib/carouselModel";
import {
  EN_LIMITS,
  applyEnglishTranslation,
  applyGlosses,
  englishSlides,
  englishSourceItems,
  englishTextsByKey,
  fieldKey,
  glossState,
  missingEnglish,
  staleGlossItems,
} from "../../lib/carouselEnglish";

const THUMB_SCALE = 0.2;

// What the English says, put back into Korean for editors who do not read English.
function Gloss({ state, gloss }) {
  if (state === "empty") return null;
  if (state === "none") return <p className="uf-carousel-gloss is-none">아직 뜻 풀이가 없어요. 아래 '뜻 다시 확인'을 눌러 주세요.</p>;
  return (
    <div className={`uf-carousel-gloss${state === "stale" ? " is-stale" : ""}`}>
      {state === "stale" ? <strong>영문을 고친 뒤라 이전 영문의 뜻이에요. '뜻 다시 확인'을 눌러 주세요.</strong> : null}
      <p><span>영문 뜻</span>{gloss.ko}</p>
      {gloss.tone ? <p><span>어조</span>{gloss.tone}</p> : null}
    </div>
  );
}

// glossText is what the explanation is checked against: the field without its fixed magazine line.
function EnglishField({ label, value, onChange, max, rows = 2, source, english, glossKey, glossText, hint }) {
  const state = glossKey ? glossState(english, glossKey, glossText) : "empty";
  return (
    <div className="uf-carousel-en-field">
      <label className="uf-carousel-field">{label}
        <textarea rows={rows} value={value} maxLength={max} lang="en" spellCheck onChange={(event) => onChange(event.target.value)} />
        {hint ? <small>{hint}</small> : null}
      </label>
      {source ? <p className="uf-carousel-en-source"><span>한글 원문</span>{source}</p> : null}
      {glossKey ? <Gloss state={state} gloss={english.glosses[glossKey]} /> : null}
    </div>
  );
}

// English edition of the carousel: same slides, photos and colours as the Korean
// one, English words, and a Korean explanation of each English piece.
export default function CarouselEnglishPanel({ hidden, article, user, korean, koreanDirty, assets, theme, onDirtyChange, onToast }) {
  const editionNo = String(article.editionNo);
  const [status, setStatus] = useState("loading");
  const [english, setEnglish] = useState(null);
  const [hashtagText, setHashtagText] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");
  const [clipped, setClipped] = useState({});

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  useEffect(() => {
    let alive = true;
    loadEnglishCarousel(editionNo).then((saved) => {
      if (!alive) return;
      if (saved) {
        setEnglish(saved);
        setHashtagText(formatHashtags(saved.hashtags));
      }
      setStatus(saved ? "ready" : "empty");
    }).catch(() => { if (alive) { setStatus("empty"); setError("저장된 영문 캐러셀을 불러오지 못했어요."); } });
    return () => { alive = false; };
  }, [editionNo]);

  const reportClipped = useCallback((id, fields) => setClipped((current) =>
    (current[id] || []).join() === fields.join() ? current : { ...current, [id]: fields }), []);

  const slides = useMemo(() => (english ? englishSlides(korean.slides, english) : []), [english, korean.slides]);
  const selectedIndex = Math.max(0, slides.findIndex((slide) => slide.id === selectedId));
  const selected = slides[selectedIndex];
  const sourceSlide = korean.slides.find((slide) => slide.id === selected?.id);
  const hashtags = normalizeHashtags(hashtagText);
  const title = english?.title || article.title || "";
  const { shareReady, exportCarousel } = useCarouselExport({ enabled: !hidden && status === "ready" && !!english, slides, assets, article, color: theme.color, titleSize: theme.titleSize, lang: "en", title });
  const missing = english ? missingEnglish(korean.slides, english) : [];
  const nowByKey = english ? englishTextsByKey(korean.slides, english) : {};
  const stale = english ? staleGlossItems(korean, english, { title: article.title }) : [];
  const clippedList = slides.flatMap((slide, index) => (clipped[slide.id] || []).map((field) => `${index + 1}번 장 ${CLIPPED_LABELS[field]}`));
  const koreanCaption = englishSourceItems({ caption: korean.caption }).find((item) => item.key === "caption")?.ko || "";

  const update = (recipe) => {
    setEnglish((current) => (current ? recipe(current) : current));
    setDirty(true);
  };
  const setText = (slideId, field, value) => update((current) => ({
    ...current,
    texts: { ...current.texts, [slideId]: { heading: "", body: "", ...current.texts[slideId], [field]: value } },
  }));

  const translate = async () => {
    if (busy) return;
    const again = !!english;
    if (!window.confirm(again
      ? "지금 영문을 지우고 한글 캐러셀에서 다시 번역해요. 직접 고친 영문도 사라져요. 약 50~70원이 들어요. 계속할까요?"
      : "한글 캐러셀의 글, 게시글 본문, 해시태그를 영어로 옮기고 뜻 풀이를 붙여요. 약 50~70원이 들어요. 계속할까요?")) return;
    setBusy("translate");
    setError("");
    try {
      const items = englishSourceItems({ title: article.title, slides: korean.slides, caption: korean.caption });
      const glossary = await loadGlossary();
      const data = await requestCarouselAi({ action: "translateEnglish", editionNo, items, hashtags: korean.hashtags, glossary });
      const next = { ...applyEnglishTranslation(korean, data.result), generatedAt: new Date().toISOString(), model: data.model };
      setEnglish(next);
      setHashtagText(formatHashtags(next.hashtags));
      setSelectedId(korean.slides[0]?.id || null);
      setNotice({ mock: data.mock, costKrw: data.costKrw });
      setStatus("ready");
      setDirty(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(null);
    }
  };

  // Explains again only the pieces changed since their last explanation.
  const glossAgain = async () => {
    if (busy || !english || !stale.length) return;
    setBusy("gloss");
    setError("");
    const sent = Object.fromEntries(stale.map((item) => [item.key, item.en]));
    try {
      const glossary = await loadGlossary();
      const data = await requestCarouselAi({ action: "glossEnglish", editionNo, items: stale, glossary });
      // Each explanation is kept against the English that was sent, so a later edit still shows as out of date.
      update((current) => applyGlosses(current, data.result.items, sent));
      setNotice({ mock: data.mock, costKrw: data.costKrw });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!english) return;
    setBusy("save");
    try {
      await saveEnglishCarousel(editionNo, { ...english, hashtags }, user);
      setDirty(false);
      onToast?.("영문 캐러셀을 저장했어요.");
    } catch {
      setError("저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  };

  const exportAll = async (mode) => {
    if (busy) return;
    setBusy("export");
    setError("");
    try {
      const { outcome, count } = await exportCarousel(mode);
      if (outcome === "saved") onToast?.(`영문 ${count}장을 저장했어요.`);
      if (outcome === "saved-instead") onToast?.(`바로 공유하지 못해 영문 ${count}장을 저장했어요. 갤러리에서 올려 주세요.`);
    } catch {
      setError("이미지를 만들지 못했어요. 사진을 불러오지 못한 장이 있으면 한글 탭에서 이미지를 '없음'으로 바꿔 보세요.");
    } finally {
      setBusy(null);
    }
  };


  const captionWithTags = `${english?.caption || ""}${hashtags.length ? `\n\n${formatHashtags(hashtags)}` : ""}`;
  const translateButton = (
    <button type="button" className={english ? undefined : "uf-primary"} disabled={!!busy || koreanDirty} onClick={translate}>
      <Languages size={16} aria-hidden="true" /> {busy === "translate" ? "번역하는 중… (30초~1분)" : english ? "다시 번역 · 약 50~70원" : "영문 캐러셀 만들기 · 약 50~70원"}
    </button>
  );

  return (
    <div className="uf-carousel-en" hidden={hidden}>
      {notice?.mock ? <p className="uf-carousel-banner is-mock" role="status">예시 결과예요. AI 키가 설정되지 않아 AI를 부르지 않았어요.</p> : null}
      {notice && !notice.mock ? <p className="uf-carousel-banner" role="status">AI 사용 약 {notice.costKrw}원</p> : null}
      {error ? <p className="uf-carousel-banner is-error" role="alert">{error}</p> : null}
      {koreanDirty ? <p className="uf-carousel-banner" role="status">한글 캐러셀에 저장하지 않은 수정이 있어요. 한글 탭에서 저장한 뒤 번역할 수 있어요.</p> : null}

      {status === "loading" ? <p className="uf-carousel-empty">불러오는 중…</p> : null}

      {status === "empty" ? (
        <div className="uf-carousel-empty">
          <p>한글 캐러셀의 장 글, 게시글 본문, 해시태그를 영어로 옮겨요.<br />사진, 색, 배치는 한글판을 그대로 쓰고, 영문 옆에 그 영어를 다시 한국어로 옮긴 뜻과 어조를 함께 보여 줘요.</p>
          {translateButton}
        </div>
      ) : null}

      {status === "ready" && english && selected ? (
        <>
          {missing.length ? (
            <p className="uf-carousel-banner is-error" role="status">
              영문이 없는 장이 있어요: {missing.map((id) => `${korean.slides.findIndex((slide) => slide.id === id) + 1}번`).join(", ")}. 다시 번역하거나 직접 써 주세요.
            </p>
          ) : null}
          {clippedList.length ? <p className="uf-carousel-banner is-warn" role="status">글자가 잘리는 곳이 있어요: {clippedList.join(", ")}. 영문을 줄여 주세요.</p> : null}

          <div className="uf-carousel-studio__grid">
            <ol className="uf-carousel-strip" aria-label="영문 장 목록">
              {slides.map((slide, index) => (
                <li key={slide.id} className={slide.id === selected.id ? "is-selected" : undefined}>
                  <button type="button" className="uf-carousel-thumb" aria-pressed={slide.id === selected.id} onClick={() => setSelectedId(slide.id)}>
                    <SlideCanvas slide={slide} index={index} total={slides.length} assets={assets} article={article} color={theme.color} titleSize={theme.titleSize}
                      scale={THUMB_SCALE} label={`영문 ${index + 1}번 장`} lang="en" title={title} onClipped={(fields) => reportClipped(slide.id, fields)} />
                    {clipped[slide.id]?.length ? <span className="uf-carousel-thumb__clip" title={`글자가 잘려요: ${clipped[slide.id].map((field) => CLIPPED_LABELS[field]).join(", ")}`}>잘림</span> : null}
                    {missing.includes(slide.id) ? <span className="uf-carousel-thumb__warn" title="영문이 없어요">!</span> : null}
                  </button>
                </li>
              ))}
            </ol>

            <div className="uf-carousel-stage">
              <SlideCanvas slide={selected} index={selectedIndex} total={slides.length} assets={assets} article={article} color={theme.color} titleSize={theme.titleSize}
                label={`영문 ${selectedIndex + 1}번 장 미리보기`} lang="en" title={title} />
              {!assets.ready ? <span className="uf-share-card__loading">사진과 글꼴을 불러오는 중…</span> : null}
            </div>

            <div className="uf-carousel-editor">
              <p className="uf-carousel-hint">{selectedIndex + 1}번 장 · 사진 위치와 장 순서는 한글 탭에서 바꿔요.</p>
              <EnglishField label="제목" value={selected.heading} max={EN_LIMITS.heading} english={english}
                onChange={(value) => setText(selected.id, "heading", value)}
                source={sourceSlide?.heading} glossKey={fieldKey(selected.id, "heading")} glossText={nowByKey[fieldKey(selected.id, "heading")]} />
              <EnglishField label="본문" rows={4} value={selected.body} max={EN_LIMITS.body} english={english}
                onChange={(value) => setText(selected.id, "body", value)}
                source={sourceSlide?.body} glossKey={fieldKey(selected.id, "body")} glossText={nowByKey[fieldKey(selected.id, "body")]}
                hint={selected.layout === "outro" ? "마지막 장의 매거진 안내 문장은 정해진 영문이에요." : null} />
            </div>
          </div>

          <section className="uf-carousel-post" aria-label="영문 게시글">
            <EnglishField label="기사 제목 (표지·마지막 장에 쓰여요)" value={english.title} max={EN_LIMITS.title} english={english}
              onChange={(value) => update((current) => ({ ...current, title: value }))} source={article.title} glossKey="title" glossText={nowByKey.title} />
            <EnglishField label="게시글 본문" rows={8} value={english.caption} max={EN_LIMITS.caption} english={english}
              onChange={(value) => update((current) => ({ ...current, caption: value }))}
              source={koreanCaption} glossKey="caption" glossText={nowByKey.caption} hint="마지막 줄의 매거진 안내 문장은 정해진 영문이에요." />
            <label className="uf-carousel-field">해시태그 ({hashtags.length})
              <textarea rows={3} value={hashtagText} onChange={(event) => { setHashtagText(event.target.value); setDirty(true); }} onBlur={() => setHashtagText(formatHashtags(hashtags))} />
            </label>
            <div className="uf-carousel-copy">
              <button type="button" onClick={() => copyText(english.caption, onToast, "영문 본문을 복사했어요.")}><Copy size={14} aria-hidden="true" /> 본문 복사</button>
              <button type="button" onClick={() => copyText(formatHashtags(hashtags), onToast, "영문 해시태그를 복사했어요.")}><Copy size={14} aria-hidden="true" /> 해시태그 복사</button>
              <button type="button" onClick={() => copyText(captionWithTags, onToast, "영문 본문과 해시태그를 복사했어요.")}><Copy size={14} aria-hidden="true" /> 본문+해시태그 복사</button>
            </div>
          </section>

          <footer>
            {translateButton}
            <button type="button" disabled={!!busy || !stale.length} onClick={glossAgain} title="고친 영문만 다시 한국어 뜻과 어조로 풀어 줘요">
              <RefreshCw size={16} aria-hidden="true" className={busy === "gloss" ? "is-spinning" : undefined} /> {busy === "gloss" ? "뜻 확인하는 중…" : stale.length ? `뜻 다시 확인 (${stale.length}칸) · 약 10~30원` : "뜻 확인 완료"}
            </button>
            <button type="button" disabled={!!busy || !assets.ready} onClick={() => exportAll("download")}><Download size={16} aria-hidden="true" /> PNG 전체 저장</button>
            <button type="button" disabled={!!busy || !shareReady} onClick={() => exportAll("share")} title="인스타그램·카카오톡 등으로 바로 보내요"><Share size={16} aria-hidden="true" /> {shareReady ? "공유" : "공유 준비 중…"}</button>
            <button type="button" className="uf-primary" disabled={!!busy || !dirty} onClick={save}><Save size={16} aria-hidden="true" /> {busy === "save" ? "저장 중…" : dirty ? "영문 저장" : "저장됨"}</button>
          </footer>
        </>
      ) : null}
    </div>
  );
}
