import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { exhibitionEditorOptions, exhibitionTaskRows } from '../../lib/exhibitionEditions';
import { REVIEW_READY } from '../../lib/editorWorkflow';

export default function ExhibitionWorkboard({ draftId, drafts, index, onOpen, onReview, disabled, matchTitle }) {
  const [filter, setFilter] = useState(null);
  const options = useMemo(() => exhibitionEditorOptions([...index.articles, ...drafts]), [index.articles, drafts]);
  const title = filter ?? (options.find((item) => item.title === matchTitle)?.title || options[0]?.title || '');
  const rows = exhibitionTaskRows(title, index.articles, drafts);
  const current = drafts.find((draft) => draft.id === draftId);
  const ready = current?.editorialReviewState === REVIEW_READY;
  return <section className="uf-edition-workboard" aria-label="전시별 편집 작업표">
    <h2>전시별 편집 작업표</h2>
    <label>전시 선택
      <select value={title} onChange={(e) => setFilter(e.target.value)}>
        {options.map((item) => <option key={item.title} value={item.title}>{item.title}</option>)}
      </select>
    </label>
    <div className="uf-edition-review">
      <button type="button" disabled={disabled || !matchTitle.trim()} onClick={() => onReview(!ready)}>
        {ready ? '현재 글을 초안으로 되돌리기' : '현재 글을 검토 준비로 저장'}
      </button>
      <small>현재 편집 중인 글에만 적용합니다. 발행되지 않으며, 검토 준비 후 다시 수정해 저장하면 초안으로 돌아갑니다.</small>
    </div>
    {index.loading && <p role="status">발행 글을 불러오고 있어요…</p>}
    {index.error && <div role="alert">발행 글을 확인하지 못했어요. <button type="button" onClick={index.retry}>다시 시도</button></div>}
    <p>현재 계정에서 열 수 있는 초안과 공개 발행 글을 보여줍니다.</p>
    {rows.length > 0 && <div className="uf-edition-table-scroll">
      <table>
        <thead><tr><th scope="col">작가</th><th scope="col">큐레토리얼 노트</th><th scope="col">인터뷰</th></tr></thead>
        <tbody>{rows.map(({ artist, cells }) => <tr key={artist}>
          <th scope="row">{artist}</th>
          {cells.map((cell) => <td key={cell.category}>
            {cell.published.map((post) => <Link key={post.editionNo} to={`/article/${post.editionNo}`} target="_blank" rel="noopener noreferrer" title={post.title}>발행됨 · #{post.editionNo} <span className="sr-only">{post.title}</span></Link>)}
            {cell.drafts.map((draft) => <button key={draft.id} type="button" disabled={disabled} aria-current={draft.id === draftId ? 'true' : undefined} onClick={() => onOpen(draft.id)}>
              <strong>{draft.editorialReviewState === REVIEW_READY ? '검토 준비' : '초안'}</strong>
              <span>{draft.title || '제목 없는 초안'}</span>
            </button>)}
            {!cell.published.length && !cell.drafts.length && <span aria-label={index.loading ? '확인 중' : index.error ? '발행 상태 확인 불가' : '표시할 글 없음'}>{index.loading || index.error ? '확인 중' : '·'}</span>}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>}
    {!rows.length && !index.loading && <p>아직 이 전시에 작가가 연결된 노트나 인터뷰가 없어요.</p>}
  </section>;
}
