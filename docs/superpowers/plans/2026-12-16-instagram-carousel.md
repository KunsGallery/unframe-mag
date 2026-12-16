# Instagram Carousel Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 관리자가 발행된 기사에서 버튼 하나로 인스타 캐러셀(장 구성, 장별 문구, 디자인 PNG, 게시글 본문, 해시태그)을 AI로 만들고, 브라우저에서 0원으로 다듬고, 한 장만 AI로 다시 쓰게 한다.

**Architecture:** 순수 데이터 모듈(`carouselModel.js`)이 장 구조, 정규화, 기사 텍스트·이미지 추출을 맡고 함수와 화면이 함께 쓴다. Netlify 함수가 Firebase ID 토큰을 Firestore REST로 확인(규칙이 관리자만 통과)한 뒤 Anthropic SDK로 JSON 스키마 출력을 받는다. 화면은 기존 공유 카드 캔버스 헬퍼 위에 캐러셀 레이아웃 5종을 그리고, 결과는 Firestore `instagramCarousels/{editionNo}`에 저장한다.

**Tech Stack:** React 19 + Vite, Netlify Functions(.mjs, esbuild), `@anthropic-ai/sdk`, Firestore(web SDK + REST), Canvas 2D, node:test, @firebase/rules-unit-testing.

**Spec:** `docs/superpowers/specs/2026-12-16-instagram-carousel-design.md`

## Global Constraints

- 캔버스 크기 1080×1350, 브랜드 색 `#004aad`, 폰트 Pretendard, 하단 `magazine.unframe.kr` / `@unframe.kr`.
- 레이아웃 값은 정확히 `cover`, `photo`, `text`, `quote`, `outro`.
- 장 수 6~8장(AI 생성), 편집으로는 1~10장 허용.
- 모델 기본값 `claude-opus-5-5`, effort `medium`, 환경 변수 `CAROUSEL_AI_MODEL`로 변경. `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`.
- 키는 환경 변수 `ANTHROPIC_API_KEY`에서만 읽는다. 없으면 mock 응답(`mock: true`). 키 값을 로그·응답에 넣지 않는다.
- 하루 AI 호출 상한 기본 40회(`CAROUSEL_AI_DAILY_LIMIT`), 날짜 키는 한국 시간 `YYYY-MM-DD`.
- 관리자만: Firestore 규칙 `isAdmin()`이 `instagramCarousels`, `carouselAiUsage`의 읽기·쓰기를 맡는다.
- 해시태그는 `#` 없이 저장하고, 표시·복사할 때 붙인다. 중복 제거, 최대 30개.
- 편집 동작(문구·이미지·순서·레이아웃·추가·삭제·본문·해시태그)은 네트워크 AI 호출을 하지 않는다.
- 이미지 참조: 기사 본문 이미지 번호(0부터), 대표 사진은 `-1`, 없음은 `null`.

## Review Focus

- AI가 범위를 벗어난 `imageIndex`, 알 수 없는 레이아웃, 너무 긴 문구, 6~8장이 아닌 결과를 돌려줌 → 정규화가 고쳐서 화면이 깨지지 않는다(Task 1 테스트).
- 이미지가 CORS로 실패하거나 기사에 이미지가 없음 → `photo`/`cover`가 글자 배경으로 그려지고 내보내기가 된다(Task 4 테스트).
- "이 장만 다시 쓰기" 응답이 오기 전에 사용자가 그 장을 지우거나 다른 장을 고침 → 응답은 같은 `id`의 장에만 들어가고, 그 장이 없으면 버린다(Task 1 `replaceSlide` 테스트).
- 운영에서 키가 빠져 mock이 돌아옴 → 화면에 "예시 결과(AI 키 없음)" 배너가 보여 진짜 결과로 오인하지 않는다(Task 5).
- 저장하지 않은 편집이 있는 채로 닫기 → 확인을 묻는다(Task 5).

---

### Task 1: 캐러셀 데이터 모델

**Files:**
- Create: `src/lib/carouselModel.js`
- Test: `tests/carouselModel.test.mjs`

**Interfaces:**
- Produces:
  - `CAROUSEL_LAYOUTS = ["cover","photo","text","quote","outro"]`
  - `CAROUSEL_LIMITS = { minSlides: 1, maxSlides: 10, aiMinSlides: 6, aiMaxSlides: 8, heading: 60, body: 220, caption: 2000, hashtags: 30 }`
  - `extractArticleImages(contentHTML: string) -> Array<{ index: number, src: string, alt: string, context: string }>` — `<img>` 순서대로, `context`는 이미지 앞뒤 문단 텍스트 합계 최대 160자.
  - `articlePlainText(contentHTML: string, max = 12000) -> string` — 문단·제목 경계를 줄바꿈으로 남긴 평문. `readingMeta.stripHtml`과 달리 줄바꿈 유지.
  - `normalizeSlide(raw, { imageCount: number }) -> { id, layout, heading, body, imageIndex }` — 레이아웃 모르면 `text`, 문자열 자르기(한도), `imageIndex`는 정수이며 `-1 <= i < imageCount` 아니면 `null`, `id` 없으면 새로 만듦(`crypto.randomUUID()`).
  - `normalizeCarousel(raw, { imageCount, ai = false }) -> { slides, caption, hashtags }` — `ai: true`면 장 수를 6~8로 자름(6 미만은 그대로 두고 1 이상 보장), 아니면 1~10. 첫 장이 `cover`가 아니면 그대로 둔다(편집 자유).
  - `normalizeHashtags(value: string | string[]) -> string[]` — 공백·쉼표·`#`로 나누고 `#` 제거, 공백 제거, 대소문자 무시 중복 제거, 최대 30.
  - `formatHashtags(tags: string[]) -> string` — `"#a #b"`.
  - `moveSlide(slides, from, to) -> slides`, `replaceSlide(slides, id, next) -> slides`(그 `id`가 없으면 원래 배열 그대로), `insertSlide(slides, afterIndex, layout = "text") -> slides`, `removeSlide(slides, id) -> slides`(1장 남으면 그대로).

- [ ] **Step 1: Write the failing tests**

```js
test("normalizeSlide clamps unknown layout, long text and out-of-range image", () => {
  const s = normalizeSlide({ layout: "poster", heading: "가".repeat(80), body: "x", imageIndex: 7 }, { imageCount: 3 });
  assert.equal(s.layout, "text");
  assert.equal(s.heading.length <= 60, true);
  assert.equal(s.imageIndex, null);
  assert.ok(s.id);
});
test("normalizeSlide keeps cover image -1", () => {
  assert.equal(normalizeSlide({ layout: "cover", imageIndex: -1 }, { imageCount: 0 }).imageIndex, -1);
});
test("normalizeCarousel trims AI output to 8 slides", () => {
  const raw = { slides: Array.from({ length: 11 }, () => ({ layout: "text", heading: "h", body: "b" })), caption: "c", hashtags: ["#아트", "아트", "전시 "] };
  const c = normalizeCarousel(raw, { imageCount: 0, ai: true });
  assert.equal(c.slides.length, 8);
  assert.deepEqual(c.hashtags, ["아트", "전시"]);
});
test("replaceSlide ignores a slide that was deleted meanwhile", () => {
  const slides = [{ id: "a" }, { id: "b" }];
  assert.equal(replaceSlide(slides, "zz", { id: "zz" }), slides);
  assert.deepEqual(replaceSlide(slides, "b", { id: "b", body: "new" })[1].body, "new");
});
test("removeSlide keeps the last slide", () => {
  const one = [{ id: "a" }];
  assert.equal(removeSlide(one, "a"), one);
});
test("moveSlide reorders", () => {
  assert.deepEqual(moveSlide([{ id: "a" }, { id: "b" }, { id: "c" }], 0, 2).map((s) => s.id), ["b", "c", "a"]);
});
test("extractArticleImages returns order, alt and nearby text", () => {
  const html = "<p>앞 문단</p><figure><img src='https://res.cloudinary.com/x/a.jpg' alt='작품'></figure><p>뒤 문단</p><img src='b.jpg'>";
  const images = extractArticleImages(html);
  assert.equal(images.length, 2);
  assert.equal(images[0].alt, "작품");
  assert.match(images[0].context, /앞 문단/);
  assert.match(images[0].context, /뒤 문단/);
});
test("articlePlainText keeps paragraph breaks and caps length", () => {
  assert.equal(articlePlainText("<h2>제목</h2><p>하나</p><p>둘</p>"), "제목\n하나\n둘");
  assert.equal(articlePlainText(`<p>${"가".repeat(50)}</p>`, 10).length, 10);
});
test("formatHashtags", () => { assert.equal(formatHashtags(["a", "b"]), "#a #b"); });
```

- [ ] **Step 2: Run** `node --test tests/carouselModel.test.mjs` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement `src/lib/carouselModel.js`** — 정규식 기반 HTML 처리(함수와 브라우저 모두에서 돌아야 하므로 DOMParser 쓰지 않음). 엔티티는 `&amp; &lt; &gt; &quot; &#39; &nbsp;`만 풀어도 된다.
- [ ] **Step 4: Run** `node --test tests/carouselModel.test.mjs` — Expected: PASS.
- [ ] **Step 5: Commit** `git add src/lib/carouselModel.js tests/carouselModel.test.mjs && git commit -m "Add Instagram carousel data model"`

---

### Task 2: 프롬프트와 AI 호출

**Files:**
- Create: `netlify/lib/carouselAi.js`
- Modify: `package.json`, `package-lock.json` (`npm install @anthropic-ai/sdk`)
- Test: `tests/carouselAi.test.mjs`

**Interfaces:**
- Consumes: Task 1 `normalizeCarousel`, `normalizeSlide`, `articlePlainText`, `extractArticleImages`.
- Produces:
  - `buildArticleBrief(article) -> { title, subtitle, excerpt, category, tags, author, text, images: [{ index, alt, context }] }` — `article`는 Firestore 기사 평문 객체(`contentHTML` 포함).
  - `GENERATE_SCHEMA`, `SLIDE_SCHEMA` — JSON Schema(`additionalProperties: false`, 모든 필드 `required`). `imageIndex`는 `["integer","null"]`.
  - `buildGenerateRequest(brief, { model }) -> Anthropic messages params`
  - `buildRewriteRequest(brief, { slides, index, note }, { model }) -> params` — `brief.text`는 4000자로 줄여 보낸다(전체 재생성보다 싸게).
  - `runCarouselAi(client | null, params, { imageCount, kind: "generate" | "rewrite", brief }) -> { result, mock: boolean, usage, costKrw }` — `client`가 `null`이면 `mockResult(brief, kind)`.
  - `estimateCostKrw(model, usage) -> number` — 표: `claude-opus-5-5` 4/20, `claude-sonnet-5-5` 2/10, `claude-haiku-5-5` 0.1/0.5 ($/1M), 환율 1450, 모르는 모델은 opus 단가.

요청 형태(고정):

```js
{
  model, max_tokens: 16000,
  betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
  output_config: { effort: "medium", format: { type: "json_schema", schema } },
  system: CAROUSEL_SYSTEM_PROMPT,   // 고정 문자열, 캐시 친화적으로 앞에
  messages: [{ role: "user", content: JSON.stringify({ task, article: brief, ... }) }],
}
```

`client.beta.messages.create(params)`로 부르고, `stop_reason === "refusal"`이면 `Error("ai-refused")`, `max_tokens`면 `Error("ai-truncated")`. 응답의 첫 `text` 블록을 `JSON.parse` 후 정규화.

시스템 프롬프트(내용 고정, 문장은 다듬어도 됨): UNFRAME 매거진 인스타 편집자. 한국어 매거진 어조, 기사에 있는 사실만, 이모지 최소. 구성 6~8장: 1장 `cover`(짧은 후킹 문구 heading ≤ 24자, body는 기사 제목), 마지막 `outro`(body에 "전문은 프로필 링크에서"). 사진이 있으면 `photo`에 본문 이미지 번호를 쓰고 같은 이미지를 두 번 쓰지 않음. `quote`는 기사 원문 문장을 그대로. heading ≤ 40자(cover 24), body ≤ 180자. caption: 첫 줄 40자 이내 훅, 3~6문단, 끝에 "전문은 프로필 링크에서". hashtags 10~20개, `#` 없이, 기사 태그·카테고리·작가·전시명 위주. 다시 쓰기 작업에서는 지정한 한 장만 다시 쓰고 앞뒤 장과 겹치지 않게, `note`가 있으면 따름.

- [ ] **Step 1: Write the failing tests**

```js
test("generate request uses json schema, fallbacks and the article only", () => {
  const p = buildGenerateRequest(buildArticleBrief(article), { model: "claude-opus-5-5" });
  assert.equal(p.output_config.format.type, "json_schema");
  assert.equal(p.fallbacks, "default");
  assert.equal(p.output_config.effort, "medium");
  assert.equal("temperature" in p, false);
});
test("rewrite request carries current edited slides and shorter text", () => {
  const brief = buildArticleBrief({ ...article, contentHTML: `<p>${"가".repeat(9000)}</p>` });
  const p = buildRewriteRequest(brief, { slides: [{ id: "a", layout: "text", heading: "내가 고친 문구", body: "", imageIndex: null }], index: 0, note: "더 짧게" }, { model: "m" });
  const body = JSON.parse(p.messages[0].content);
  assert.equal(body.slides[0].heading, "내가 고친 문구");
  assert.ok(body.article.text.length <= 4000);
});
test("runCarouselAi without client returns a flagged mock built from the article", async () => {
  const out = await runCarouselAi(null, {}, { kind: "generate", brief: buildArticleBrief(article), imageCount: 1 });
  assert.equal(out.mock, true);
  assert.ok(out.result.slides.length >= 6);
  assert.equal(out.costKrw, 0);
});
test("runCarouselAi normalizes model JSON and reports cost", async () => {
  const fake = { beta: { messages: { create: async () => ({ stop_reason: "end_turn", model: "claude-opus-5-5", usage: { input_tokens: 1000, output_tokens: 1000 }, content: [{ type: "text", text: JSON.stringify({ slides: [{ layout: "photo", heading: "h", body: "b", imageIndex: 99 }], caption: "c", hashtags: ["a"] }) }] }) } } };
  const out = await runCarouselAi(fake, {}, { kind: "generate", brief: buildArticleBrief(article), imageCount: 1 });
  assert.equal(out.result.slides[0].imageIndex, null);
  assert.equal(out.costKrw, Math.round((1000 * 4 + 1000 * 20) / 1e6 * 1450));
});
test("refusal becomes ai-refused", async () => {
  const fake = { beta: { messages: { create: async () => ({ stop_reason: "refusal", content: [], usage: {} }) } } };
  await assert.rejects(runCarouselAi(fake, {}, { kind: "generate", brief: buildArticleBrief(article), imageCount: 0 }), /ai-refused/);
});
```

- [ ] **Step 2: Run** `node --test tests/carouselAi.test.mjs` — Expected: FAIL.
- [ ] **Step 3: `npm install @anthropic-ai/sdk` and implement `netlify/lib/carouselAi.js`.** mock은 기사 제목/요약/문단 앞부분으로 cover + text×4 + outro를 만들고, 이미지가 있으면 앞 2개 text를 photo로 바꾼다.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `git add netlify/lib/carouselAi.js tests/carouselAi.test.mjs package.json package-lock.json && git commit -m "Add carousel AI prompt and request builder"`

---

### Task 3: 함수, 권한, 사용 상한, Firestore 규칙

**Files:**
- Create: `netlify/lib/carouselAccess.js`, `netlify/functions/instagram-carousel.mjs`
- Modify: `firestore.rules`, `tests/firestore.rules.mjs`, `.env.example`(`ANTHROPIC_API_KEY=`, `CAROUSEL_AI_MODEL=`, `CAROUSEL_AI_DAILY_LIMIT=` 주석과 함께)
- Test: `tests/carouselAccess.test.mjs`

**Interfaces:**
- Consumes: Task 2 `buildArticleBrief`, `buildGenerateRequest`, `buildRewriteRequest`, `runCarouselAi`. `netlify/lib/publishedArticles.js`의 `PROJECT` 상수 패턴(필요하면 export 추가).
- Produces:
  - `kstDateKey(now = new Date()) -> "YYYY-MM-DD"`
  - `checkAdmin(idToken, editionNo, { fetch }) -> "ok" | "unauthorized" | "forbidden"` — `GET .../documents/instagramCarousels/{editionNo}` with `Authorization: Bearer`. 200·404 → ok, 401 → unauthorized, 403 → forbidden, 그 외 throw.
  - `claimDailyUsage(idToken, { limit, now, fetch }) -> { ok: boolean, count: number }` — `carouselAiUsage/{kstDateKey}` GET 후 `count+1`을 `PATCH ?updateMask.fieldPaths=count&updateMask.fieldPaths=updatedAt`(문서 없으면 생성). `count >= limit`이면 PATCH 없이 `{ ok: false }`.
  - `loadPublishedArticle(editionNo, { fetch }) -> article | null` — runQuery(status==published, editionNo==값)로 `contentHTML` 포함 전체 필드.
  - HTTP `POST /api/instagram-carousel` body `{ action: "generate", editionNo }` 또는 `{ action: "rewriteSlide", editionNo, slides, index, note? }` → 200 `{ result, mock, costKrw, model }`(`generate`: `{slides,caption,hashtags}`, `rewriteSlide`: `{ slide }`, 받은 장의 `id`를 그대로 유지). 오류: 405, 403(출처), 413(64KB 초과), 400 `invalid-request`, 401, 403 `forbidden`, 404 `article-not-found`, 429 `daily-limit`, 502 `ai-failed`/`ai-refused`/`ai-truncated`.
- 순서: 출처 → 크기 → 파싱 → `checkAdmin` → 기사 로드 → `claimDailyUsage` → AI. (권한 없는 요청은 사용량을 올리지 않는다.)

Firestore 규칙 추가:

```
match /instagramCarousels/{editionNo} { allow read, write: if isAdmin(); }
match /carouselAiUsage/{dayId} { allow read, write: if isAdmin(); }
```

- [ ] **Step 1: Write failing tests** (`tests/carouselAccess.test.mjs`, `fetch` 주입):

```js
test("kstDateKey uses Korea time", () => { assert.equal(kstDateKey(new Date("2026-12-16T16:30:00Z")), "2026-12-17"); });
test("checkAdmin maps 404 to ok and 403 to forbidden", async () => {
  assert.equal(await checkAdmin("t", "012", { fetch: async () => new Response("", { status: 404 }) }), "ok");
  assert.equal(await checkAdmin("t", "012", { fetch: async () => new Response("", { status: 403 }) }), "forbidden");
});
test("claimDailyUsage stops at the limit without writing", async () => {
  const calls = [];
  const fetch = async (url, init = {}) => { calls.push(init.method || "GET"); return new Response(JSON.stringify({ fields: { count: { integerValue: "40" } } }), { status: 200 }); };
  assert.deepEqual(await claimDailyUsage("t", { limit: 40, fetch }), { ok: false, count: 40 });
  assert.deepEqual(calls, ["GET"]);
});
test("handler rejects non-admins before touching usage or AI", async () => { /* import handler with injected deps (see Step 3) and assert 403 and no usage call */ });
```

규칙 테스트(`tests/firestore.rules.mjs`)에 추가: 관리자(`gallerykuns@gmail.com`, verified)는 `instagramCarousels/006` 쓰기·읽기 성공, 에디터·독자·비로그인은 읽기·쓰기 실패, `carouselAiUsage/2026-12-16`도 같은 규칙.

- [ ] **Step 2: Run** `node --test tests/carouselAccess.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement.** 함수 파일은 `export function createHandler(deps)`와 `export default createHandler(defaultDeps)`로 나눠 테스트에서 `fetch`, `anthropic` 클라이언트, `env`를 주입한다. 클라이언트는 `env.ANTHROPIC_API_KEY`가 있을 때만 `new Anthropic({ apiKey })`, 없으면 `null`(mock). `export const config = { path: "/api/instagram-carousel" }`. 오류 로그에 토큰·키를 남기지 않는다.
- [ ] **Step 4: Run** `npm test` — Expected: PASS. 규칙 테스트는 `npx firebase emulators:exec --only firestore "FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --test tests/firestore.rules.mjs"`(CI와 같은 명령, 로컬에 firebase CLI 없으면 CI에서 확인).
- [ ] **Step 5: Commit** `git add netlify/lib/carouselAccess.js netlify/functions/instagram-carousel.mjs firestore.rules tests/carouselAccess.test.mjs tests/firestore.rules.mjs .env.example && git commit -m "Add admin-only carousel AI function and rules"`

---

### Task 4: 캐러셀 캔버스 레이아웃

**Files:**
- Create: `src/lib/carouselCanvas.js`
- Modify: `src/lib/shareCard.js` (`drawCover`, `drawLines`를 export, 동작 변경 없음)
- Test: `tests/carouselCanvas.test.mjs`

**Interfaces:**
- Consumes: `shareCard.js`의 `wrapText`, `clampLines`, `fitText`, `drawCover`, `drawLines`, `loadCardImage`, `ensureCardFonts`, `canvasToBlob`; Task 1 slide 형태.
- Produces:
  - `CAROUSEL_SIZE = { width: 1080, height: 1350 }`
  - `resolveSlideImage(slide, { cover, images }) -> HTMLImageElement | null` — `-1` → cover, 정수 → images[i], 그 외 null.
  - `effectiveLayout(slide, image) -> layout` — `photo`인데 이미지 없으면 `text`. `cover`는 이미지 없으면 브랜드 색 바탕으로 그린다(레이아웃 유지).
  - `drawCarouselSlide(ctx, { slide, index, total, image, title, category, categoryNumber }) -> void`
  - `carouselFileName(editionNo, index) -> "unframe-012-carousel-01.png"`

레이아웃 규칙: 모든 장 브랜드 줄(U# 왼쪽, 카테고리·No. 오른쪽) + 오른쪽 아래 `index+1/total`, 하단 사이트 줄은 `cover`와 `outro`에만. `cover`: 사진 + 공유 카드와 같은 그라데이션, heading 최대 96px 굵게, body(기사 제목) 40px, 오른쪽 아래 "넘겨 보기 →". `photo`: 사진 + 하단 그라데이션, heading 52px, body 34px 최대 4줄. `text`: `#004aad` 바탕, heading 56px, 64×4 흰 줄, body `fitText` 34~44px. `quote`: 흰 바탕 `#111` 글자, 큰 `“` 브랜드 색 160px, body `fitText` 44~64px, heading은 출처 26px. `outro`: `#004aad` 바탕, heading 64px 가운데 정렬, body 34px, 아래 기사 제목·`magazine.unframe.kr`.

- [ ] **Step 1: Write failing tests** (가짜 ctx 기록기로):

```js
test("photo without image falls back to text", () => { assert.equal(effectiveLayout({ layout: "photo" }, null), "text"); });
test("resolveSlideImage maps -1 to cover", () => { const c = {}; assert.equal(resolveSlideImage({ imageIndex: -1 }, { cover: c, images: [] }), c); });
test("every layout draws the page counter", () => {
  for (const layout of ["cover", "photo", "text", "quote", "outro"]) {
    const ctx = recorder();
    drawCarouselSlide(ctx, { slide: { layout, heading: "제목", body: "본문", imageIndex: null }, index: 1, total: 7, image: null, title: "T", category: "REVIEW" });
    assert.ok(ctx.texts.includes("2/7"), layout);
  }
});
test("carouselFileName pads", () => { assert.equal(carouselFileName("012", 0), "unframe-012-carousel-01.png"); });
```

(`recorder()`는 `measureText: (t) => ({ width: t.length * 20 })`, `fillText`로 텍스트 수집, 나머지 메서드는 no-op, `createLinearGradient`는 `{ addColorStop(){} }`.)

- [ ] **Step 2: Run** `node --test tests/carouselCanvas.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — Expected: PASS (기존 shareCard 테스트 포함).
- [ ] **Step 5: Commit** `git add src/lib/carouselCanvas.js src/lib/shareCard.js tests/carouselCanvas.test.mjs && git commit -m "Draw Instagram carousel slide layouts"`

---

### Task 5: 캐러셀 스튜디오 화면과 기사 화면 연결

**Files:**
- Create: `src/lib/carouselApi.js`, `src/hooks/useCategoryNumber.js`, `src/components/view/CarouselStudio.jsx`, `src/components/view/CarouselSlideEditor.jsx`
- Modify: `src/components/view/ShareCardDialog.jsx`(카테고리 번호 계산을 `useCategoryNumber`로 옮김, 동작 동일), `src/Pages/ViewPage.jsx`, `src/styles/view.css`

**Interfaces:**
- Consumes: Task 1 전부, Task 3 HTTP 계약, Task 4 전부, `db`, `auth`(`src/firebase/config`), `getCoverImageUrl`, `getOptimizedImageUrl`.
- Produces:
  - `useCategoryNumber(article) -> { status: "loading" | "ready", value: number | null }`
  - `loadCarousel(editionNo) -> carousel | null`, `saveCarousel(editionNo, carousel, user) -> Promise` (`updatedAt: serverTimestamp()`, `updatedBy: user.email`, `version: 1`)
  - `requestCarouselAi(body) -> { result, mock, costKrw, model }` — `auth.currentUser.getIdToken()`로 Bearer, 오류 코드를 한국어 메시지로 바꾼 `Error`(`daily-limit` → "오늘 AI 사용 한도에 도달했어요.", `forbidden` → "관리자만 쓸 수 있어요.", 그 외 "AI가 응답하지 못했어요. 잠시 뒤 다시 시도해 주세요.")
  - `<CarouselStudio article user onClose onToast />`

동작:
- 열면 `loadCarousel`. 없으면 빈 상태에 "AI로 만들기 (약 100~150원)" 버튼.
- 생성 결과와 `mock`, `costKrw`를 보여 준다. `mock`이면 상단 고정 배너 "예시 결과예요. AI 키가 설정되지 않았어요."
- 이미지: 대표 사진(`getCoverImageUrl(article,{width:1600,format:"jpg"})`)과 `extractArticleImages(article.contentHTML)`의 각 `src`를 `getOptimizedImageUrl(src,{width:1600,format:"jpg"})`로 `loadCardImage`. 실패한 것은 null.
- 왼쪽 썸네일 줄(작은 캔버스, 위·아래 이동, 삭제, 다음에 추가), 가운데 큰 캔버스, 오른쪽 `CarouselSlideEditor`(레이아웃 선택, heading·body 입력과 글자 수, 이미지 선택 그리드: 없음/대표/본문 n, "이 장만 다시 쓰기" + 선택 메모 입력).
- 다시 쓰기: 그 장의 `id`를 기억하고 버튼을 그 장에서만 잠근다. 응답은 `replaceSlide(slides, id, { ...normalizeSlide(result.slide), id })`.
- 아래: 게시글 본문 textarea(2000자), 해시태그 입력(쉼표·공백 구분, 칩 표시), "본문 복사", "해시태그 복사", "본문+해시태그 복사"(`caption + "\n\n" + formatHashtags`).
- 하단: "저장", "PNG 전체 저장"(장마다 오프스크린 캔버스 → `canvasToBlob` → 순서대로 다운로드, 300ms 간격), "공유"(`navigator.canShare({files})`가 되면 한 번에, 아니면 저장으로), "AI로 처음부터 다시 만들기"(confirm에 비용 표시).
- 변경 여부 `dirty`를 추적해 닫을 때 `confirm("저장하지 않은 수정이 있어요. 닫을까요?")`.
- 편집 경로에서는 `requestCarouselAi`를 부르지 않는다.
- `ViewPage`: `isAdmin && article.status === "published"`일 때 공유 버튼 근처(기존 `canEditArticle` 관리 영역, `ViewPage.jsx:566` 부근)에 "인스타 캐러셀" 버튼. `CarouselStudio`는 `React.lazy`로 불러 독자 번들 크기를 늘리지 않는다.
- 스타일은 `uf-share-card` 대화상자 패턴을 따라 `uf-carousel-studio` 접두사, 모바일에서는 세로 쌓기.

- [ ] **Step 1: Implement `useCategoryNumber` and switch `ShareCardDialog` to it; run** `npm test && npm run lint` — Expected: PASS (shareCard 테스트 변화 없음).
- [ ] **Step 2: Implement `carouselApi.js`, `CarouselSlideEditor.jsx`, `CarouselStudio.jsx`, CSS, ViewPage 버튼.**
- [ ] **Step 3: Run** `npm run lint && npm run build` — Expected: 둘 다 성공, `CarouselStudio`가 별도 청크로 나옴.
- [ ] **Step 4: Browser check** (`netlify dev`가 없으면 `npm run dev` + 함수는 mock 경로 확인을 위해 `npx netlify dev` 사용): 관리자로 발행 기사 열기 → 버튼 → AI로 만들기(mock 배너 확인) → 문구 수정 시 네트워크에 `/api/instagram-carousel` 요청이 없는지 → 3번 장 "이 장만 다시 쓰기" 중 2번 장 수정해도 2번 유지 → 장 이동·삭제·추가 → 저장 후 닫고 다시 열어 복원 → PNG 전체 저장 파일 이름·개수. 비관리자 계정은 버튼이 없어야 한다.
- [ ] **Step 5: Commit** `git add src/lib/carouselApi.js src/hooks/useCategoryNumber.js src/components/view/CarouselStudio.jsx src/components/view/CarouselSlideEditor.jsx src/components/view/ShareCardDialog.jsx src/Pages/ViewPage.jsx src/styles/view.css && git commit -m "Add Instagram carousel studio to the article page"`

---

### Task 6: 운영 문서

**Files:**
- Modify: `docs/operations.md`

- [ ] **Step 1:** "인스타 캐러셀" 절 추가: Netlify 환경 변수 3개(이름과 의미만), 키가 없으면 예시 결과가 나온다는 점, 하루 상한 조정법, 모델 변경법과 예상 비용, 사용량 문서 위치(`carouselAiUsage`).
- [ ] **Step 2: Commit** `git add docs/operations.md && git commit -m "Document Instagram carousel operations"`
