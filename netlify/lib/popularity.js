// Weekly and monthly rankings.
// Articles only hold lifetime totals, so popularity-snapshot.mjs records every
// total once a day (Korean time) and a ranking is "now minus that day".
import { getStore } from "@netlify/blobs";
import { listArticleCounts } from "./publishedArticles.js";

export const PERIODS = { weekly: 7, monthly: 30 };
const BOARD_SIZE = 10;
const DAY_MS = 86_400_000;
const KST_MS = 9 * 3_600_000;
const PREFIX = "days/";

const popularityStore = () => getStore("popularity");
const count = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const dayKey = (date) => new Date(date.getTime() + KST_MS).toISOString().slice(0, 10);

export function countsOf(articles) {
  return Object.fromEntries(articles.filter((article) => article.editionNo)
    .map((article) => [article.editionNo, [count(article.views), count(article.likes)]]));
}

export function pickBaseline(days, target) {
  const distance = (day) => Math.abs(Date.parse(day) - Date.parse(target));
  return days.reduce((best, day) => (best === null || distance(day) < distance(best) ? day : best), null);
}

// baseline: { day, counts } or null when nothing was recorded yet.
// since: the first counted day while records do not cover the whole window yet.
export function popularity({ articles, baseline, days, now }) {
  const start = now.getTime() - days * DAY_MS;
  const target = dayKey(new Date(start));
  const board = (key, index) => articles.flatMap((article) => {
    const { editionNo } = article;
    if (!editionNo) return [];
    // Everything on an article published inside the window happened inside it.
    const isNew = Date.parse(article.createdAt) >= start;
    const before = isNew ? 0 : baseline?.counts?.[editionNo]?.[index];
    if (before === undefined) return [];
    const gained = count(article[key]) - before;
    return gained > 0 ? [{ editionNo, count: gained }] : [];
  }).sort((a, b) => b.count - a.count || Number(b.editionNo) - Number(a.editionNo)).slice(0, BOARD_SIZE);
  const from = baseline?.day || dayKey(now);
  return { since: from > target ? from : null, views: board("views", 0), likes: board("likes", 1) };
}

// Runs several times a day; the first run of a Korean day writes, the rest do nothing.
export async function recordDay({ now = new Date(), store = popularityStore(), load = listArticleCounts } = {}) {
  const day = dayKey(now);
  const articles = await load();
  if (!articles.length) throw new Error("no published articles returned");
  const { modified } = await store.setJSON(PREFIX + day, countsOf(articles), { onlyIfNew: true });
  return { day, recorded: modified, articles: articles.length };
}

export async function loadPopularity({ now = new Date(), store = popularityStore(), load = listArticleCounts } = {}) {
  const [articles, { blobs }] = await Promise.all([load(), store.list({ prefix: PREFIX })]);
  const recorded = blobs.map(({ key }) => key.slice(PREFIX.length));
  const entries = await Promise.all(Object.entries(PERIODS).map(async ([period, days]) => {
    const day = pickBaseline(recorded, dayKey(new Date(now.getTime() - days * DAY_MS)));
    const counts = day && await store.get(PREFIX + day, { type: "json" });
    return [period, popularity({ articles, baseline: counts ? { day, counts } : null, days, now })];
  }));
  return Object.fromEntries(entries);
}
