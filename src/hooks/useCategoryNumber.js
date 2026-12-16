import { useEffect, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase/config";

// Position of an article within its category ("No.3"), counted from published sortIndex.
// Resolves to null when it cannot be worked out within 8 seconds.
export function useCategoryNumber(article) {
  const category = article?.category;
  const sortIndex = article?.sortIndex;
  const countable = !!category && Number.isFinite(sortIndex);
  const key = countable ? `${category}|${sortIndex}` : "";
  const [result, setResult] = useState({ key: "", value: null });

  useEffect(() => {
    if (!countable) return undefined;
    let alive = true;
    const finish = (value) => { if (alive) { alive = false; setResult({ key, value }); } };
    const timer = setTimeout(() => finish(null), 8000);
    const earlier = query(collection(db, "articles"), where("status", "==", "published"), where("sortIndex", "<=", sortIndex));
    getDocs(earlier)
      .then((snapshot) => finish(snapshot.docs.filter((entry) => entry.data().category === category).length || null))
      .catch(() => finish(null));
    return () => { alive = false; clearTimeout(timer); };
  }, [category, countable, key, sortIndex]);

  if (!countable) return { status: "ready", value: null };
  return result.key === key ? { status: "ready", value: result.value } : { status: "loading", value: null };
}
