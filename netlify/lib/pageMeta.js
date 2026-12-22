// Shared by the article and exhibition edge functions. Link previews (KakaoTalk,
// Instagram, search engines) do not run the SPA, so each page's title, summary and
// cover go into the served HTML, and a page that does not exist answers 404.
//
// lookup(slug) resolves to the page's data, or null when it certainly does not exist.
// When it throws, the plain page is served: an outage must not look like a missing page.
export async function servePage(request, context, { lookup, inject }) {
  const response = await context.next();
  if (!response.ok || !String(response.headers.get("content-type")).includes("text/html")) return response;

  let page;
  try {
    page = await lookup(slugOf(request.url));
  } catch (error) {
    console.error("[page-meta] lookup failed:", error?.message || error);
    return response;
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  if (page) return new Response(inject(await response.text(), page), { status: response.status, headers });
  // An address may be published later; never let a cache keep the 404.
  headers.set("cache-control", "no-cache");
  return new Response(response.body, { status: 404, headers });
}

function slugOf(url) {
  try {
    return decodeURIComponent(new URL(url).pathname.split("/")[2] || "");
  } catch {
    return "";
  }
}
