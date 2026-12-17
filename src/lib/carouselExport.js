// Copy, download and PNG export shared by the Korean carousel studio and its English edition.
import { CAROUSEL_SIZE, carouselFileName, drawCarouselSlide, resolveSlideImage } from "./carouselCanvas";
import { canvasToBlob } from "./shareCard";

export const CLIPPED_LABELS = { heading: "제목", body: "본문", title: "기사 제목" };

export const copyText = async (text, onToast, done) => {
  try { await navigator.clipboard.writeText(text); onToast?.(done); } catch { onToast?.("복사하지 못했어요. 직접 선택해 복사해 주세요."); }
};

export const download = (file) => {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};


// Every slide at full size, as PNG files ready to download or share.
export async function renderCarouselFiles({ slides, assets, article, theme, lang = "ko", title }) {
  const canvas = document.createElement("canvas");
  canvas.width = CAROUSEL_SIZE.width;
  canvas.height = CAROUSEL_SIZE.height;
  const ctx = canvas.getContext("2d");
  const files = [];
  for (const [index, slide] of slides.entries()) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawCarouselSlide(ctx, { slide, index, total: slides.length, image: resolveSlideImage(slide, assets), title: title ?? (article.title || ""), category: article.category || "", color: theme.color, titleSize: theme.titleSize, lang });
    const blob = await canvasToBlob(canvas);
    const name = carouselFileName(index);
    files.push(new File([blob], lang === "en" ? name.replace("unframe-carousel-", "unframe-carousel-en-") : name, { type: "image/png" }));
  }
  return files;
}

// Downloads one by one, or hands them to the phone's share sheet when it can take files.
export async function exportCarouselFiles(files, mode, shareTitle) {
  if (mode === "share" && navigator.canShare?.({ files })) {
    try { await navigator.share({ files, title: shareTitle }); return "shared"; } catch (failure) { if (failure?.name === "AbortError") return "cancelled"; }
  }
  for (const file of files) {
    download(file);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return "downloaded";
}
