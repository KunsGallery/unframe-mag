import { useEffect, useRef } from "react";
import { CAROUSEL_SIZE, drawCarouselSlide, moveBackground, resolveSlideImage } from "../../lib/carouselCanvas";

// onClipped(fields) hears which words were cut short to fit, after each draw.
export default function SlideCanvas({ slide, index, total, assets, article, color, titleSize, scale = 1, label, onPan, lang = "ko", title, onClipped }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const onClippedRef = useRef(onClipped);
  useEffect(() => { onClippedRef.current = onClipped; });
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
    const report = drawCarouselSlide(ctx, {
      slide, index, total,
      image,
      title: title ?? (article.title || ""),
      category: article.category || "",
      color,
      titleSize,
      lang,
    });
    onClippedRef.current?.(report?.clipped || []);
  }, [slide, index, total, assets.ready, article, image, color, titleSize, scale, lang, title]);
  return (
    <canvas ref={ref} role="img" aria-label={label}
      width={Math.round(CAROUSEL_SIZE.width * scale)} height={Math.round(CAROUSEL_SIZE.height * scale)}
      className={draggable ? "is-pannable" : undefined}
      onPointerDown={beginDrag} onPointerMove={pan}
      onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
    />
  );
}
