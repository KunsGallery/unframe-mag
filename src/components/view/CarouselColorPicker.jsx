import { useId, useRef, useState } from "react";
import { ImageUp, X } from "lucide-react";
import { CAROUSEL_COLORS, extractPalette } from "../../lib/carouselTheme";

const SAMPLE = 160;

// Reads a poster in the browser and returns its main colours. Nothing is uploaded.
async function paletteFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = reject;
      element.src = url;
    });
    const scale = Math.min(1, SAMPLE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return extractPalette(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Swatch({ hex, label, selected, onSelect }) {
  return (
    <button type="button" className="uf-carousel-swatch" aria-pressed={selected} title={`${label} ${hex}`} aria-label={`${label} (${hex})`} onClick={() => onSelect(hex)}>
      <span style={{ background: hex }} aria-hidden="true" />
    </button>
  );
}

// One colour for the whole carousel: the key colour, a pastel, or one taken from a poster.
export default function CarouselColorPicker({ theme, onChange }) {
  const heading = useId();
  const input = useRef(null);
  const [state, setState] = useState({ busy: false, error: "" });
  const select = (color) => onChange({ ...theme, color });

  const readPoster = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setState({ busy: false, error: "이미지 파일을 골라 주세요." }); return; }
    setState({ busy: true, error: "" });
    try {
      const palette = await paletteFromFile(file);
      if (!palette.length) throw new Error("empty");
      onChange({ ...theme, palette });
      setState({ busy: false, error: "" });
    } catch {
      setState({ busy: false, error: "이 이미지에서 색을 읽지 못했어요. 다른 파일(JPG·PNG)로 해 보세요." });
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  return (
    <section className="uf-carousel-colors" aria-labelledby={heading}>
      <h3 id={heading}>카드 색</h3>
      <div className="uf-carousel-colors__row" role="group" aria-label="기본 색">
        {CAROUSEL_COLORS.map(({ hex, label }) => <Swatch key={hex} hex={hex} label={label} selected={theme.color === hex} onSelect={select} />)}
      </div>
      <div className="uf-carousel-colors__row" role="group" aria-label="포스터 색">
        {theme.palette.map((hex, index) => <Swatch key={hex} hex={hex} label={`포스터 색 ${index + 1}`} selected={theme.color === hex} onSelect={select} />)}
        <button type="button" className="uf-carousel-colors__poster" disabled={state.busy} onClick={() => input.current?.click()}>
          <ImageUp size={15} aria-hidden="true" /> {state.busy ? "색을 뽑는 중…" : theme.palette.length ? "다른 포스터" : "포스터에서 색 뽑기"}
        </button>
        {theme.palette.length ? (
          <button type="button" className="uf-carousel-colors__clear" aria-label="포스터 색 지우기" title="포스터 색 지우기" onClick={() => onChange({ ...theme, palette: [] })}><X size={14} aria-hidden="true" /></button>
        ) : null}
        <input ref={input} type="file" accept="image/*" hidden onChange={(event) => readPoster(event.target.files?.[0])} />
      </div>
      {state.error ? <small className="uf-carousel-warn" role="alert">{state.error}</small> : <small>포스터는 이 브라우저 안에서만 읽고 올리지 않아요. 사진이 깔린 장은 색과 상관없이 흰 글씨로 나와요.</small>}
    </section>
  );
}
