// Prompt, schemas and the single Claude call behind /api/instagram-carousel.
// The client is injected (null = mock) so tests and keyless local runs cost nothing.
import { CAROUSEL_LAYOUTS, articlePlainText, extractArticleImages, normalizeCarousel, normalizeSlide } from '../../src/lib/carouselModel.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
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

원칙
- 한국어, 차분하고 밀도 있는 매거진 어조. 과장, 감탄사 남발, 이모지는 쓰지 않습니다(게시글 본문에서도 최대 1~2개).
- 사실은 기사에 있는 것만 씁니다. 날짜, 장소, 이름을 지어내지 않습니다.
- 각 장은 한 가지 생각만 담고, 다음 장을 넘기고 싶게 만듭니다.

장 구성(전체 생성)
- 6~8장. 1장은 layout "cover", 마지막 장은 layout "outro".
- cover: heading은 24자 이내의 후킹 문구, body는 기사 제목. imageIndex는 -1(대표 사진).
- photo: 기사 본문 이미지를 보여 주는 장. imageIndex에 이미지 번호(index)를 넣고, 같은 이미지를 두 번 쓰지 않습니다. 이미지 설명과 주변 문장(context)에 맞는 문구를 씁니다. 이미지가 없으면 photo를 쓰지 않습니다.
- text: 맥락, 핵심 내용. imageIndex는 null.
- quote: 기사 원문 문장을 고치지 않고 그대로 body에 넣고, heading에는 말한 사람이나 출처를 짧게 씁니다. imageIndex는 null.
- outro: heading은 짧은 마무리 문장, body는 "전문은 프로필 링크에서". imageIndex는 null.
- heading은 40자 이내(cover 24자), body는 180자 이내.

게시글(caption)
- 첫 줄은 40자 이내의 훅으로, 인스타그램의 "더 보기" 앞에서 끝나야 합니다.
- 3~6개의 짧은 문단, 마지막 줄은 "전문은 프로필 링크에서".
- 해시태그는 caption에 넣지 않습니다.

해시태그(hashtags)
- 10~20개, '#' 없이, 띄어쓰기 없이. 기사 태그, 카테고리, 작가·전시·공간 이름, 관련 미술 키워드 위주. 중복 없이.

한 장 다시 쓰기(task "rewriteSlide")
- slideNumber 번째 장 하나만 새로 씁니다. 다른 장들은 사람이 고친 최신 내용이니 그 흐름에 맞추고 앞뒤 장과 내용이 겹치지 않게 합니다.
- 기존 장의 layout을 유지하는 것을 기본으로 하되, 더 나은 경우에만 바꿉니다. note가 있으면 따릅니다.`;

export function buildArticleBrief(article = {}) {
  const images = extractArticleImages(article.contentHTML).map(({ index, alt, context }) => ({ index, alt, context }));
  return {
    title: String(article.title || ''),
    subtitle: String(article.subtitle || ''),
    excerpt: String(article.excerpt || ''),
    category: String(article.category || ''),
    tags: Array.isArray(article.tags) ? article.tags.map(String) : [],
    author: String(article.author || ''),
    hasCover: !!(article.coverMedium || article.coverThumb || article.cover),
    text: articlePlainText(article.contentHTML, FULL_TEXT_MAX),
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

export function buildGenerateRequest(brief, { model = DEFAULT_MODEL } = {}) {
  return baseRequest(model, GENERATE_SCHEMA, { task: 'generate', article: brief });
}

export function buildRewriteRequest(brief, { slides, index, note = '' }, { model = DEFAULT_MODEL } = {}) {
  const current = slides.map(({ layout, heading, body, imageIndex }) => ({ layout, heading, body, imageIndex }));
  return baseRequest(model, SLIDE_SCHEMA, {
    task: 'rewriteSlide',
    slideNumber: index + 1,
    note: String(note || '').slice(0, 300),
    slides: current,
    article: { ...brief, text: brief.text.slice(0, REWRITE_TEXT_MAX) },
  });
}

export function estimateCostKrw(model, usage = {}) {
  const [input, output] = PRICES[model] || PRICES[DEFAULT_MODEL];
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
function mockResult(brief, kind, target) {
  if (kind === 'rewrite') {
    const base = target || { layout: 'text', heading: '', body: '', imageIndex: null };
    return { slide: normalizeSlide({ ...base, body: `[예시] ${firstSentences(brief.excerpt || brief.text, 120)}` }) };
  }
  const paragraphs = brief.text.split('\n').filter((line) => line.length > 20);
  const pick = (i) => firstSentences(paragraphs[i] || brief.excerpt || brief.title, 150);
  const slides = [
    { layout: 'cover', heading: firstSentences(brief.subtitle || brief.title, 24), body: brief.title, imageIndex: brief.hasCover ? -1 : null },
    { layout: 'text', heading: '어떤 이야기인가', body: firstSentences(brief.excerpt || pick(0), 150), imageIndex: null },
    { layout: 'text', heading: '', body: pick(1), imageIndex: null },
    { layout: 'text', heading: '', body: pick(2), imageIndex: null },
    { layout: 'quote', heading: brief.author, body: firstSentences(pick(3), 120), imageIndex: null },
    { layout: 'outro', heading: brief.title, body: '전문은 프로필 링크에서', imageIndex: null },
  ];
  brief.images.slice(0, 2).forEach((image, i) => {
    Object.assign(slides[2 + i], { layout: 'photo', heading: image.alt || slides[2 + i].heading, imageIndex: image.index });
  });
  return {
    slides,
    caption: `${brief.title}\n\n${brief.excerpt || pick(0)}\n\n전문은 프로필 링크에서`,
    hashtags: ['unframe', '언프레임', ...brief.tags, brief.category].filter(Boolean),
  };
}

export async function runCarouselAi(client, params, { kind, brief, imageCount, target } = {}) {
  const shape = (raw) => (kind === 'rewrite'
    ? { slide: normalizeSlide(raw.slide || raw, { imageCount }) }
    : normalizeCarousel(raw, { imageCount, ai: true }));

  if (!client) return { result: shape(mockResult(brief, kind, target)), mock: true, usage: null, costKrw: 0, model: 'mock' };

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
