// Treat both pasted links and HTML from older editions as untrusted. No stored
// iframe URL, query parameter or autoplay flag is ever passed through verbatim.
export function safeURL(input) {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!value || value.length > 2048 || /[\s\\]/u.test(value) || value.startsWith("/") ||
      [...value].some((character) => character.charCodeAt(0) < 32)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
}

const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);
const validId = (value) => typeof value === "string" && /^[\w-]{1,128}$/.test(value);

export function parseMusicLink(input, { theme = "0" } = {}) {
  const u = safeURL(input);
  if (!u) return null;
  const path = u.pathname.replace(/\/$/, "");
  if (u.hostname === "open.spotify.com") {
    const match = path.match(/^\/(?:intl-[a-z]{2}\/)?(?:embed\/)?(track|playlist|album|episode|show|artist)\/([a-zA-Z0-9]{1,64})$/i);
    if (!match) return null;
    const kind = match[1].toLowerCase(), id = match[2];
    const url = `https://open.spotify.com/${kind}/${id}`;
    const embedUrl = `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=${theme === "1" ? "1" : "0"}`;
    return { provider: "spotify", kind, id, url, embedUrl };
  }
  if (youtubeHosts.has(u.hostname)) {
    const short = u.hostname === "youtu.be";
    const series = !short && ["/playlist", "/embed/videoseries"].includes(path);
    const video = short ? path.slice(1) : path === "/watch" ? u.searchParams.get("v")
      : path.match(/^\/(?:embed|shorts|live)\/([\w-]+)$/)?.[1];
    const list = u.searchParams.get("list");
    if (!series && !validId(video) && !(path === "/watch" && !short && !video && list)) return null;
    if ((series || list !== null) && !validId(list)) return null;
    const host = u.hostname === "music.youtube.com" ? u.hostname : "www.youtube.com";
    const id = list || video;
    const target = series || !video ? "videoseries" : video;
    const url = series || !video ? `https://${host}/playlist?list=${list}`
      : `https://${host}/watch?v=${video}${list ? "&list=" + list : ""}`;
    const embedUrl = `https://www.youtube.com/embed/${target}${list ? "?list=" + list : ""}`;
    return { provider: "youtube", kind: list ? "playlist" : "track", id, url, embedUrl };
  }
  if (u.hostname === "up.unframe.kr") {
    const track = path.match(/^\/(?:tracks|share\/track|og\/track)\/([\w-]+)$/)?.[1];
    const shared = path.match(/^\/playlist\/([\w-]+)$/)?.[1];
    const queryTrack = /^$|^\/(?:tracks|library|exhibitions\/[^/]+)$/.test(path) && u.searchParams.get("track");
    const playlist = !path && u.searchParams.get("playlist");
    const id = track || queryTrack || shared || playlist;
    if (!validId(id)) return null;
    if (track || queryTrack) return { provider: "up", kind: "track", id, url: "https://up.unframe.kr/tracks/" + id, embedUrl: "" };
    const url = "https://up.unframe.kr/" + (shared ? "playlist/" : "?playlist=") + id;
    return { provider: "up", kind: "playlist", id, url, shared: !!shared, embedUrl: "" };
  }
  return null;
}

// UP's /playlist/:id points to a listener's shared list, not its public catalog.
export function playableMusicLink(input, options) {
  const source = parseMusicLink(input, options);
  return source?.shared ? null : source;
}

export function toEmbedURL(kind, input, options) {
  const source = playableMusicLink(input, options);
  return source && !(kind === "podcast" && source.provider === "up")
    ? { ok: true, ...source }
    : { ok: false, embedUrl: "", reason: input ? "UNSUPPORTED_URL" : "EMPTY" };
}

export const defaultEmbedHeight = (kind) => kind === "podcast" ? 152 : 352;
export const canAutoplay = (source) => ["up", "youtube"].includes(source?.provider);

export function playerLayout(attrs, source) {
  const height = Number(attrs.height) || defaultEmbedHeight(attrs.kind);
  return {
    height: Math.max(source?.provider === "youtube" ? 200 : 152, Math.min(720, Math.round(height))),
    size: ["small", "medium", "full"].includes(attrs.size) ? attrs.size : "full",
    align: ["left", "center", "right"].includes(attrs.align) ? attrs.align : "center",
    autoplay: canAutoplay(source) && (attrs.autoplay === true || attrs.autoplay === "true"),
  };
}

// Only an entire link/card becomes a player. A sentence, a linked illustration,
// or two unrelated links in the same paragraph retain their editorial meaning.
export function legacyMusicBlock(node) {
  const card = node.type === "ufLinkCard";
  if (!card && (node.type !== "paragraph" || node.content?.length !== 1 || node.content[0].type !== "text")) return null;
  const text = card ? node.attrs?.title : node.content[0].text;
  const link = card ? node.attrs?.url : node.content[0].marks?.find((mark) => mark.type === "link")?.attrs?.href;
  const source = playableMusicLink(link || text);
  if (!source) return null;
  return {
    url: source.url, embedUrl: source.embedUrl, align: node.attrs?.textAlign || "center",
    caption: text && text !== link && !parseMusicLink(text) ? text.slice(0, 200) : "",
  };
}

// Public UP catalog only. Prefer UP's own smaller Archive MP3 derivative,
// keeping its published original as the browser's second source.
export function upAudioSources(input) {
  const url = safeURL(input);
  if (!url || url.protocol !== "https:" || !/(^|\.)archive\.org$/.test(url.hostname)) return [];
  const original = url.href;
  url.pathname = url.pathname.replace(/\.(wav|wave|flac|aiff?)$/i, ".mp3");
  return [...new Set([url.href, original])];
}
