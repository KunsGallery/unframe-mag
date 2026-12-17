import Anthropic from "@anthropic-ai/sdk";
import { checkAdmin, claimDailyUsage, loadPublishedArticle } from "../lib/carouselAccess.js";
import { DEFAULT_MODEL, buildArticleBrief, buildCaptionRequest, buildGenerateRequest, buildRewriteRequest, runCarouselAi } from "../lib/carouselAi.js";
import { buildEnglishGlossRequest, buildEnglishTranslateRequest, parseEnglishItems, runCarouselTranslate } from "../lib/carouselTranslate.js";
import { parseGlossary } from "../lib/translateAi.js";
import { CAROUSEL_LIMITS, CTA_LEVELS, SLIDE_RANGES, extractArticleImages, normalizeSlide, resolveSlideRange } from "../../src/lib/carouselModel.js";

const MAX_BODY = 64 * 1024;
// Netlify ends synchronous functions at 60 s; stop waiting first so the caller gets a clear answer.
export const AI_TIMEOUT_MS = 55_000;
const AI_ERRORS = new Set(["ai-refused", "ai-truncated", "ai-bad-output"]);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function parseBody(text) {
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== "object" || !/^\d{1,6}$/.test(String(body.editionNo || ""))) return null;
  const slideRange = body.slideRange ?? "auto";
  const cta = body.cta ?? "soft";
  if (slideRange !== "auto" && !SLIDE_RANGES[slideRange]) return null;
  if (!CTA_LEVELS.includes(cta)) return null;
  if (body.action === "translateEnglish" || body.action === "glossEnglish") {
    const english = body.action === "glossEnglish";
    const items = parseEnglishItems(body.items, english ? "en" : "ko");
    if (!items) return null;
    const glossary = parseGlossary(typeof body.glossary === "string" ? body.glossary.slice(0, 20000) : "");
    const hashtags = Array.isArray(body.hashtags) ? body.hashtags.map(String).slice(0, CAROUSEL_LIMITS.hashtags) : [];
    return { action: body.action, editionNo: String(body.editionNo), items, glossary, hashtags };
  }
  if (body.action === "generate") return { action: "generate", editionNo: String(body.editionNo), slideRange, cta };
  if (body.action === "rewriteCaption") {
    const slides = body.slides ?? [];
    if (!Array.isArray(slides) || slides.length > CAROUSEL_LIMITS.maxSlides) return null;
    return { action: "rewriteCaption", editionNo: String(body.editionNo), slides, cta };
  }
  if (body.action !== "rewriteSlide") return null;
  const { slides, index } = body;
  if (!Array.isArray(slides) || slides.length < 1 || slides.length > CAROUSEL_LIMITS.maxSlides) return null;
  if (!Number.isInteger(index) || index < 0 || index >= slides.length) return null;
  return { action: "rewriteSlide", editionNo: String(body.editionNo), slides, index, cta, note: typeof body.note === "string" ? body.note : "" };
}

const defaultDeps = {
  env: process.env,
  checkAdmin,
  loadPublishedArticle,
  claimDailyUsage,
  createClient: (env) => (env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: AI_TIMEOUT_MS, maxRetries: 0 }) : null),
};

// Admin-only: plans an Instagram carousel for a published article, rewrites one slide or the post text,
// or makes and explains its English edition.
export function createHandler(deps = defaultDeps) {
  return async function handler(request) {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
    const text = await request.text();
    if (text.length > MAX_BODY) return new Response(null, { status: 413 });
    const input = parseBody(text);
    if (!input) return json(400, { error: "invalid-request" });

    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return json(401, { error: "unauthorized" });

    try {
      const access = await deps.checkAdmin(token, input.editionNo);
      if (access !== "ok") return json(access === "forbidden" ? 403 : 401, { error: access });

      const article = await deps.loadPublishedArticle(input.editionNo);
      if (!article) return json(404, { error: "article-not-found" });

      const limit = Math.max(1, Number(deps.env.CAROUSEL_AI_DAILY_LIMIT) || 40);
      const usage = await deps.claimDailyUsage(token, { limit });
      if (!usage.ok) return json(429, { error: "daily-limit", limit });

      const model = deps.env.CAROUSEL_AI_MODEL || DEFAULT_MODEL;
      const client = deps.createClient(deps.env);
      const brief = buildArticleBrief(article);
      const imageCount = extractArticleImages(article.contentHTML).length;

      if (input.action === "translateEnglish" || input.action === "glossEnglish") {
        const gloss = input.action === "glossEnglish";
        const params = gloss
          ? buildEnglishGlossRequest({ items: input.items, glossary: input.glossary }, { model })
          : buildEnglishTranslateRequest({ items: input.items, hashtags: input.hashtags, glossary: input.glossary, article }, { model });
        const out = await runCarouselTranslate(client, params, { kind: gloss ? "gloss" : "translate", items: input.items });
        return json(200, { result: out.result, mock: out.mock, costKrw: out.costKrw, model: out.model, usedToday: usage.count });
      }

      if (input.action === "generate") {
        const slideRange = resolveSlideRange(input.slideRange, brief.length);
        const out = await runCarouselAi(client, buildGenerateRequest(brief, { model, slideRange, cta: input.cta }), { kind: "generate", brief, imageCount, slideRange });
        return json(200, { result: out.result, mock: out.mock, costKrw: out.costKrw, model: out.model, usedToday: usage.count, options: { slideRange, cta: input.cta } });
      }

      if (input.action === "rewriteCaption") {
        const current = input.slides.map((slide) => normalizeSlide(slide, { imageCount }));
        const out = await runCarouselAi(client, buildCaptionRequest(brief, { slides: current, cta: input.cta }, { model }), { kind: "caption", brief, imageCount });
        return json(200, { result: out.result, mock: out.mock, costKrw: out.costKrw, model: out.model, usedToday: usage.count });
      }

      const slides = input.slides.map((slide) => normalizeSlide(slide, { imageCount }));
      const target = slides[input.index];
      const out = await runCarouselAi(client, buildRewriteRequest(brief, { slides, index: input.index, note: input.note, cta: input.cta }, { model }), { kind: "rewrite", brief, imageCount, target });
      return json(200, { result: { slide: { ...out.result.slide, id: target.id } }, mock: out.mock, costKrw: out.costKrw, model: out.model, usedToday: usage.count });
    } catch (error) {
      if (AI_ERRORS.has(error?.message)) return json(502, { error: error.message });
      if (error instanceof Anthropic.APIConnectionTimeoutError) return json(504, { error: "ai-timeout" });
      // Never log tokens or keys: only the error class and status.
      console.error("[instagram-carousel]", error?.name || "Error", error?.status || error?.message?.slice(0, 40));
      return json(502, { error: "ai-failed" });
    }
  };
}

export default createHandler();

export const config = { path: "/api/instagram-carousel" };
