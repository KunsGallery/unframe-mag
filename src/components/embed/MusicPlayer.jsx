import React, { useEffect, useRef, useState } from "react";
import { loadUpCatalog } from "../../lib/upCatalog";
import { upAudioSources } from "../../lib/ufEmbed";
import { loadYouTubeAPI, tryMutedYouTube, whenVisible } from "../../lib/musicPlayback";
import { t } from "../../i18n/index.js";

function Track({ track, autoplay, intent, onEnd }) {
  const ref = useRef(null);
  const [muted, setMuted] = useState(intent.muted);
  const [error, setError] = useState(false);
  const sources = upAudioSources(track.audioUrl);
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    if (intent.resume) {
      audio.play().catch(() => {}); // Controls remain available after a blocked handoff.
      return;
    }
    if (!autoplay) return;
    return whenVisible(audio, () => {
      if (!audio.paused || audio.currentTime || !audio.muted) return;
      audio.play().catch(() => {}); // Native controls remain available if blocked.
    });
  }, [autoplay, intent.resume]);
  return <>
    <strong>{track.title}</strong>
    <span>{track.artist}</span>
    {error || !sources.length ? <span role="status">{t("음원을 불러올 수 없어요. UP에서 열어 주세요.")}</span> :
      <audio controls preload="none" ref={ref} aria-label={track.title} muted={muted}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)} onEnded={onEnd}
        onError={(event) => {
          // A missing Archive derivative is normal; let the browser try the
          // original before replacing the controls with a recovery message.
          if (event.target === event.currentTarget || !event.target.nextElementSibling) setError(true);
        }}>
        {sources.map((src) => <source key={src} src={src} />)}
      </audio>}
    {muted && !error && sources.length > 0 && <button type="button" onClick={() => {
      ref.current.muted = false;
      ref.current.play().catch(() => {});
    }}>{t("소리 켜고 듣기")}</button>}
  </>;
}

function UpPlayer({ source, autoplay }) {
  const [queue, setQueue] = useState(null);
  const [intent, setIntent] = useState({ index: 0, resume: false, muted: autoplay, initial: true });
  const { index } = intent;
  const [retry, setRetry] = useState(0);
  const { id, kind } = source;
  useEffect(() => {
    let active = true;
    loadUpCatalog({ refresh: retry > 0 }).then(({ tracks, playlists }) => {
      const ids = kind === "track" ? [id] : playlists.find((list) => list.id === id)?.trackIds || [];
      if (active) setQueue(ids.map((key) => tracks.find((track) => track.id === key)).filter(Boolean));
    }).catch(() => { if (active) setQueue([]); });
    return () => { active = false; };
  }, [id, kind, retry]);
  if (!queue) return <span role="status">{t("UP에서 곡을 불러오는 중…")}</span>;
  if (!queue.length) return <div role="status">{t("지금은 공개된 곡을 불러올 수 없어요.")}{" "}
    <button type="button" onClick={() => { setQueue(null); setRetry(retry + 1); }}>{t("다시 시도")}</button>
  </div>;
  return <div className="uf-music-track">
    {queue.length > 1 && <select aria-label={t("재생할 곡")} value={index} onChange={(event) => {
      const audio = event.currentTarget.parentElement.querySelector("audio");
      setIntent({ index: Number(event.target.value), resume: !!audio && !audio.paused, muted: audio?.muted ?? intent.muted });
    }}>
      {queue.map((track, i) => <option key={i} value={i}>{i + 1}. {track.title}</option>)}
    </select>}
    <Track key={index} track={queue[index]} autoplay={autoplay && intent.initial} intent={intent}
      onEnd={(event) => {
        if (index + 1 < queue.length) setIntent({ index: index + 1, resume: true, muted: event.currentTarget.muted });
      }} />
  </div>;
}

function ProviderFrame({ source, title, height, autoplay }) {
  const ref = useRef(null);
  const [notice, setNotice] = useState("");
  const url = new URL(source.embedUrl);
  if (autoplay) {
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("origin", window.location.origin);
    url.searchParams.set("playsinline", "1");
  }
  useEffect(() => {
    if (!autoplay) return;
    const iframe = ref.current;
    let player;
    const disconnect = whenVisible(iframe, (current) => {
      loadYouTubeAPI().then((YT) => {
        if (!current()) return;
        player = new YT.Player(iframe, { events: {
          onReady: ({ target }) => tryMutedYouTube(target, current),
          onAutoplayBlocked: () => setNotice(t("재생 버튼을 눌러 들어 주세요.")),
          onError: () => setNotice(t("이 콘텐츠는 YouTube에서 열어 주세요.")),
        } });
      }).catch(() => setNotice(t("재생 버튼을 눌러 들어 주세요.")));
    });
    return () => { disconnect?.(); player?.destroy(); };
  }, [autoplay]);
  return <>
    <iframe ref={ref} loading="lazy" title={title} src={url.href} width="100%" height={height}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" />
    {notice && <span role="status">{notice}</span>}
  </>;
}

export default function MusicPlayer({ source, layout, editable, caption }) {
  const provider = { spotify: "Spotify", youtube: "YouTube", up: "UP" }[source.provider];
  const auto = !editable && layout.autoplay;
  const title = caption || `${provider} · ${source.kind === "playlist" ? t("플레이리스트") : t("플레이어")}`;
  return <div className="uf-music-player" data-size={layout.size} data-align={layout.align} data-uf-auto={auto || undefined}>
    <div className="uf-music-label"><span>{title}</span>
      <a href={source.url} target="_blank" rel="noopener noreferrer">{t("{provider}에서 열기", { provider })} ↗</a>
    </div>
    {source.provider === "up"
      ? <UpPlayer source={source} autoplay={auto} />
      : <ProviderFrame source={source} title={title} height={layout.height} autoplay={auto} />}
  </div>;
}
