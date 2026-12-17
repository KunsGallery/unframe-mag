import { useState } from "react";
import { ImageOff, RefreshCw } from "lucide-react";
import { BACKGROUND_EFFECTS, BACKGROUND_ZOOM, CAROUSEL_LIMITS, findBaitPhrases, normalizeBackground } from "../../lib/carouselModel";
import { getOptimizedImageUrl } from "../../lib/imageUrl";
import { TITLE_SIZES } from "../../lib/carouselTheme";

const LAYOUT_LABELS = { cover: "표지", photo: "사진", text: "글자", quote: "인용", outro: "마무리" };
const FIELD_LABELS = {
  cover: ["후킹 문구", "기사 제목 줄"],
  photo: ["제목", "설명"],
  text: ["소제목", "본문"],
  quote: ["출처", "인용문"],
  outro: ["마무리 문장", "안내 문구"],
};

function BackgroundControls({ settings, onChange }) {
  const background = normalizeBackground(settings);
  const change = (patch) => onChange({ background: { ...background, ...patch } });
  return (
    <fieldset className="uf-carousel-background">
      <legend>배경 효과</legend>
      <div className="uf-share-card__segment">
        {Object.entries(BACKGROUND_EFFECTS).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={background.effect === key} onClick={() => change({ effect: key })}>
            {label}
          </button>
        ))}
      </div>
      <p className="uf-carousel-hint">미리보기에서 사진을 끌거나 아래 슬라이더로 위치를 맞춰보세요.</p>
      {[
        ["x", "가로 위치", 0, 100],
        ["y", "세로 위치", 0, 100],
        ["zoom", "확대", BACKGROUND_ZOOM.min, BACKGROUND_ZOOM.max],
      ].map(([key, label, min, max]) => (
        <label key={key}>
          {label}
          <input type="range" aria-label={label} min={min} max={max} value={Math.round(background[key])}
            onChange={(event) => change({ [key]: event.target.valueAsNumber })} />
          <span>{Math.round(background[key])}%</span>
        </label>
      ))}
      <button type="button" className="uf-carousel-reset" onClick={() => change({ x: 50, y: 50, zoom: normalizeBackground().zoom })}>
        위치와 크기 초기화
      </button>
    </fieldset>
  );
}

// Right-hand panel for the selected slide. Every change here is local: no AI call.
export default function CarouselSlideEditor({ slide, coverUrl, images, unavailable = [], rewriting, busy, titleSize = "normal", onTitleSizeChange, onChange, onRewrite }) {
  const [note, setNote] = useState("");
  const [headingLabel, bodyLabel] = FIELD_LABELS[slide.layout] || FIELD_LABELS.text;
  const choices = [
    { value: null, label: "없음" },
    ...(coverUrl ? [{ value: -1, label: "대표", src: coverUrl }] : []),
    ...images.map((image) => ({ value: image.index, label: `본문 ${image.index + 1}`, src: image.src })),
  ];

  const bait = findBaitPhrases(`${slide.heading} ${slide.body}`);

  return (
    <div className="uf-carousel-editor">
      {bait.length ? <p className="uf-carousel-banner is-warn" role="status">낚시형 표현이 있어요: {bait.join(", ")}</p> : null}
      {/* Locked while this slide is being rewritten so the answer cannot overwrite fresh edits. */}
      <fieldset className="uf-carousel-editor__fields" disabled={rewriting || busy}>
      <fieldset>
        <legend>레이아웃</legend>
        <div className="uf-share-card__segment">
          {Object.entries(LAYOUT_LABELS).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={slide.layout === key} onClick={() => onChange({ layout: key })}>{label}</button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>배경 이미지</legend>
        <div className="uf-carousel-images">
          {choices.map((choice) => (
            <button key={String(choice.value)} type="button" aria-pressed={slide.imageIndex === choice.value}
              className={unavailable.includes(choice.value) ? "is-unavailable" : undefined}
              title={unavailable.includes(choice.value) ? "이 사진을 불러올 수 없어요." : undefined}
              disabled={unavailable.includes(choice.value)}
              onClick={() => {
                if (choice.value !== slide.imageIndex) {
                  onChange({ imageIndex: choice.value, background: { ...normalizeBackground(slide.background), x: 50, y: 50 } });
                }
              }}>
              {unavailable.includes(choice.value) ? <ImageOff size={20} aria-hidden="true" /> :
                choice.src ? <img src={getOptimizedImageUrl(choice.src, { width: 200 })} alt="" loading="lazy" /> : null}
              <span>{choice.label}</span>
            </button>
          ))}
        </div>
        {unavailable.includes(slide.imageIndex)
          ? <small className="uf-carousel-hint" role="status">배경 사진을 불러올 수 없어 기본 배경으로 표시해요. 다른 사진을 선택해 주세요.</small>
          : slide.layout === "photo" && slide.imageIndex === null
            ? <small className="uf-carousel-hint">사진이 없으면 글자 장으로 그려져요.</small> : null}
      </fieldset>
      {slide.imageIndex !== null && !unavailable.includes(slide.imageIndex)
        ? <BackgroundControls settings={slide.background} onChange={onChange} /> : null}

      <label className="uf-carousel-field">{headingLabel}
        {/* Enter breaks the line exactly there on the card. */}
        <textarea rows={Math.min(4, slide.heading.split("\n").length + 1)} value={slide.heading} maxLength={CAROUSEL_LIMITS.heading} onChange={(event) => onChange({ heading: event.target.value })} />
        <small>{slide.heading.length}/{CAROUSEL_LIMITS.heading} · Enter로 원하는 곳에서 줄을 바꿔요.</small>
      </label>
      {slide.layout === "cover" && onTitleSizeChange ? (
        <fieldset className="uf-carousel-field">
          <legend>표지 제목 크기</legend>
          <div className="uf-share-card__segment">
            {Object.entries(TITLE_SIZES).map(([key, { label }]) => (
              <button key={key} type="button" aria-pressed={titleSize === key} onClick={() => onTitleSizeChange(key)}>{label}</button>
            ))}
          </div>
          <small>모든 표지에 적용되고 '처음부터 다시'를 눌러도 유지돼요. 긴 제목은 칸에 맞춰 조금 줄어들 수 있어요.</small>
        </fieldset>
      ) : null}
      <label className="uf-carousel-field">{bodyLabel}
        <textarea rows={5} value={slide.body} maxLength={CAROUSEL_LIMITS.body} onChange={(event) => onChange({ body: event.target.value })} />
        <small>{slide.body.length}/{CAROUSEL_LIMITS.body}</small>
      </label>

      </fieldset>

      <div className="uf-carousel-rewrite">
        <input value={note} maxLength={300} placeholder="요청 메모 (선택) · 예: 더 짧게, 작가 말 인용으로" onChange={(event) => setNote(event.target.value)} />
        <button type="button" disabled={rewriting || busy} onClick={() => onRewrite(note)}>
          <RefreshCw size={15} aria-hidden="true" className={rewriting ? "is-spinning" : undefined} />
          {rewriting ? "다시 쓰는 중…" : "이 장만 다시 쓰기"}
        </button>
        <small>이 장 하나만 AI로 다시 써요. 약 10원.</small>
      </div>
    </div>
  );
}
