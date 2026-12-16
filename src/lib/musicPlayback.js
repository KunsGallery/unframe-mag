// Automatic starts are deliberately limited to the first opted-in player in
// each reader, and only once more than half of that player is on screen.
export function whenVisible(element, start) {
  const doc = element.ownerDocument;
  const win = doc.defaultView;
  if (!win.IntersectionObserver || win.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let visible = false, attempted = false;
  const current = () => visible && !doc.hidden && element.isConnected &&
    element.closest(".ProseMirror")?.querySelector("[data-uf-auto]")?.contains(element);
  function attempt() {
    if (attempted || !current()) return;
    attempted = true;
    doc.removeEventListener("visibilitychange", attempt);
    start(current);
  }
  const observer = new win.IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio > 0.5;
    attempt();
  }, { threshold: [0, 0.51] });
  observer.observe(element);
  doc.addEventListener("visibilitychange", attempt);
  return () => {
    visible = false;
    observer.disconnect();
    doc.removeEventListener("visibilitychange", attempt);
  };
}

// YouTube's supported API has a mute acknowledgement. Do not use an
// autoplay=1 URL and hope a browser or a non-standard mute parameter silences it.
export function tryMutedYouTube(player, current, attempt = 0) {
  if (!current() || ![-1, 5].includes(player.getPlayerState())) return;
  if (!attempt) player.mute();
  if (player.isMuted() === true) player.playVideo();
  else if (attempt < 12) setTimeout(() => tryMutedYouTube(player, current, attempt + 1), 75);
}

let youtubeAPI;
export function loadYouTubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeAPI) youtubeAPI = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      resolve(window.YT);
      previous?.();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return youtubeAPI;
}
