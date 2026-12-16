import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { CAROUSEL_LIMITS, findBaitPhrases } from "../../lib/carouselModel";
import { getOptimizedImageUrl } from "../../lib/imageUrl";

const LAYOUT_LABELS = { cover: "표지", photo: "사진", text: "글자", quote: "인용", outro: "마무리" };
const FIELD_LABELS = {
  cover: ["후킹 문구", "기사 제목 줄"],
  photo: ["제목", "설명"],
  text: ["소제목", "본문"],
  quote: ["출처", "인용문"],
  outro: ["마무리 문장", "안내 문구"],
};

// Right-hand panel for the selected slide. Every change here is local: no AI call.
export default function CarouselSlideEditor({ slide, coverUrl, images, unavailable = [], rewriting, onChange, onRewrite }) {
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
      <fieldset className="uf-carousel-editor__fields" disabled={rewriting}>
      <fieldset>
        <legend>레이아웃</legend>
        <div className="uf-share-card__segment">
          {Object.entries(LAYOUT_LABELS).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={slide.layout === key} onClick={() => onChange({ layout: key })}>{label}</button>
          ))}
        </div>
      </fieldset>

      <label className="uf-carousel-field">{headingLabel}
        <input value={slide.heading} maxLength={CAROUSEL_LIMITS.heading} onChange={(event) => onChange({ heading: event.target.value })} />
        <small>{slide.heading.length}/{CAROUSEL_LIMITS.heading}</small>
      </label>
      <label className="uf-carousel-field">{bodyLabel}
        <textarea rows={5} value={slide.body} maxLength={CAROUSEL_LIMITS.body} onChange={(event) => onChange({ body: event.target.value })} />
        <small>{slide.body.length}/{CAROUSEL_LIMITS.body}</small>
      </label>

      <fieldset>
        <legend>이미지</legend>
        <div className="uf-carousel-images">
          {choices.map((choice) => (
            <button key={String(choice.value)} type="button" aria-pressed={slide.imageIndex === choice.value}
              className={unavailable.includes(choice.value) ? "is-unavailable" : undefined}
              title={unavailable.includes(choice.value) ? "이 사진은 카드로 불러올 수 없어요(외부 주소)." : undefined}
              onClick={() => onChange({ imageIndex: choice.value })}>
              {choice.src ? <img src={getOptimizedImageUrl(choice.src, { width: 200 })} alt="" loading="lazy" /> : null}
              <span>{choice.label}</span>
            </button>
          ))}
        </div>
        {slide.layout === "photo" && (slide.imageIndex === null || unavailable.includes(slide.imageIndex))
          ? <small className="uf-carousel-hint">사진이 없거나 불러올 수 없으면 글자 장으로 그려져요.</small> : null}
      </fieldset>

      </fieldset>

      <div className="uf-carousel-rewrite">
        <input value={note} maxLength={300} placeholder="요청 메모 (선택) · 예: 더 짧게, 작가 말 인용으로" onChange={(event) => setNote(event.target.value)} />
        <button type="button" disabled={rewriting} onClick={() => onRewrite(note)}>
          <RefreshCw size={15} aria-hidden="true" className={rewriting ? "is-spinning" : undefined} />
          {rewriting ? "다시 쓰는 중…" : "이 장만 다시 쓰기"}
        </button>
        <small>이 장 하나만 AI로 다시 써요. 약 10원.</small>
      </div>
    </div>
  );
}
