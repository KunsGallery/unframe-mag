import React, { useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import { canAutoplay, playableMusicLink, playerLayout, toEmbedURL } from "../../lib/ufEmbed";
import MusicPlayer from "./MusicPlayer";
import "./music.css";

function MusicSettings({ attrs, source, layout, updateAttributes, deleteNode }) {
  const [value, setValue] = useState(attrs.url || attrs.embedUrl || "");
  const [error, setError] = useState("");
  const apply = () => {
    const next = toEmbedURL(attrs.kind, value, attrs);
    if (!next.ok) {
      setError("Spotify, YouTube 또는 UP의 공개 링크를 확인해 주세요.");
      return;
    }
    setError("");
    updateAttributes({ url: next.url, embedUrl: next.embedUrl, caption: "", autoplay: false });
  };
  return <div className="uf-music-settings">
    <div className="uf-music-address">
      <input aria-label="플레이어 링크" value={value} placeholder="Spotify · YouTube Music · UP"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); apply(); } }} />
      <button type="button" onClick={apply}>링크 적용</button>
      <button type="button" onClick={deleteNode} aria-label="플레이어 삭제">삭제</button>
    </div>
    {error && <span role="alert">{error}</span>}
    <div className="uf-music-options">
      <label>크기<select aria-label="플레이어 크기" value={layout.size} onChange={(event) => updateAttributes({ size: event.target.value })}>
        <option value="small">작게</option><option value="medium">보통</option><option value="full">전체</option>
      </select></label>
      <label>정렬<select aria-label="플레이어 정렬" value={layout.align} onChange={(event) => updateAttributes({ align: event.target.value })}>
        <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option>
      </select></label>
      {source && source.provider !== "up" && <label>높이<input aria-label="플레이어 높이" type="number" min={source.provider === "youtube" ? 200 : 152}
        max="720" step="1" value={attrs.height} onChange={(event) => updateAttributes({ height: Number(event.target.value) })}
        onBlur={() => updateAttributes({ height: layout.height })} /></label>}
      {source?.provider === "spotify" && <label>테마<select aria-label="플레이어 테마" value={attrs.theme} onChange={(event) => {
        const theme = event.target.value;
        updateAttributes({ theme, embedUrl: playableMusicLink(source.url, { theme }).embedUrl });
      }}>
        <option value="0">기본</option><option value="1">대체</option>
      </select></label>}
      {canAutoplay(source) && <label><input type="checkbox" checked={layout.autoplay}
        onChange={(event) => updateAttributes({ autoplay: event.target.checked })} />음소거 자동재생</label>}
    </div>
    {source?.provider === "spotify" && <small>Spotify는 재생 버튼을 눌러 시작해요.</small>}
    {layout.autoplay && <small>글에서 처음 설정한 플레이어가 화면에 보일 때 소리 없이 시작해요. 브라우저에 따라 재생 버튼을 눌러야 할 수 있어요.</small>}
  </div>;
}

export default function UfEmbedNodeView({ node, updateAttributes, deleteNode, editor }) {
  const { attrs } = node;
  const source = playableMusicLink(attrs.url || attrs.embedUrl, attrs);
  const layout = playerLayout(attrs, source);
  return <NodeViewWrapper className="uf-embed uf-music" contentEditable={false}>
    {editor.isEditable && <MusicSettings key={attrs.url} attrs={attrs} source={source}
      layout={layout} updateAttributes={updateAttributes} deleteNode={deleteNode} />}
    {source ? <MusicPlayer key={source.url} source={source} layout={layout}
      editable={editor.isEditable} caption={String(attrs.caption || "")} /> :
      <span role="status">재생할 수 있는 음악 링크가 필요해요.</span>}
  </NodeViewWrapper>;
}
