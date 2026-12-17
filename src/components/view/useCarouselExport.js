import { useEffect, useState } from "react";
import { renderCarouselFiles } from "../../lib/carouselExport";
import { downloadFiles, shareFiles } from "../../lib/fileShare";

// Draws the JPEGs for sharing shortly after the last edit, so "공유" can open the
// share sheet straight inside the tap (phones refuse it after a long wait).
// PNGs for saving are drawn when asked: saving does not need a fresh tap.
export function useCarouselExport({ enabled, slides, assets, article, color, titleSize, lang = "ko", title }) {
  const [prepared, setPrepared] = useState({ inputs: null, files: null });
  const inputs = { slides, assets, article, color, titleSize, lang, title };
  const fresh = !!prepared.inputs && Object.keys(inputs).every((key) => prepared.inputs[key] === inputs[key]);

  useEffect(() => {
    if (!enabled || !assets.ready || !slides.length) return undefined;
    let alive = true;
    const snapshot = { slides, assets, article, color, titleSize, lang, title };
    const timer = setTimeout(() => {
      renderCarouselFiles(snapshot, "share")
        .then((files) => { if (alive) setPrepared({ inputs: snapshot, files }); })
        .catch(() => { if (alive) setPrepared({ inputs: null, files: null }); });
    }, 800);
    return () => { alive = false; clearTimeout(timer); };
  }, [enabled, slides, assets, article, color, titleSize, lang, title]);

  // Returns { outcome: 'shared' | 'cancelled' | 'saved' | 'saved-instead', count }.
  const exportCarousel = async (mode) => {
    if (mode === "share" && fresh) {
      const outcome = await shareFiles(prepared.files);
      if (outcome === "shared" || outcome === "cancelled") return { outcome, count: prepared.files.length };
    }
    const files = await renderCarouselFiles(inputs, "save");
    await downloadFiles(files);
    return { outcome: mode === "share" ? "saved-instead" : "saved", count: files.length };
  };

  return { shareReady: fresh, exportCarousel };
}
