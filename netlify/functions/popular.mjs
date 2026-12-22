import { loadPopularity } from "../lib/popularity.js";

export default async function popular(request) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
  try {
    return Response.json(await loadPopularity(), {
      headers: { "Cache-Control": "public, max-age=0", "Netlify-CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    console.error("[popularity] ranking failed:", error?.message || error);
    return Response.json({ error: "ranking-unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export const config = { path: "/api/popular" };
