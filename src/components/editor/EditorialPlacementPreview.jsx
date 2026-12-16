import { normalizeRelatedCards, playlistCard, RELATED_CARD_ALIGN, RELATED_CARD_SIZES } from "../../lib/relatedPlaylist";
import { getCoverImageUrl } from '../../lib/imageUrl';
import { estimateReadMinutes } from '../../lib/readingMeta';
import { exhibitionOf } from '../../lib/exhibitionEditions';
import { normalizeRelatedEditionNos } from '../../lib/relatedArticles';
import { ARTICLE_CATEGORIES } from '../../constants/categories';

const typeName = (key) => ARTICLE_CATEGORIES.find((item) => item.key === key)?.label || key || '글';

export default function EditorialPlacementPreview({ meta, index, html }) {
  const playlist = playlistCard(meta.relatedCards);
  const layout = normalizeRelatedCards(meta.relatedCards);
  const cover = getCoverImageUrl(meta, { width: 640 });
  const show = exhibitionOf(meta);
  const selected = normalizeRelatedEditionNos(meta.relatedEditionNos, meta.editionNo);
  const byId = new Map(index.articles.map((value) => [value.editionNo, value]));
  return <div className="uf-placement-preview">
    <section aria-label="아카이브 카드">
      <h3>아카이브 카드</h3>
      <article className={`uf-placement-card ${cover ? '' : 'uf-placement-card--text'}`}>
        {cover ? <img src={cover} alt="" /> : <p className="uf-placement-issue">U# / {meta.editionNo || '미발행'}</p>}
        <p>{typeName(meta.category)} · {estimateReadMinutes({ ...meta, contentHTML: html }, { min: 2 })}분 읽기</p>
        <h4>{meta.title || '제목을 입력해 주세요'}</h4>
        {meta.excerpt || meta.subtitle ? <p>{meta.excerpt || meta.subtitle}</p> : null}
      </article>
    </section>
    <section aria-label="전시 목차 예상 위치">
      <h3>전시 목차 예상 위치</h3>
      {show ? <p><strong>{show.title}</strong> / {show.artist || '전시와 함께 읽는 글'} / {typeName(meta.category)}</p> : <p>연결된 전시가 없어요. 단독 글로 표시됩니다.</p>}
      <p>글을 발행하기 전에는 공개 목차에 표시되지 않아요.</p>
    </section>
    <section aria-label="연관 글 표시 순서">
      <h3>글 하단 카드</h3>
      {playlist && <p>플레이리스트 · {playlist.title} / 크기 {RELATED_CARD_SIZES[layout.size]} / {RELATED_CARD_ALIGN[layout.align]} 정렬</p>}
      {index.loading && <p role="status">발행 글을 불러오고 있어요…</p>}
      {index.error && <p role="alert">연관 글 제목을 확인하지 못했어요. <button type="button" onClick={index.retry}>다시 시도</button></p>}
      {selected.length ? <ol>{selected.map((id) => <li key={id}>#{id} {byId.get(id)?.title || (!index.loading && !index.error ? '공개 목록에서 찾을 수 없는 글' : '')}</li>)}</ol> : <p>지정된 연관 글이 없어요.</p>}
    </section>
  </div>;
}
