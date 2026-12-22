import { useCallback, useEffect, useState } from "react";

// { weekly, monthly }, each { since, views: [{ editionNo, count }], likes: [...] }
export function usePopularRankings() {
  const [state, setState] = useState({ data: null, loading: true, error: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/popular", { signal: AbortSignal.timeout(9000) })
      .then((response) => {
        if (!response.ok) throw new Error(`Rankings ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (!data?.weekly || !data?.monthly) throw new TypeError("Unexpected rankings response");
        if (alive) setState({ data, loading: false, error: false });
      })
      .catch((error) => {
        console.warn("[usePopularRankings] failed:", error?.message || error);
        if (alive) setState({ data: null, loading: false, error: true });
      });
    return () => { alive = false; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ data: null, loading: true, error: false });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}
