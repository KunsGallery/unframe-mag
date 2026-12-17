import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Download, Plus, RefreshCw, Save, Share, Sparkles, Trash2 } from "lucide-react";
import CarouselSlideEditor from "./CarouselSlideEditor";
import CarouselColorPicker from "./CarouselColorPicker";
import { normalizeTheme } from "../../lib/carouselTheme";
import { loadCarousel, requestCarouselAi, saveCarousel } from "../../lib/carouselApi";
import { CAROUSEL_SIZE, carouselFileName, drawCarouselSlide, moveBackground, resolveSlideImage } from "../../lib/carouselCanvas";
import {
  CAROUSEL_LIMITS,
  SLIDE_RANGE_LABELS,
  articlePlainText,
  extractArticleImages,
  findBaitPhrases,
  formatHashtags,
  insertSlide,
  moveSlide,
  normalizeCarousel,
  normalizeHashtags,
  normalizeSlide,
  recommendSlideRange,
  removeSlide,
  replaceSlide,
} from "../../lib/carouselModel";
import { getCoverImageUrl, getOptimizedImageUrl } from "../../lib/imageUrl";
import { canvasToBlob, ensureCardFonts, loadCardImage } from "../../lib/shareCard";

const THUMB_SCALE = 0.2;
const DEFAULT_OPTIONS = { slideRange: "auto", cta: "soft" };

// Choices for the next AI run: how many slides, and how hard the last slide points to the magazine.
function GenerateOptions({ options, recommended, onChange, disabled }) {
  return (
    <div className="uf-carousel-options">
      <fieldset disabled={disabled}>
        <legend>장 수</legend>
        <div className="uf-share-card__segment">
          <button type="button" aria-pressed={options.slideRange === "auto"} onClick={() => onChange({ slideRange: "auto" })}>자동 ({SLIDE_RANGE_LABELS[recommended]})</button>
          {Object.entries(SLIDE_RANGE_LABELS).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={options.slideRange === key} onClick={() => onChange({ slideRange: key })}>{label}</button>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>매거진 유도</legend>
        <div className="uf-share-card__segment">
          <button type="button" aria-pressed={options.cta === "soft"} onClick={() => onChange({ cta: "soft" })} title="마지막 장과 본문 끝에 안내 한 줄만">약하게</button>
          <button type="button" aria-pressed={options.cta === "strong"} onClick={() => onChange({ cta: "strong" })} title="전문에만 있는 내용을 한 문장 더 알려 줘요">강하게</button>
        </div>
      </fieldset>
    </div>
  );
}

function SlideCanvas({ slide, index, total, assets, article, color, titleSize, scale = 1, label, onPan }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const image = resolveSlideImage(slide, assets);
  const draggable = !!image && !!onPan;
  const beginDrag = (event) => {
    if (!draggable || !event.isPrimary || event.button !== 0) return;
    const { width, height } = event.currentTarget.getBoundingClientRect();
    if (!width || !height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY, width, height,
      background: slide.background, slideId: slide.id, image,
    };
  };
  const pan = (event) => {
    const start = drag.current;
    if (!draggable || start?.pointerId !== event.pointerId || start.slideId !== slide.id || start.image !== image) return;
    const dx = (event.clientX - start.x) * CAROUSEL_SIZE.width / start.width;
    const dy = (event.clientY - start.y) * CAROUSEL_SIZE.height / start.height;
    onPan(moveBackground(image, start.background, dx, dy));
  };
  const endDrag = (event) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  };
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !assets.ready) return;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawCarouselSlide(ctx, {
      slide, index, total,
      image,
      title: article.title || "",
      category: article.category || "",
      color,
      titleSize,
    });
  }, [slide, index, total, assets.ready, article, image, color, titleSize, scale]);
  return (
    <canvas ref={ref} role="img" aria-label={label}
      width={Math.round(CAROUSEL_SIZE.width * scale)} height={Math.round(CAROUSEL_SIZE.height * scale)}
      className={draggable ? "is-pannable" : undefined}
      onPointerDown={beginDrag} onPointerMove={pan}
      onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
    />
  );
}

const copyText = async (text, onToast, done) => {
  try { await navigator.clipboard.writeText(text); onToast?.(done); } catch { onToast?.("복사하지 못했어요. 직접 선택해 복사해 주세요."); }
};

const download = (file) => {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

// Admin studio: AI plans the carousel once; everything after that is free local editing,
// except "이 장만 다시 쓰기", which sends one slide back to the AI.
export default function CarouselStudio({ article, user, onClose, onToast }) {
  const dialog = useRef(null);
  const heading = useId();
  const editionNo = String(article.editionNo);
  const bodyImages = useMemo(() => extractArticleImages(article.contentHTML), [article.contentHTML]);
  const coverUrl = getCoverImageUrl(article, { width: 400 }) || "";
  const recommendedRange = useMemo(() => recommendSlideRange(articlePlainText(article.contentHTML, Infinity).length), [article.contentHTML]);

  const [status, setStatus] = useState("loading");
  const [carousel, setCarousel] = useState(null);
  const [hashtagText, setHashtagText] = useState("");
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [selectedId, setSelectedId] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null);
  const [rewritingId, setRewritingId] = useState(null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");
  const [assets, setAssets] = useState({ ready: false, cover: null, images: [] });

  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);

  useEffect(() => {
    let alive = true;
    loadCarousel(editionNo).then((saved) => {
      if (!alive) return;
      if (!saved) { setStatus("empty"); return; }
      const next = { ...normalizeCarousel(saved, { imageCount: bodyImages.length }), generatedAt: saved.generatedAt || null, model: saved.model || null, options: saved.options || null, theme: normalizeTheme(saved.theme) };
      setCarousel(next);
      if (saved.options) setOptions({ ...DEFAULT_OPTIONS, ...saved.options, slideRange: "auto" });
      setHashtagText(formatHashtags(next.hashtags));
      setSelectedId(next.slides[0].id);
      setStatus("ready");
    }).catch(() => { if (alive) { setStatus("empty"); setError("저장된 캐러셀을 불러오지 못했어요."); } });
    return () => { alive = false; };
  }, [editionNo, bodyImages.length]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      ensureCardFonts(),
      loadCardImage(getCoverImageUrl(article, { width: 1600, format: "jpg" })),
      Promise.all(bodyImages.map((image) => loadCardImage(getOptimizedImageUrl(image.src, { width: 1600, format: "jpg" })))),
    ]).then(([, cover, images]) => { if (alive) setAssets({ ready: true, cover, images }); });
    return () => { alive = false; };
  }, [article, bodyImages]);

  const slides = carousel?.slides || [];
  const theme = normalizeTheme(carousel?.theme);
  const selectedIndex = Math.max(0, slides.findIndex((slide) => slide.id === selectedId));
  const selected = slides[selectedIndex];
  const hashtags = normalizeHashtags(hashtagText);
  const unavailable = assets.ready
    ? [...(assets.cover ? [] : [-1]), ...bodyImages.filter((image) => !assets.images[image.index]).map((image) => image.index)]
    : [];

  const update = (recipe) => {
    setCarousel((current) => (current ? recipe(current) : current));
    setDirty(true);
  };
  const updateSlides = (recipe) => update((current) => ({ ...current, slides: recipe(current.slides) }));

  const changeSelected = (patch) => updateSlides((current) =>
    current.map((slide) => slide.id === selected.id ? { ...slide, ...patch } : slide));

  const close = () => {
    if (dirty && !window.confirm("저장하지 않은 수정이 있어요. 닫을까요?")) return;
    dialog.current?.close();
    onClose();
  };

  const generate = async () => {
    if (carousel && !window.confirm("지금 캐러셀을 지우고 AI로 처음부터 다시 만들어요. 약 50원이 들어요. 계속할까요?")) return;
    setBusy("generate");
    setError("");
    try {
      const data = await requestCarouselAi({ action: "generate", editionNo, ...options });
      // A new plan keeps the colours already chosen.
      const next = { ...normalizeCarousel(data.result, { imageCount: bodyImages.length }), generatedAt: new Date().toISOString(), model: data.model, options: data.options || options, theme: normalizeTheme(carousel?.theme) };
      setCarousel(next);
      setHashtagText(formatHashtags(next.hashtags));
      setSelectedId(next.slides[0]?.id || null);
      setNotice({ mock: data.mock, costKrw: data.costKrw });
      setStatus("ready");
      setDirty(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(null);
    }
  };

  const rewrite = async (note) => {
    const target = selected;
    if (!target || rewritingId) return;
    setRewritingId(target.id);
    setError("");
    try {
      const data = await requestCarouselAi({ action: "rewriteSlide", editionNo, slides, index: selectedIndex, note, cta: options.cta });
      // Rewriting copy must not discard the chosen photo, crop or effect.
      const next = {
        ...normalizeSlide(data.result.slide, { imageCount: bodyImages.length }), id: target.id,
        imageIndex: target.imageIndex, background: target.background,
      };
      // Only that slide changes; if it was deleted meanwhile the answer is dropped.
      updateSlides((current) => replaceSlide(current, target.id, next));
      setNotice({ mock: data.mock, costKrw: data.costKrw });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRewritingId(null);
    }
  };

  // Rewrites only the post text in the house style; slides and hashtags stay as they are.
  const rewriteCaption = async () => {
    if (busy) return;
    setBusy("caption");
    setError("");
    try {
      const data = await requestCarouselAi({ action: "rewriteCaption", editionNo, slides, cta: options.cta });
      update((current) => ({ ...current, caption: data.result.caption }));
      setNotice({ mock: data.mock, costKrw: data.costKrw });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!carousel) return;
    setBusy("save");
    try {
      await saveCarousel(editionNo, { ...carousel, hashtags }, user);
      setDirty(false);
      onToast?.("캐러셀을 저장했어요.");
    } catch {
      setError("저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  };

  const renderFiles = async () => {
    const canvas = document.createElement("canvas");
    canvas.width = CAROUSEL_SIZE.width;
    canvas.height = CAROUSEL_SIZE.height;
    const ctx = canvas.getContext("2d");
    const files = [];
    for (const [index, slide] of slides.entries()) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCarouselSlide(ctx, { slide, index, total: slides.length, image: resolveSlideImage(slide, assets), title: article.title || "", category: article.category || "", color: theme.color, titleSize: theme.titleSize });
      const blob = await canvasToBlob(canvas);
      files.push(new File([blob], carouselFileName(index), { type: "image/png" }));
    }
    return files;
  };

  const exportAll = async (mode) => {
    setBusy("export");
    setError("");
    try {
      const files = await renderFiles();
      if (mode === "share" && navigator.canShare?.({ files })) {
        try { await navigator.share({ files, title: article.title || "UNFRAME" }); return; } catch (failure) { if (failure?.name === "AbortError") return; }
      }
      for (const file of files) {
        download(file);
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      onToast?.(`${files.length}장을 저장했어요.`);
    } catch {
      setError("이미지를 만들지 못했어요. 사진을 불러오지 못한 장이 있으면 이미지를 '없음'으로 바꿔 보세요.");
    } finally {
      setBusy(null);
    }
  };

  const captionWithTags = `${carousel?.caption || ""}${hashtags.length ? `\n\n${formatHashtags(hashtags)}` : ""}`;

  return (
    <dialog ref={dialog} aria-labelledby={heading} className="uf-carousel-studio" onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="uf-carousel-studio__body">
        <header>
          <div>
            <h2 id={heading}>인스타 캐러셀</h2>
            <p>{article.title}</p>
          </div>
          <button type="button" onClick={close}>닫기</button>
        </header>

        {notice?.mock ? <p className="uf-carousel-banner is-mock" role="status">예시 결과예요. AI 키가 설정되지 않아 AI를 부르지 않았어요.</p> : null}
        {notice && !notice.mock ? <p className="uf-carousel-banner" role="status">AI 사용 약 {notice.costKrw}원</p> : null}
        {error ? <p className="uf-carousel-banner is-error" role="alert">{error}</p> : null}

        {status === "loading" ? <p className="uf-carousel-empty">불러오는 중…</p> : null}

        {status === "empty" ? (
          <div className="uf-carousel-empty">
            <p>이 기사로 캐러셀, 게시글 본문, 해시태그를 AI가 한 번에 만들어요.<br />장 수는 글 길이에 맞춰 정해지고, 이후 수정은 AI 없이 바로 할 수 있어요.</p>
            <GenerateOptions options={options} recommended={recommendedRange} disabled={busy === "generate"} onChange={(patch) => setOptions((current) => ({ ...current, ...patch }))} />
            <button type="button" className="uf-primary" disabled={busy === "generate"} onClick={generate}>
              <Sparkles size={16} aria-hidden="true" /> {busy === "generate" ? "만드는 중… (30초~1분)" : "AI로 만들기 · 약 50원"}
            </button>
          </div>
        ) : null}

        {status === "ready" && selected ? (
          <>
            <div className="uf-carousel-studio__grid">
              <ol className="uf-carousel-strip" aria-label="장 목록">
                {slides.map((slide, index) => (
                  <li key={slide.id} className={slide.id === selected.id ? "is-selected" : undefined}>
                    <button type="button" className="uf-carousel-thumb" aria-pressed={slide.id === selected.id} onClick={() => setSelectedId(slide.id)}>
                      <SlideCanvas slide={slide} index={index} total={slides.length} assets={assets} article={article} color={theme.color} titleSize={theme.titleSize} scale={THUMB_SCALE} label={`${index + 1}번 장`} />
                      {rewritingId === slide.id ? <span className="uf-carousel-thumb__busy">다시 쓰는 중</span> : null}
                      {findBaitPhrases(`${slide.heading} ${slide.body}`).length ? <span className="uf-carousel-thumb__warn" title="낚시형 표현이 있어요">!</span> : null}
                    </button>
                    <div className="uf-carousel-strip__tools">
                      <button type="button" aria-label={`${index + 1}번 장 위로`} disabled={index === 0} onClick={() => updateSlides((current) => moveSlide(current, index, index - 1))}><ArrowUp size={14} /></button>
                      <button type="button" aria-label={`${index + 1}번 장 아래로`} disabled={index === slides.length - 1} onClick={() => updateSlides((current) => moveSlide(current, index, index + 1))}><ArrowDown size={14} /></button>
                      <button type="button" aria-label={`${index + 1}번 장 다음에 새 장 추가`} disabled={slides.length >= CAROUSEL_LIMITS.maxSlides} onClick={() => updateSlides((current) => insertSlide(current, index))}><Plus size={14} /></button>
                      <button type="button" aria-label={`${index + 1}번 장 삭제`} disabled={slides.length <= 1 || rewritingId === slide.id} onClick={() => {
                        if (!window.confirm(`${index + 1}번 장을 지울까요?`)) return;
                        updateSlides((current) => removeSlide(current, slide.id));
                        if (slide.id === selected.id) setSelectedId(slides[index === 0 ? 1 : index - 1]?.id || null);
                      }}><Trash2 size={14} /></button>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="uf-carousel-stage">
                <SlideCanvas slide={selected} index={selectedIndex} total={slides.length} assets={assets} article={article} color={theme.color} titleSize={theme.titleSize}
                  label={`${selectedIndex + 1}번 장 미리보기`}
                  onPan={busy || rewritingId === selected.id ? undefined : (background) => changeSelected({ background })}
                />
                {!assets.ready ? <span className="uf-share-card__loading">사진과 글꼴을 불러오는 중…</span> : null}
              </div>

              <CarouselSlideEditor
                key={selected.id}
                slide={selected}
                coverUrl={coverUrl}
                images={bodyImages}
                unavailable={unavailable}
                rewriting={rewritingId === selected.id}
                busy={!!busy}
                titleSize={theme.titleSize}
                onTitleSizeChange={(titleSize) => update((current) => ({ ...current, theme: normalizeTheme({ ...normalizeTheme(current.theme), titleSize }) }))}
                onChange={changeSelected}
                onRewrite={rewrite}
              />
            </div>

            <CarouselColorPicker theme={theme} onChange={(next) => update((current) => ({ ...current, theme: normalizeTheme(next) }))} />

            <section className="uf-carousel-post" aria-label="게시글">
              <label className="uf-carousel-field">게시글 본문
                <textarea rows={8} value={carousel.caption} maxLength={CAROUSEL_LIMITS.caption} onChange={(event) => update((current) => ({ ...current, caption: event.target.value }))} />
                <small>{carousel.caption.length}/{CAROUSEL_LIMITS.caption} · 첫 줄이 인스타의 "더 보기" 앞에 보여요.</small>
                {findBaitPhrases(carousel.caption).length ? <small className="uf-carousel-warn">낚시형 표현: {findBaitPhrases(carousel.caption).join(", ")}</small> : null}
              </label>
              <label className="uf-carousel-field">해시태그 ({hashtags.length}/{CAROUSEL_LIMITS.hashtags})
                <textarea rows={3} value={hashtagText} onChange={(event) => { setHashtagText(event.target.value); setDirty(true); }} onBlur={() => setHashtagText(formatHashtags(hashtags))} />
                <small>띄어쓰기나 쉼표로 구분해요. '#'은 자동으로 붙어요.</small>
              </label>
              <div className="uf-carousel-copy">
                <button type="button" onClick={() => copyText(carousel.caption, onToast, "본문을 복사했어요.")}><Copy size={14} aria-hidden="true" /> 본문 복사</button>
                <button type="button" onClick={() => copyText(formatHashtags(hashtags), onToast, "해시태그를 복사했어요.")}><Copy size={14} aria-hidden="true" /> 해시태그 복사</button>
                <button type="button" onClick={() => copyText(captionWithTags, onToast, "본문과 해시태그를 복사했어요.")}><Copy size={14} aria-hidden="true" /> 본문+해시태그 복사</button>
                <button type="button" disabled={!!busy || !!rewritingId} onClick={rewriteCaption}>
                  <RefreshCw size={14} aria-hidden="true" className={busy === "caption" ? "is-spinning" : undefined} /> {busy === "caption" ? "본문 쓰는 중…" : "본문만 다시 만들기"}
                </button>
              </div>
              <small className="uf-carousel-hint">본문만 UNFRAME 게시글 문체로 새로 써요. 카드와 해시태그는 그대로예요. 저장해야 남아요.</small>
            </section>

            <section className="uf-carousel-regen" aria-label="다시 만들기 설정">
              <GenerateOptions options={options} recommended={recommendedRange} disabled={!!busy || !!rewritingId} onChange={(patch) => setOptions((current) => ({ ...current, ...patch }))} />
              <small>"처음부터 다시"와 "이 장만 다시 쓰기"에 적용돼요. 장 수는 편집 중에도 위 목록에서 직접 추가·삭제할 수 있어요.</small>
            </section>

            <footer>
              <button type="button" disabled={!!busy || !!rewritingId} onClick={generate}><Sparkles size={16} aria-hidden="true" /> {busy === "generate" ? "만드는 중…" : "처음부터 다시"}</button>
              <button type="button" disabled={!!busy || !assets.ready} onClick={() => exportAll("download")}><Download size={16} aria-hidden="true" /> PNG 전체 저장</button>
              <button type="button" disabled={!!busy || !assets.ready} onClick={() => exportAll("share")}><Share size={16} aria-hidden="true" /> 공유</button>
              <button type="button" className="uf-primary" disabled={!!busy || !dirty} onClick={save}><Save size={16} aria-hidden="true" /> {busy === "save" ? "저장 중…" : dirty ? "저장" : "저장됨"}</button>
            </footer>
          </>
        ) : null}
      </div>
    </dialog>
  );
}
