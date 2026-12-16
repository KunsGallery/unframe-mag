// Prompt, schemas and the single Claude call behind /api/instagram-carousel.
// The client is injected (null = mock) so tests and keyless local runs cost nothing.
import {
  BAIT_PHRASES,
  CAROUSEL_LAYOUTS,
  MAGAZINE_CTA_LINE,
  SLIDE_RANGES,
  applyMagazineCta,
  articlePlainText,
  extractArticleImages,
  normalizeCarousel,
  normalizeSlide,
  resolveSlideRange,
} from '../../src/lib/carouselModel.js';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';
const USD_TO_KRW = 1450;
// $ per 1M tokens (input, output).
const PRICES = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};
const FULL_TEXT_MAX = 12000;
const REWRITE_TEXT_MAX = 4000;

const SLIDE_PROPERTIES = {
  layout: { type: 'string', enum: CAROUSEL_LAYOUTS },
  heading: { type: 'string' },
  body: { type: 'string' },
  imageIndex: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
};
export const SLIDE_SCHEMA = {
  type: 'object',
  properties: SLIDE_PROPERTIES,
  required: Object.keys(SLIDE_PROPERTIES),
  additionalProperties: false,
};
export const GENERATE_SCHEMA = {
  type: 'object',
  properties: {
    slides: { type: 'array', items: SLIDE_SCHEMA },
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
  required: ['slides', 'caption', 'hashtags'],
  additionalProperties: false,
};

// Fixed text first so repeated calls share a cacheable prefix.
export const CAROUSEL_SYSTEM_PROMPT = `당신은 미술 매거진 UNFRAME(@unframe.kr)의 인스타그램 편집자입니다. 발행된 기사를 인스타그램 캐러셀(1080×1350 이미지 여러 장)과 게시글로 옮깁니다.

목표
- 캐러셀만 넘겨 봐도 기사의 핵심을 피드 안에서 모두 얻을 수 있어야 합니다. 정보를 숨겨 두고 링크로 유도하지 않습니다.
- 매거진 안내는 마지막 장(outro)과 게시글 마지막 줄 두 곳에만 "${MAGAZINE_CTA_LINE}" 한 줄로 넣습니다. 다른 장과 본문 중간에는 링크·전문·매거진 안내를 쓰지 않습니다.

어조
- 한국어, 차분하고 밀도 있는 매거진 문장. 평서문 위주, 과장 없이 구체적으로. 이모지는 쓰지 않습니다.
- 사실은 기사에 있는 것만 씁니다. 날짜, 장소, 이름, 숫자를 지어내지 않습니다.
- 금지 표현(낚시형): ${BAIT_PHRASES.map((phrase) => `"${phrase}"`).join(', ')}. 질문으로 궁금증만 걸어 두는 문장, 느낌표, "이유는?" 같은 끊긴 문장도 쓰지 않습니다.

톤 예시 (어조만 참고하고 문장을 그대로 쓰지 마세요)
- 좋은 표지: "그림은 벽이 아니라 바닥에서 시작됐다" (기사 속 문장 인용) / "경계 없이 펼쳐지는 유쾌한 조합" (기사 제목 그대로)
- 좋은 본문: "작가는 5년 동안 같은 창가에서 같은 나무를 그렸다. 달라진 것은 빛이 들어오는 방향뿐이다."
- 좋은 마무리: "익숙한 재료가 낯선 표정을 얻는 순간을 오래 바라보게 되는 전시다."
- 나쁜 예: "이 작가의 비밀, 알고 계셨나요?!" / "충격적인 전시가 온다" / "끝까지 보면 소름" / "그 이유는 다음 장에서"

장 수
- 요청의 slideCount(min~max) 안에서 정합니다. 글이 짧거나 새로 전할 내용이 부족하면 억지로 채우지 말고 장을 줄입니다. 이때는 min보다 적어도 되지만 최소 3장(표지, 내용 1장 이상, 마무리)입니다.
- 1장은 layout "cover", 마지막 장은 layout "outro"입니다.

반복 금지
- 장마다 새 정보나 새 문장이 정확히 하나씩 있어야 합니다. 앞 장 내용을 바꿔 쓰거나 요약해 다시 말하지 않습니다.
- 같은 사실, 같은 인용, 같은 형용사를 두 장 이상에 쓰지 않습니다. 표지 문구를 다른 장에서 반복하지 않습니다.
- 게시글 본문도 장의 문장을 그대로 옮기지 말고, 캐러셀을 보충하는 맥락(누구의, 어디서, 왜)을 씁니다.

layout별 규칙
- cover: 담백하게. heading은 기사 속 인상적인 문장을 고치지 않고 짧게 인용(36자 이내)하거나 기사 제목을 그대로 씁니다. body는 기사 제목(heading이 제목이면 부제나 작가·전시명). imageIndex는 -1(대표 사진).
- photo: 기사 본문 이미지를 보여 주는 장. imageIndex에 이미지 번호(index)를 넣고 같은 이미지를 두 번 쓰지 않습니다. 이미지 설명과 주변 문장(context)에 맞는 구체적인 문구를 씁니다. 이미지가 없으면 쓰지 않습니다.
- text: 맥락과 핵심 내용. imageIndex는 null.
- quote: 기사 원문 문장을 고치지 않고 그대로 body에 넣고, heading에는 말한 사람이나 출처를 짧게 씁니다. imageIndex는 null.
- outro: heading은 기사 전체를 닫는 짧은 문장(요약 반복 금지), body는 "${MAGAZINE_CTA_LINE}". imageIndex는 null.
- heading은 40자 이내(cover 36자), body는 180자 이내.

매거진 유도(cta)
- "soft": 위 두 곳에 안내 한 줄만 둡니다. outro heading은 내용을 닫는 문장입니다.
- "strong": 위 두 곳은 같고, 추가로 outro heading과 게시글 마지막 줄 바로 앞 한 문장에서 전문에만 있는 것을 구체적으로 알려 줍니다(예: "작가 인터뷰 전문과 작품 열두 점은 매거진에"). 낚시형 표현은 여전히 금지입니다.

게시글(caption)
- 첫 줄은 40자 이내로, 인스타그램의 "더 보기" 앞에서 끝나는 담백한 한 문장.
- 2~4개의 짧은 문단, 마지막 줄은 "${MAGAZINE_CTA_LINE}". 해시태그는 넣지 않습니다.

해시태그(hashtags)
- 10~20개, '#' 없이, 띄어쓰기 없이. 기사 태그, 카테고리, 작가·전시·공간 이름, 관련 미술 키워드 위주. 중복 없이.

한 장 다시 쓰기(task "rewriteSlide")
- slideNumber 번째 장 하나만 새로 씁니다. 다른 장들은 사람이 고친 최신 내용이니 그 흐름에 맞추고, 다른 장과 겹치지 않는 새 정보나 새 문장을 씁니다.
- 기존 장의 layout을 유지하는 것을 기본으로 하되, 더 나은 경우에만 바꿉니다. note가 있으면 따릅니다. cta 규칙도 그대로 지킵니다.`;

export function buildArticleBrief(article = {}) {
  const fullText = articlePlainText(article.contentHTML, Infinity);
  const images = extractArticleImages(article.contentHTML).map(({ index, alt, context }) => ({ index, alt, context }));
  return {
    title: String(article.title || ''),
    subtitle: String(article.subtitle || ''),
    excerpt: String(article.excerpt || ''),
    category: String(article.category || ''),
    tags: Array.isArray(article.tags) ? article.tags.map(String) : [],
    author: String(article.author || ''),
    hasCover: !!(article.coverMedium || article.coverThumb || article.cover),
    length: fullText.length,
    text: fullText.slice(0, FULL_TEXT_MAX),
    images,
  };
}

const baseRequest = (model, schema, content) => ({
  model,
  max_tokens: 16000,
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
  output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
  system: CAROUSEL_SYSTEM_PROMPT,
  messages: [{ role: 'user', content: JSON.stringify(content) }],
});

const ctaLevel = (cta) => (cta === 'strong' ? 'strong' : 'soft');

export function buildGenerateRequest(brief, { model = DEFAULT_MODEL, slideRange = 'auto', cta = 'soft' } = {}) {
  const range = SLIDE_RANGES[resolveSlideRange(slideRange, brief.length)];
  return baseRequest(model, GENERATE_SCHEMA, { task: 'generate', slideCount: range, cta: ctaLevel(cta), article: brief });
}

export function buildRewriteRequest(brief, { slides, index, note = '', cta = 'soft' }, { model = DEFAULT_MODEL } = {}) {
  const current = slides.map(({ layout, heading, body, imageIndex }) => ({ layout, heading, body, imageIndex }));
  return baseRequest(model, SLIDE_SCHEMA, {
    task: 'rewriteSlide',
    slideNumber: index + 1,
    cta: ctaLevel(cta),
    note: String(note || '').slice(0, 300),
    slides: current,
    article: { ...brief, text: brief.text.slice(0, REWRITE_TEXT_MAX) },
  });
}

export function estimateCostKrw(model, usage = {}) {
  // Unknown models are priced like Opus so the estimate errs high.
  const [input, output] = PRICES[model] || PRICES['claude-opus-5-5'];
  const inputTokens = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) * 1.25 + (usage.cache_read_input_tokens || 0) * 0.1;
  return Math.round(((inputTokens * input + (usage.output_tokens || 0) * output) / 1e6) * USD_TO_KRW);
}

const firstSentences = (text, max) => {
  const clean = text.replace(/\n+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('다. '), cut.lastIndexOf(' '));
  return `${cut.slice(0, stop > max * 0.5 ? stop + 1 : max).trim()}…`;
};

// Keyless stand-in built from the article itself, so the studio is usable locally.
function mockResult(brief, kind, target, slideRange) {
  if (kind === 'rewrite') {
    const base = target || { layout: 'text', heading: '', body: '', imageIndex: null };
    return { slide: normalizeSlide({ ...base, body: base.layout === 'outro' ? MAGAZINE_CTA_LINE : `[예시] ${firstSentences(brief.excerpt || brief.text, 120)}` }) };
  }
  const range = SLIDE_RANGES[resolveSlideRange(slideRange, brief.length)];
  const paragraphs = brief.text.split('\n').filter((line) => line.length > 20);
  const middle = Array.from({ length: range.max - 2 }, (_, i) => ({
    layout: 'text', heading: '', body: firstSentences(paragraphs[i] || brief.excerpt || brief.title, 150), imageIndex: null,
  }));
  brief.images.slice(0, Math.min(2, middle.length)).forEach((image, i) => {
    Object.assign(middle[i], { layout: 'photo', heading: image.alt, imageIndex: image.index });
  });
  return {
    slides: [
      { layout: 'cover', heading: brief.title, body: brief.subtitle || brief.title, imageIndex: brief.hasCover ? -1 : null },
      ...middle,
      { layout: 'outro', heading: brief.title, body: MAGAZINE_CTA_LINE, imageIndex: null },
    ],
    caption: `${brief.title}\n\n${brief.excerpt || firstSentences(brief.text, 150)}`,
    hashtags: ['unframe', '언프레임', ...brief.tags, brief.category].filter(Boolean),
  };
}

export async function runCarouselAi(client, params, { kind, brief, imageCount, target, slideRange = 'auto' } = {}) {
  const maxSlides = SLIDE_RANGES[resolveSlideRange(slideRange, brief.length)].max;
  const shape = (raw) => {
    if (kind !== 'rewrite') return applyMagazineCta(normalizeCarousel(raw, { imageCount, maxSlides }));
    const slide = normalizeSlide(raw.slide || raw, { imageCount });
    return { slide: slide.layout === 'outro' ? { ...slide, body: MAGAZINE_CTA_LINE } : slide };
  };

  if (!client) return { result: shape(mockResult(brief, kind, target, slideRange)), mock: true, usage: null, costKrw: 0, model: 'mock' };

  const response = await client.beta.messages.create(params);
  if (response.stop_reason === 'refusal') throw new Error('ai-refused');
  if (response.stop_reason === 'max_tokens') throw new Error('ai-truncated');
  const text = (response.content || []).find((block) => block.type === 'text')?.text;
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('ai-bad-output'); }
  if (!parsed || typeof parsed !== 'object') throw new Error('ai-bad-output');
  const model = response.model || params.model;
  return { result: shape(parsed), mock: false, usage: response.usage || null, costKrw: estimateCostKrw(model, response.usage), model };
}
