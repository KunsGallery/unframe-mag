import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase/config";
import { categoryRank } from "../lib/categoryPosition";

// The article's number within its category ("REVIEW · NO.3"), read from the card
// summaries. status is "loading" until the lookup ends; rank stays null if the
// article cannot be placed or the lookup takes longer than 8 seconds.
export function useCategoryPosition(article) {
  const category = article?.category || "";
  const sortIndex = article?.sortIndex;
  const countable = !!category && Number.isFinite(Number(sortIndex)) && sortIndex !== null && sortIndex !== "";
  const key = countable ? `${category}|${sortIndex}` : "";
  const [result, setResult] = useState({ key: "", position: null });

  useEffect(() => {
    if (!countable) return undefined;
    let alive = true;
    const finish = (position) => { if (alive) { alive = false; setResult({ key, position }); } };
    const timer = setTimeout(() => finish(null), 8000);
    getDocs(query(collection(db, "articleSummaries"), where("category", "==", category)))
      .then((snap) => finish(categoryRank(snap.docs.map((entry) => entry.data().sortIndex), sortIndex)))
      .catch(() => finish(null));
    return () => { alive = false; clearTimeout(timer); };
  }, [category, countable, key, sortIndex]);

  if (!countable) return { status: "ready", rank: null, total: null };
  if (result.key !== key) return { status: "loading", rank: null, total: null };
  return { status: "ready", rank: result.position?.rank ?? null, total: result.position?.total ?? null };
}
