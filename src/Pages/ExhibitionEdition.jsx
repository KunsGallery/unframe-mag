import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import usePublicArticleIndex from '../hooks/usePublicArticleIndex';
import { groupExhibitions } from '../lib/exhibitionEditions';
import '../styles/edition.css';

const format = { "CURATOR'S NOTE": '큐레토리얼 노트', INTERVIEW: '인터뷰', EXHIBITION: '전시 기록' };
function EditionArticles({ articles }) {
  return <ul className="uf-edition-links">{articles.map((article) => (
    <li key={article.editionNo}>
      <Link to={`/article/${article.editionNo}`}><span>{format[article.category] || article.category || '글'} · #{article.editionNo}</span>{article.title}<ArrowUpRight size={15} aria-hidden="true" /></Link>
    </li>
  ))}</ul>;
}

export default function ExhibitionEdition() {
  const { slug } = useParams();
  const { articles, loading, error, retry } = usePublicArticleIndex();
  const edition = groupExhibitions(articles).find((item) => item.slug === slug);
  return <div className="uf-edition">
    <Link className="uf-edition-back" to="/#archive"><ArrowLeft size={16} aria-hidden="true" /> 아카이브</Link>
    {loading ? <p role="status">전시 기록을 불러오고 있어요…</p> : error ? <div role="alert"><p>전시 기록을 불러오지 못했어요.</p><button type="button" onClick={retry}>다시 시도</button></div>
      : edition ? <>
        <header className="uf-edition-intro">
          <p className="uf-edition-kicker">U# 전시 기록{edition.year ? ` / ${edition.year}` : ''}</p>
          <h1>{edition.title}</h1>
          {edition.description && <p>{edition.description}</p>}
          <p>{edition.artists.size ? `작가 ${edition.artists.size}명 · ` : ''}글 {edition.articles.length}편</p>
          <div className="uf-edition-media">
            {edition.gallery && <a href={edition.gallery} target="_blank" rel="noopener noreferrer">온라인 전시 보기 <ArrowUpRight size={16} aria-hidden="true" /></a>}
            {edition.ost && <a href={edition.ost} target="_blank" rel="noopener noreferrer">UP에서 전시 OST 듣기 <ArrowUpRight size={16} aria-hidden="true" /></a>}
          </div>
        </header>
        {!!edition.introductions.length && <section className="uf-edition-group"><h2>전시와 함께 읽는 글</h2><EditionArticles articles={edition.introductions} /></section>}
        {[...edition.artists].map(([artist, posts]) => <section className="uf-edition-group" key={artist}>
          <h2>{artist}</h2><EditionArticles articles={posts} />
        </section>)}
      </> : <><h1>전시 기록을 찾을 수 없어요.</h1><Link to="/#archive">전체 글 보기</Link></>}
  </div>;
}
