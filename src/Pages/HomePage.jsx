import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Headphones,
  Pause,
  Play,
  Search,
} from "lucide-react";
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "../firebase/config";

import { useHomeConfig } from "../hooks/useHomeConfig";
import { useNetworkConfig } from "../hooks/useNetworkConfig";
import { usePopularRankings } from "../hooks/usePopularRankings";
import { ARCHIVE_CATEGORIES } from "../constants/categories";
import usePublicArticleIndex from "../hooks/usePublicArticleIndex";
import { exhibitionOf, exhibitionPath, groupExhibitions } from "../lib/exhibitionEditions";
import { getCoverImageUrl, getImageSrcSet } from "../lib/imageUrl";
import {
  buildHomeSelection,
  filterHomeArchive,
  popularItems,
  sortHomeArchive,
} from "../lib/homeEditorial";
import "../styles/home-editorial.css";
import { t } from "../i18n/index.js";

const articlePath = (article) => `/article/${article.editionNo}`;

function ArticleImage({
  article,
  priority = false,
  sizes = "(max-width: 520px) calc(100vw - 32px), (max-width: 800px) calc((100vw - 76px) / 2), (max-width: 1280px) 32vw, 450px",
}) {
  const [failedSource, setFailedSource] = useState(null);
  const src = getCoverImageUrl(article, { width: priority ? 1200 : 800 });
  return src && failedSource !== src ? (
    <img
      src={src}
      srcSet={getImageSrcSet(article.cover || src, [480, 800, 1200])}
      sizes={sizes}
      alt={article.title || ""}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      onError={() => setFailedSource(src)}
    />
  ) : <div className="home-image-placeholder" aria-hidden="true">U# · {article.editionNo}</div>;
}

function ArticleMeta({ article }) {
  return (
    <div className="home-meta">
      <span>{article.category}</span>
      {article.readMinutes > 0 && <span>{t("{n}분 읽기", { n: article.readMinutes })}</span>}
    </div>
  );
}

function Story({ article }) {
  const covered = Boolean(getCoverImageUrl(article, { width: 800 }));
  return (
    <article className={`home-story ${covered ? "" : "home-story--text"}`}>
      {covered && <Link to={articlePath(article)} className="home-story-image" aria-label={article.title}>
        <ArticleImage article={article} />
      </Link>}
      {!covered && <div className="home-text-edition" aria-hidden="true">U# / {article.editionNo}</div>}
      <ArticleMeta article={article} />
      <h3>
        <Link to={articlePath(article)}>{article.title}</Link>
      </h3>
      {(article.excerpt || article.subtitle) && (
        <p>{article.excerpt || article.subtitle}</p>
      )}
      <Link className="home-text-link" to={articlePath(article)}>
        {t("기사 읽기")}{" "}<ArrowUpRight size={16} />
      </Link>
    </article>
  );
}

function CoverStage({ stories }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(false);
  const stage = useRef(null);
  const storyKey = stories.map((article) => article.editionNo).join("|");
  const current = stories[index % stories.length];
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.25 },
    );
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (
      paused ||
      hovered ||
      focused ||
      reduced ||
      !visible ||
      stories.length < 2
    )
      return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((value) => (value + 1) % stories.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [paused, hovered, focused, reduced, visible, stories.length, storyKey]);
  const select = (next) => {
    setPaused(true);
    setIndex((next + stories.length) % stories.length);
  };
  return (
    <section
      ref={stage}
      className="home-cover home-container"
      aria-label={t("대표 기사")}
      aria-roledescription="carousel"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
    >
      <div className="home-cover-grid" key={current.editionNo}>
        <Link className="home-cover-image" to={articlePath(current)} aria-label={current.title}>
          <ArticleImage
            article={current}
            priority
            sizes="(max-width: 800px) 100vw, 58vw"
          />
        </Link>
        <div className="home-cover-copy">
          <p className="home-kicker">
            COVER STORY /{" "}
            {String((index % stories.length) + 1).padStart(2, "0")}
          </p>
          <ArticleMeta article={current} />
          <h1>
            <Link to={articlePath(current)}>{current.title}</Link>
          </h1>
          <p className="home-deck">
            {current.excerpt || current.subtitle || ""}
          </p>
          {current.author && (
            <p className="home-byline">{t("글 · {name}", { name: current.author })}</p>
          )}
          <Link className="home-text-link" to={articlePath(current)}>
            {t("이야기 읽기")}{" "}<ArrowUpRight size={18} />
          </Link>
        </div>
      </div>
      {stories.length > 1 && (
        <div className="home-cover-bottom">
          <div className="home-cover-tabs" aria-label={t("대표 기사 선택")}>
            {stories.map((article, position) => (
              <button
                type="button"
                key={article.editionNo}
                aria-pressed={index % stories.length === position}
                onClick={() => select(position)}
              >
                {article.title}
              </button>
            ))}
          </div>
          <div className="home-controls">
            <button
              type="button"
              aria-label={t("이전 대표 기사")}
              title={t("이전 대표 기사")}
              onClick={() => select(index - 1)}
            >
              <ArrowLeft size={18} />
            </button>
            {!reduced && (
              <button
                type="button"
                aria-label={paused ? t("자동 전환 재생") : t("자동 전환 일시정지")}
                title={paused ? t("자동 전환 재생") : t("자동 전환 일시정지")}
                onClick={() => setPaused(!paused)}
              >
                {paused ? <Play size={16} /> : <Pause size={16} />}
              </button>
            )}
            <button
              type="button"
              aria-label={t("다음 대표 기사")}
              title={t("다음 대표 기사")}
              onClick={() => select(index + 1)}
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// "2026-12-22" -> "12.22"
const shortDay = (day) => day.slice(5).split("-").map(Number).join(".");

function RankingBoard({ title, metric, period, rankings, articles }) {
  const board = rankings.data?.[period];
  const items = popularItems(board?.[metric], articles);
  return (
    <div className="home-board">
      <h3>{title}</h3>
      <p className="home-small">
        {period === "monthly" ? t("최근 30일") : t("최근 7일")}
        {board?.since ? ` · ${t("{day}부터 집계", { day: shortDay(board.since) })}` : ""}
      </p>
      {rankings.loading ? (
        <p role="status">{t("집계 불러오는 중…")}</p>
      ) : rankings.error ? (
        <p>
          {t("집계를 불러오지 못했어요.")}{" "}
          <button
            type="button"
            className="home-text-link"
            onClick={rankings.retry}
          >
            {t("다시 시도")}
          </button>
        </p>
      ) : items.length ? (
        <ol>
          {items.map((article) => (
            <li key={article.editionNo}>
              <Link to={articlePath(article)}>{article.title}</Link>
              <span>{article.count.toLocaleString()}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p>{t("아직 집계된 반응이 없어요. 첫 번째 반응을 남겨주세요.")}</p>
      )}
    </div>
  );
}

function ReaderBoard() {
  const [state, setState] = useState({
    loading: true,
    users: [],
    error: false,
  });
  useEffect(() => {
    let alive = true;
    getDocs(query(collection(db, "users"), orderBy("xp", "desc"), limit(10)))
      .then((snap) => {
        if (alive)
          setState({
            loading: false,
            users: snap.docs
              .map((entry) => ({ uid: entry.id, ...entry.data() }))
              .filter((user) => Number(user.xp) > 0),
            error: false,
          });
      })
      .catch(() => {
        if (alive) setState({ loading: false, users: [], error: true });
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="home-board">
      <h3>{t("함께 읽는 사람들")}</h3>
      <p className="home-small">{t("독자 활동 · XP")}</p>
      {state.loading ? (
        <p role="status">{t("불러오는 중…")}</p>
      ) : state.error ? (
        <p>{t("독자 활동을 불러오지 못했어요.")}</p>
      ) : state.users.length ? (
        <ol>
          {state.users.map((user) => (
            <li key={user.uid}>
              <span>{user.nickname || t("U# 독자")}</span>
              <span>{Number(user.xp).toLocaleString()} XP</span>
            </li>
          ))}
        </ol>
      ) : (
        <p>{t("읽고, 공감하며 함께 기록을 쌓아가요.")}</p>
      )}
    </div>
  );
}

export default function HomePage({ isDarkMode, onToast }) {
  const { articles, loading, error, retry } = usePublicArticleIndex({ localize: true });
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#archive' || loading || error) return;
    const task = requestAnimationFrame(() => {
      const target = document.getElementById('archive');
      target?.scrollIntoView({ block: 'start' });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(task);
  }, [hash, loading, error]);
  // The archive filter lives in the URL so a search can be shared and survives Back.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCategory = searchParams.get("category");
  const category = ARCHIVE_CATEGORIES.some((item) => item.key === requestedCategory)
    ? requestedCategory
    : "All";
  const search = searchParams.get("q") || "";
  const exhibitions = useMemo(() => groupExhibitions(articles), [articles]);
  const exhibition = searchParams.get('exhibition') || '';
  const currentExhibition = exhibitions[0];
  const scope = useMemo(() => exhibition ? articles.filter((article) => exhibitionOf(article)?.slug === exhibition) : articles, [articles, exhibition]);
  const sort = ["recommended", "likes", "views", "oldest"].includes(searchParams.get("sort"))
    ? searchParams.get("sort") : "latest";
  const updateArchive = (changes) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value && value !== "All") next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const setCategory = (value) => updateArchive({ category: value });
  const setSearch = (value) => updateArchive({ q: value });
  const [period, setPeriod] = useState("weekly");
  const { config } = useHomeConfig();
  const { config: network } = useNetworkConfig();
  const rankings = usePopularRankings();
  const { covers, picks, reading } = useMemo(
    () => buildHomeSelection(articles, config),
    [articles, config],
  );
  const filtered = useMemo(
    () => sortHomeArchive(filterHomeArchive(scope, category, search), sort, config?.editorPicks),
    [scope, category, search, sort, config?.editorPicks],
  );
  const links = network.links || {};
  const projects = [
    { key: "playlist", title: "UP", copy: t("전시를 듣는 또 하나의 방식") },
    {
      key: "podcast",
      title: "Umm..",
      copy: t("창작자의 생각이 목소리로 남는 곳"),
    },
    { key: "gallery", title: "Gallery", copy: t("언프레임의 전시와 프로그램") },
    { key: "music", title: "Music", copy: t("언프레임의 음악 프로젝트") },
  ].filter((project) => links[project.key]);
  if (loading)
    return (
      <div className="home-status" role="status">
        {t("이야기를 불러오고 있어요…")}
      </div>
    );
  if (error)
    return (
      <div className="home-status" role="alert">
        <p>{t("아카이브를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")}</p>
        <button type="button" onClick={() => { retry(); onToast?.(t('아카이브를 다시 불러옵니다.')); }}>{t("다시 시도")}</button>
      </div>
    );
  if (!articles.length)
    return (
      <div className="home-status">
        <h1>{t("첫 번째 이야기를 준비하고 있습니다.")}</h1>
        <Link to="/about">{t("U# 알아보기")}</Link>
      </div>
    );
  return (
    <div
      className="home-editorial"
      data-home-theme={isDarkMode ? "dark" : "light"}
    >
      <div className="home-section-nav home-container">
        <span>UNFRAME MAG / ART & CULTURE</span>
        <a href="#archive">
          {t("전체 아카이브")}{" "}<ArrowUpRight size={14} />
        </a>
      </div>
      <CoverStage stories={covers} />
      {currentExhibition && <section className="home-edition-spotlight home-container" aria-labelledby="current-edition">
        <div>
          <p className="home-kicker">{t("전시를 읽는 순서")}</p>
          <h2 id="current-edition">{currentExhibition.title}</h2>
          <p>{currentExhibition.artists.size ? t("작가 {n}명 · ", { n: currentExhibition.artists.size }) : ''}{t("글 {n}편", { n: currentExhibition.articles.length })}</p>
        </div>
        <Link className="home-text-link" to={exhibitionPath(currentExhibition.slug)}>{t("전시별 목차 읽기")}{" "}<ArrowUpRight size={16} aria-hidden="true" /></Link>
      </section>}
      {(picks.length > 0 || reading.length > 0) && <section
        className="home-section home-container"
        aria-labelledby="home-picks"
      >
        <div className="home-section-heading">
          <div>
            <p className="home-kicker">EDITOR’S PICKS</p>
            <h2 id="home-picks">{t("지금 읽고 싶은 이야기")}</h2>
          </div>
          <a className="home-text-link" href="#archive">
            {t("모든 글")}{" "}<ArrowUpRight size={16} />
          </a>
        </div>
        <div className="home-editorial-grid">
          <div className="home-picks">
            {picks.map((article) => (
              <Story key={article.editionNo} article={article} />
            ))}
          </div>
          {!!reading.length && <aside className="home-reading">
            <h3>{t("처음이라면, 이 글부터")}</h3>
            <p className="home-small">{t("에디터가 제안하는 읽기 순서")}</p>
            <ol>
              {reading.map((article, index) => (
                <li key={article.editionNo}>
                  <span className="home-reading-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <Link to={articlePath(article)}>
                    <ArticleMeta article={article} />
                    <h4>{article.title}</h4>
                    {article.subtitle ? <p className="home-reading-subtitle">{article.subtitle}</p> : null}
                  </Link>
                </li>
              ))}
            </ol>
          </aside>}
        </div>
      </section>}
      <section
        className="home-letter home-container"
        aria-labelledby="home-letter"
      >
        <div>
          <p className="home-kicker">EDITOR’S LETTER</p>
          <h2 id="home-letter">
            Archive is
            <br />
            not a feed.
          </h2>
        </div>
        <div className="home-letter-copy">
          <p>
            {t("U#은 전시의 결과만이 아니라, 그 과정에 남는 질문과 감각을 기록합니다.")}
          </p>
          <p>
            {t("빠르게 소비되지 않는 문장과 이미지로, 우리의 이야기를 차곡차곡 쌓습니다.")}
          </p>
          <p className="home-small">UNFRAME MAG / Editor</p>
          <Link to="/about" className="home-text-link">
            {t("U#에 대하여")}{" "}<ArrowUpRight size={16} />
          </Link>
        </div>
      </section>
      {projects.length > 0 && (
        <section
          className="home-project-strip home-container"
          aria-label={t("언프레임 프로젝트")}
        >
          <Headphones size={20} />
          <div>
            <strong>{projects[0].title}</strong>
            <span>{projects[0].copy}</span>
          </div>
          <a
            href={links[projects[0].key]}
            target="_blank"
            rel="noopener noreferrer"
            className="home-text-link"
          >
            {t("프로젝트 살펴보기")}{" "}<ArrowUpRight size={16} />
          </a>
        </section>
      )}
      <section
        id="archive" tabIndex={-1}
        className="home-section home-container home-archive"
        aria-labelledby="home-archive-title"
      >
        <aside className="home-archive-aside">
          <p className="home-kicker">ARCHIVE</p>
          <h2 id="home-archive-title">{t("글 아카이브")}</h2>
          {!!exhibitions.length && <label className="home-exhibition-filter">
            {t("전시")}
            <select value={exhibition} onChange={(event) => updateArchive({ exhibition: event.target.value, category: "All" })}>
              <option value="">{t("전체 전시·프로젝트")}</option>
              {exhibitions.map((item) => <option key={item.slug} value={item.slug}>{item.title}</option>)}
            </select>
          </label>}
          <div className="home-categories" role="group" aria-label={t("글 유형")}>
            <p className="home-kicker">{t("글 유형")}</p>
            {ARCHIVE_CATEGORIES.filter((item) => item.key === 'All' || item.key === category || scope.some((article) => article.category === item.key)).map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={category === item.key}
                onClick={() => setCategory(item.key)}
              >
                <span>{item.key === "All" ? t("모든 글 유형") : item.label}</span>
                <span>{item.key === "All" ? scope.length : scope.filter((article) => article.category === item.key).length}</span>
              </button>
            ))}
          </div>
        </aside>
        <div className="home-archive-results">
          <label className="home-search">
            <Search size={18} />
            <span className="sr-only">{t("아카이브 검색")}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("제목, 전시, 작가, 에디션 번호, 초성")}
            />
          </label>
          <div className="home-archive-toolbar">
            <p className="home-small" role="status">{t("{n}개의 이야기", { n: filtered.length })}</p>
            <label className="home-sort">
              <span className="sr-only">{t("아티클 정렬")}</span>
              <select value={sort} onChange={(event) => updateArchive({ sort: event.target.value === "latest" ? "" : event.target.value })}>
                <option value="latest">{t("최신순")}</option>
                <option value="recommended">{t("추천순")}</option>
                <option value="likes">{t("좋아요순")}</option>
                <option value="views">{t("조회수순")}</option>
                <option value="oldest">{t("오래된순")}</option>
              </select>
            </label>
          </div>
          {filtered.length ? (
            <div className="home-archive-grid">
              {filtered.map((article) => (
                <Story key={article.editionNo} article={article} />
              ))}
            </div>
          ) : (
            <div className="home-empty">
              <p>{t("조건에 맞는 이야기가 아직 없어요.")}</p>
              <button
                type="button"
                onClick={() => updateArchive({ category: "All", q: "", exhibition: "" })}
              >
                {t("전체 글 보기")}
              </button>
            </div>
          )}
        </div>
      </section>
      <section
        className="home-section home-container"
        aria-labelledby="home-boards"
      >
        <div className="home-section-heading">
          <div>
            <p className="home-kicker">READERS & STORIES</p>
            <h2 id="home-boards">{t("함께 만드는 읽기의 기록")}</h2>
          </div>
          <div className="home-period" role="group" aria-label={t("집계 기간")}>
            <button
              type="button"
              aria-pressed={period === "weekly"}
              onClick={() => setPeriod("weekly")}
            >
              {t("주간")}
            </button>
            <button
              type="button"
              aria-pressed={period === "monthly"}
              onClick={() => setPeriod("monthly")}
            >
              {t("월간")}
            </button>
          </div>
        </div>
        <div className="home-boards">
          <RankingBoard title={t("공감한 이야기")} metric="likes" period={period} rankings={rankings} articles={articles} />
          <RankingBoard title={t("많이 읽은 이야기")} metric="views" period={period} rankings={rankings} articles={articles} />
          <ReaderBoard />
        </div>
      </section>
      {network.newsletterUrl && (
        <section className="home-newsletter">
          <div className="home-container">
            <div>
              <p className="home-kicker">UNFRAME LETTER</p>
              <h2>
                {t("다음 이야기는,")}
                <br />
                {t("당신의 메일함으로.")}
              </h2>
              <p>{t("전시 뒤편의 생각, 프로젝트의 과정, 그리고 조용한 뉴스.")}</p>
            </div>
            <a
              href={network.newsletterUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("뉴스레터 구독하기")}{" "}<ArrowUpRight size={18} />
            </a>
          </div>
        </section>
      )}
      <section className="home-closing home-container">
        <p>{t("전시를 넘어, 오래 남는 이야기.")}</p>
        <a href="#archive" className="home-text-link">
          {t("아카이브로 돌아가기")}{" "}<ArrowUpRight size={16} />
        </a>
        {projects.length > 1 && (
          <div
            className="home-project-links"
            aria-label={t("더 많은 언프레임 프로젝트")}
          >
            {projects.slice(1).map((project) => (
              <a
                key={project.key}
                href={links[project.key]}
                target="_blank"
                rel="noopener noreferrer"
              >
                {project.title} <ArrowUpRight size={14} />
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
