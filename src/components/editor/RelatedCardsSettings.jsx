import { useEffect, useState } from 'react';
import { loadUpCatalog } from '../../lib/upCatalog';
import { DEFAULT_RELATED_CARDS, PLAYLIST_PROVIDERS, relatedPlaylistLink, RELATED_CARD_ALIGN, RELATED_CARD_SIZES, upPlaylistUrl } from '../../lib/relatedPlaylist';

export default function RelatedCardsSettings({ value, onChange, disabled }) {
  const [playlists, setPlaylists] = useState([]);
  const [availability, setAvailability] = useState('loading');
  const settings = { ...DEFAULT_RELATED_CARDS, ...value };
  const link = relatedPlaylistLink(settings.url);
  useEffect(() => {
    let active = true;
    loadUpCatalog().then((catalog) => {
      if (!active) return;
      setPlaylists(catalog.playlists);
      setAvailability('ready');
    }).catch(() => { if (active) setAvailability('offline'); });
    return () => { active = false; };
  }, []);
  const choose = (id) => {
    const found = playlists.find((entry) => entry.id === id);
    if (found) onChange({ ...settings, url: upPlaylistUrl(found.id), title: found.title });
  };
  return <fieldset className="uf-related-settings" disabled={disabled}>
    <legend>글 하단 플레이리스트 카드</legend>
    {playlists.length > 0 && <label>UP 공개 플레이리스트
      <select value={link?.provider === 'up' && playlists.some((entry) => entry.id === link.id) ? link.id : ''} onChange={(event) => choose(event.target.value)}>
        <option value="">UP 목록에서 선택</option>
        {playlists.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select>
    </label>}
    {availability === 'loading' && <p className="uf-field-hint" role="status">UP 공개 목록을 불러오고 있어요…</p>}
    {availability === 'offline' && <p className="uf-field-hint">UP 목록을 불러오지 못했어요. 링크를 직접 넣을 수 있어요.</p>}
    <label>플레이리스트 링크
      <input type="url" maxLength={1000} value={settings.url} placeholder="https://…" aria-describedby="uf-related-playlist-hint"
        aria-invalid={!!settings.url && !link} onChange={(event) => onChange({ ...settings, url: event.target.value, title: '' })} />
    </label>
    <p className="uf-field-hint" id="uf-related-playlist-hint">{settings.url && !link ? 'UP, Spotify 또는 YouTube Music의 플레이리스트 주소를 넣어 주세요.' : link ? `${PLAYLIST_PROVIDERS[link.provider]}에서 열리는 카드입니다.` : 'UP, Spotify, YouTube Music을 지원해요. 자동으로 재생하지 않아요.'}</p>
    {settings.url && <>
      <label>카드 제목 (선택)<input maxLength={140} value={settings.title} onChange={(event) => onChange({ ...settings, title: event.target.value })} /></label>
      <button type="button" onClick={() => onChange({ ...settings, url: '', title: '' })}>플레이리스트 카드 빼기</button>
    </>}
    <div className="uf-related-settings-layout">
      <label>카드 크기<select value={settings.size} onChange={(event) => onChange({ ...settings, size: event.target.value })}>
        {Object.entries(RELATED_CARD_SIZES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>카드 정렬<select value={settings.align} onChange={(event) => onChange({ ...settings, align: event.target.value })}>
        {Object.entries(RELATED_CARD_ALIGN).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
  </fieldset>;
}
