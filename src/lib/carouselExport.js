// Copy and image export shared by the Korean carousel studio and its English edition.
import { CAROUSEL_SIZE, carouselFileName, drawCarouselSlide, resolveSlideImage } from "./carouselCanvas";
import { SHARE_QUALITY, SHARE_TYPE, canvasToFile, shareName } from "./fileShare";

export const CLIPPED_LABELS = { heading: "제목", body: "본문", title: "기사 제목" };

export const copyText = async (text, onToast, done) => {
  try { await navigator.clipboard.writeText(text); onToast?.(done); } catch { onToast?.("복사하지 못했어요. 직접 선택해 복사해 주세요."); }
};

// Every slide at full size: PNGs to save ("save") or JPEGs to share ("share").
export async function renderCarouselFiles({ slides, assets, article, color, titleSize, lang = "ko", title }, kind = "save") {
  const canvas = document.createElement("canvas");
  canvas.width = CAROUSEL_SIZE.width;
  canvas.height = CAROUSEL_SIZE.height;
  const ctx = canvas.getContext("2d");
  const files = [];
  for (const [index, slide] of slides.entries()) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawCarouselSlide(ctx, { slide, index, total: slides.length, image: resolveSlideImage(slide, assets), title: title ?? (article.title || ""), category: article.category || "", color, titleSize, lang });
    const name = carouselFileName(index);
    const fileName = lang === "en" ? name.replace("unframe-carousel-", "unframe-carousel-en-") : name;
    files.push(await (kind === "share"
      ? canvasToFile(canvas, shareName(fileName), { type: SHARE_TYPE, quality: SHARE_QUALITY })
      : canvasToFile(canvas, fileName)));
  }
  return files;
}
