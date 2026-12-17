import { translateArticleDoc } from "./articleTranslation";
import { requestTranslation } from "./articleTranslationApi";

// Rough price for the button label: about 0.04 KRW per Korean character on
// Sonnet 5.5, measured from the design estimate (3-minute read ≈ 60 KRW).
export function estimateTranslationKrw(article = {}) {
  const text = `${article.title || ""}${article.subtitle || ""}${article.excerpt || ""}${String(article.contentHTML || "").replace(/<[^>]*>/g, "")}`;
  return Math.max(10, Math.round((text.length * 0.04) / 10) * 10);
}

// Uses a live editor to turn the Korean HTML into editor JSON and back, so the
// English edition has exactly the original's blocks, images and layout.
export async function runArticleTranslation({ editor, article, glossary, onProgress }) {
  editor.commands.setContent(article.contentHTML || "", { emitUpdate: false });
  const doc = editor.getJSON();
  const result = await translateArticleDoc({
    article,
    doc,
    glossary,
    onProgress,
    request: (chunk) => requestTranslation(article.editionNo, chunk),
  });
  editor.commands.setContent(result.doc, { emitUpdate: false });
  return { ...result, contentHTML: editor.getHTML() };
}
