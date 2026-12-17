import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import usePublicArticleIndex from '../hooks/usePublicArticleIndex';
import { groupExhibitions } from '../lib/exhibitionEditions';
import '../styles/edition.css';
import { t } from "../i18n/index.js";

const format = { "CURATOR'S NOTE": t('큐레토리얼 노트'), INTERVIEW: t('인터뷰'), EXHIBITION: t('전시 기록') };
function EditionArticles({ articles }) {
  return <ul className="uf-edition-links">{articles.map((article) => (
    <li key={article.editionNo}>
      <Link to={`/article/${article.editionNo}`}><span>{format[article.category] || article.category || t('글')} · #{article.editionNo}</span>{article.title}<ArrowUpRight size={15} aria-hidden="true" /></Link>
    </li>
  ))}</ul>;
}

export default function ExhibitionEdition() {
  const { slug } = useParams();
  const { articles, loading, error, retry } = usePublicArticleIndex({ localize: true });
  const edition = groupExhibitions(articles).find((item) => item.slug === slug);
  return <div className="uf-edition">
    <Link className="uf-edition-back" to="/#archive"><ArrowLeft size={16} aria-hidden="true" />{" "}{t("아카이브")}</Link>
    {loading ? <p role="status">{t("전시 기록을 불러오고 있어요…")}</p> : error ? <div role="alert"><p>{t("전시 기록을 불러오지 못했어요.")}</p><button type="button" onClick={retry}>{t("다시 시도")}</button></div>
      : edition ? <>
        <header className="uf-edition-intro">
          <p className="uf-edition-kicker">{t("U# 전시 기록")}{edition.year ? ` / ${edition.year}` : ''}</p>
          <h1>{edition.title}</h1>
          {edition.description && <p>{t(edition.description)}</p>}
          <p>{edition.artists.size ? t("작가 {n}명 · ", { n: edition.artists.size }) : ''}{t("글 {n}편", { n: edition.articles.length })}</p>
          <div className="uf-edition-media">
            {edition.gallery && <a href={edition.gallery} target="_blank" rel="noopener noreferrer">{t("온라인 전시 보기")}{" "}<ArrowUpRight size={16} aria-hidden="true" /></a>}
            {edition.ost && <a href={edition.ost} target="_blank" rel="noopener noreferrer">{t("UP에서 전시 OST 듣기")}{" "}<ArrowUpRight size={16} aria-hidden="true" /></a>}
          </div>
        </header>
        {!!edition.introductions.length && <section className="uf-edition-group"><h2>{t("전시와 함께 읽는 글")}</h2><EditionArticles articles={edition.introductions} /></section>}
        {[...edition.artists].map(([artist, posts]) => <section className="uf-edition-group" key={artist}>
          <h2>{artist}</h2><EditionArticles articles={posts} />
        </section>)}
      </> : <><h1>{t("전시 기록을 찾을 수 없어요.")}</h1><Link to="/#archive">{t("전체 글 보기")}</Link></>}
  </div>;
}
