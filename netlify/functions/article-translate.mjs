import Anthropic from "@anthropic-ai/sdk";
import { checkAdmin, claimDailyUsage, loadPublishedArticle } from "../lib/carouselAccess.js";
import { DEFAULT_MODEL } from "../lib/carouselAi.js";
import { TRANSLATE_LIMITS, buildTranslateRequest, parseGlossary, runTranslateAi } from "../lib/translateAi.js";

const MAX_BODY = 96 * 1024;
// Netlify ends synchronous functions at 60 s; the page sends short chunks.
const AI_TIMEOUT_MS = 55_000;
const AI_ERRORS = new Set(["ai-refused", "ai-truncated", "ai-bad-output"]);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function parseBody(text) {
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== "object" || !/^\d{1,6}$/.test(String(body.editionNo || ""))) return null;
  const { segments } = body;
  if (!Array.isArray(segments) || !segments.length || segments.length > TRANSLATE_LIMITS.maxSegments) return null;
  if (!segments.every((s) => s && typeof s.id === "string" && s.id.length <= 40 && typeof s.text === "string")) return null;
  if (segments.reduce((sum, s) => sum + s.text.length, 0) > TRANSLATE_LIMITS.maxChars) return null;
  return { editionNo: String(body.editionNo), segments: segments.map(({ id, text }) => ({ id, text })), glossary: parseGlossary(typeof body.glossary === "string" ? body.glossary : "") };
}

const defaultDeps = {
  env: process.env,
  checkAdmin,
  loadPublishedArticle,
  claimDailyUsage,
  createClient: (env) => (env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: AI_TIMEOUT_MS, maxRetries: 0 }) : null),
};

// Admin-only: translates numbered pieces of a published article into English.
// The page splits the article and puts the pieces back; nothing is stored here.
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

      const limit = Math.max(1, Number(deps.env.TRANSLATE_AI_DAILY_LIMIT) || 200);
      const usage = await deps.claimDailyUsage(token, { limit, counter: "translationAiUsage" });
      if (!usage.ok) return json(429, { error: "daily-limit", limit });

      const model = deps.env.TRANSLATE_AI_MODEL || deps.env.CAROUSEL_AI_MODEL || DEFAULT_MODEL;
      const out = await runTranslateAi(deps.createClient(deps.env), buildTranslateRequest({ segments: input.segments, glossary: input.glossary, article }, { model }), { segments: input.segments });
      return json(200, { translations: out.result, mock: out.mock, costKrw: out.costKrw, model: out.model, usedToday: usage.count });
    } catch (error) {
      if (AI_ERRORS.has(error?.message)) return json(502, { error: error.message });
      if (error instanceof Anthropic.APIConnectionTimeoutError) return json(504, { error: "ai-timeout" });
      // Never log tokens or keys: only the error class and status.
      console.error("[article-translate]", error?.name || "Error", error?.status || error?.message?.slice(0, 40));
      return json(502, { error: "ai-failed" });
    }
  };
}

export default createHandler();

export const config = { path: "/api/article-translate" };
