import { findExhibition, injectExhibitionMeta, listPublishedArticles } from "../lib/publishedArticles.js";

// Same as article-meta.js, for the per-exhibition index pages.
export default async function exhibitionMeta(request, context) {
  const response = await context.next();
  if (!response.ok || !String(response.headers.get("content-type")).includes("text/html")) return response;

  let exhibition = null;
  try {
    const slug = decodeURIComponent(new URL(request.url).pathname.split("/")[2] || "");
    if (slug) exhibition = findExhibition(await listPublishedArticles({ timeoutMs: 2500 }), slug);
  } catch (error) {
    console.error("[exhibition-meta] lookup failed:", error?.message || error);
  }
  if (!exhibition) return response;

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(injectExhibitionMeta(await response.text(), exhibition), { status: response.status, headers });
}

export const config = { path: "/exhibition/*" };
