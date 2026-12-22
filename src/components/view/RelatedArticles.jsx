import { ArrowUpRight, ListMusic } from "lucide-react";
import { DEFAULT_RELATED_CARDS, normalizeRelatedCards, playlistCard, PLAYLIST_PROVIDERS } from "../../lib/relatedPlaylist";
import "../../styles/related-cards.css";
import { Link } from "react-router-dom";
import { getCoverImageUrl } from "../../lib/imageUrl";
import { t } from "../../i18n/index.js";

const articlePath = (article) => `/article/${encodeURIComponent(article.editionNo)}`;
const editionLabel = (article) => `#${String(article.editionNo).padStart(3, "0")}`;

export function ParentArticleLink({ parent }) {
  if (!parent) return null;
  return (
    <Link
      to={articlePath(parent)}
      className="uf-parent-link mb-8 flex items-center justify-between gap-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 px-5 py-4 hover:border-[#004aad] transition-colors"
    >
      <span className="min-w-0">
        <span className="block text-[11px] font-black uppercase tracking-[0.25em] text-[#004aad] dark:text-[#7fb1ff]">
          {t("이 글이 포함된 글 ·")}{" "}{editionLabel(parent)}
        </span>
        <span className="mt-1 block text-sm sm:text-base font-bold line-clamp-1">
          {parent.title || "Untitled"}
        </span>
      </span>
      <span className="shrink-0 text-[11px] font-black uppercase tracking-[0.25em] text-zinc-500">
        {t("메인 글 →")}
      </span>
    </Link>
  );
}

function RelatedCard({ article }) {
  const cover = getCoverImageUrl(article, { width: 640 });
  return (
    <Link
      to={articlePath(article)}
      className="group block overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 hover:border-[#004aad] transition-colors"
    >
      {cover && (
        <div className="uf-related-card-image aspect-[4/3] bg-zinc-100 dark:bg-zinc-900 overflow-hidden">
          <img src={cover} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        </div>
      )}
      <div className="uf-related-card-copy p-4">
        <div className="text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500">
          {article.category || "ARTICLE"} · {editionLabel(article)}
        </div>
        <div className="mt-2 text-lg font-black leading-snug line-clamp-2">{article.title || "Untitled"}</div>
        {article.subtitle && <div className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 line-clamp-2">{article.subtitle}</div>}
      </div>
    </Link>
  );
}

function PlaylistCard({ playlist }) {
  const provider = PLAYLIST_PROVIDERS[playlist.provider];
  return <a className="uf-related-playlist" href={playlist.url} target="_blank" rel="noopener noreferrer">
    <span className="uf-related-playlist__badge" aria-hidden="true"><ListMusic /></span>
    <span className="uf-related-playlist__meta">{provider} · PLAYLIST</span>
    <strong className="uf-related-playlist__title">{playlist.title === `${PLAYLIST_PROVIDERS[playlist.provider]} 플레이리스트` ? t("{provider} 플레이리스트", { provider: PLAYLIST_PROVIDERS[playlist.provider] }) : playlist.title}</strong>
    <span className="uf-related-playlist__action">{t("플레이리스트 열기")}{" "}<ArrowUpRight size={14} aria-hidden="true" /><span className="sr-only">{" "}{t("(새 창)")}</span></span>
  </a>;
}

export default function RelatedArticles({ parent, items = [], relatedCards }) {
  const playlist = playlistCard(relatedCards);
  if (!items.length && !parent && !playlist) return null;
  const cards = parent ? [parent, ...items] : items;
  const layout = normalizeRelatedCards(relatedCards);
  const custom = playlist || layout.size !== DEFAULT_RELATED_CARDS.size || layout.align !== DEFAULT_RELATED_CARDS.align;
  const label = playlist ? (cards.length ? t("함께 읽고 듣기") : t("함께 듣는 플레이리스트")) : parent ? t("함께 읽는 글") : t("함께 읽는 글 · {n}", { n: items.length });
  return (
    <section className="mt-14" aria-labelledby="uf-related-heading">
      <h4 id="uf-related-heading" className="text-sm font-black tracking-tight text-zinc-500 dark:text-zinc-400">{label}</h4>
      <div className={custom ? "uf-related-grid" : "mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"}
        data-size={custom ? layout.size : undefined} data-align={custom ? layout.align : undefined}>
        {cards.map((article) => <RelatedCard key={article.editionNo} article={article} />)}
        {playlist && <PlaylistCard playlist={playlist} />}
      </div>
    </section>
  );
}
