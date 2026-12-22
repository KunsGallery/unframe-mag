import { servePage } from "../lib/pageMeta.js";
import { findExhibition, injectExhibitionMeta, listPublishedArticles } from "../lib/publishedArticles.js";

async function lookup(slug) {
  if (!slug) return null;
  const articles = await listPublishedArticles({ timeoutMs: 2500 });
  if (!articles.length) throw new Error("no published articles returned");
  return findExhibition(articles, slug);
}

export default (request, context) => servePage(request, context, { lookup, inject: injectExhibitionMeta });

export const config = { path: "/exhibition/*" };
