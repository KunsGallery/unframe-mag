// Saving and sharing images from the browser, shared by the share card and the carousel studio.
// Sharing hands the phone only the image files: no title or text alongside them,
// because some apps (KakaoTalk on Android) refuse a share that mixes files and text.
// Shared images are JPEG, which every messenger and gallery accepts; saved images stay PNG.

export const SHARE_TYPE = "image/jpeg";
export const SHARE_QUALITY = 0.92;

export const shareName = (name) => String(name).replace(/\.png$/i, ".jpg");

export function canvasToFile(canvas, name, { type = "image/png", quality } = {}) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type })) : reject(new Error("image-export"))), type, quality);
  });
}

// The PNG to save and the JPEG to share, from one drawn canvas.
export async function canvasToFiles(canvas, name) {
  const [save, share] = await Promise.all([
    canvasToFile(canvas, name),
    canvasToFile(canvas, shareName(name), { type: SHARE_TYPE, quality: SHARE_QUALITY }),
  ]);
  return { save, share };
}

// 'shared' | 'cancelled' | 'unsupported' | 'failed'. Call it directly inside the tap:
// browsers only open the share sheet while the tap is still "fresh".
export async function shareFiles(files, nav = globalThis.navigator) {
  let supported = false;
  try { supported = !!nav?.canShare?.({ files }) && typeof nav.share === "function"; } catch { supported = false; }
  if (!supported) return "unsupported";
  try {
    await nav.share({ files });
    return "shared";
  } catch (error) {
    return error?.name === "AbortError" ? "cancelled" : "failed";
  }
}

// Saves through a temporary link. The object URL lives a minute so slow phones finish writing it.
export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadFiles(files) {
  for (const [index, file] of files.entries()) {
    if (index) await new Promise((resolve) => setTimeout(resolve, 400));
    downloadFile(file);
  }
}
