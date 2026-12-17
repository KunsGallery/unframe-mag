import { useEffect, useState } from "react";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { getLang } from "../i18n/index.js";
import { loadTranslation } from "../lib/articleTranslationApi";

export function useArticleByEditionNo({ db, editionNo, editor }) {
  const [loading, setLoading] = useState(true);
  const [article, setArticle] = useState(null);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!editor || editor.isDestroyed) return;

      setLoading(true);
      setArticle(null);

      try {
        const q = query(
          collection(db, "articles"),
          where("editionNo", "==", editionNo),
          where("status", "==", "published"),
          limit(1)
        );

        const snap = await getDocs(q);
        if (!active || editor.isDestroyed) return;
        if (snap.empty) {
          setArticle(null);
          editor.commands.setContent("");
          return;
        }

        const docSnap = snap.docs[0];
        const data = docSnap.data();

        // In English mode a published English edition replaces the text; images
        // and layout come with it. Without one the Korean original is shown.
        const english = getLang() === "en" ? await loadTranslation(docSnap.id) : null;
        if (!active || editor.isDestroyed) return;
        const translated = english?.status === "published" && english.contentHTML;
        const localized = translated
          ? { ...data, title: english.title || data.title, subtitle: english.subtitle ?? data.subtitle, excerpt: english.excerpt ?? data.excerpt, contentHTML: english.contentHTML, lang: "en" }
          : { ...data, lang: "ko" };

        setArticle({
          id: docSnap.id,
          ...localized,
          koreanOnly: getLang() === "en" && !translated,
          // Staff tools (the Instagram carousel) always work from the Korean original.
          original: translated ? { id: docSnap.id, ...data } : null,
        });

        editor.commands.setContent(localized.contentHTML || "");
      } catch (e) {
        console.error("Fetch Error:", e);
        if (active) setArticle(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    run();
    return () => {
      active = false;
    };
  }, [db, editionNo, editor]);

  return { loading, article };
}
