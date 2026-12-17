import { useCategoryPosition } from "../../hooks/useCategoryPosition";
import { toMillis } from "../../lib/relativeTime";
import { ARCHIVE_CATEGORIES } from "../../constants/categories";
import { t } from "../../i18n/index.js";

const formatDateTime = (millis) => new Intl.DateTimeFormat("ko-KR", {
  year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
}).format(millis);
const formatCount = (value) => Number(value || 0).toLocaleString("ko-KR");
const categoryLabel = (key) => ARCHIVE_CATEGORIES.find((item) => item.key === key)?.label || key;

function Row({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-zinc-100 dark:border-zinc-900 last:border-b-0">
      <dt className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 shrink-0">{label}</dt>
      <dd className="text-sm font-semibold text-right tabular-nums break-keep">{children}</dd>
    </div>
  );
}

// Right-hand column of the editor box: facts about this article.
export default function ArticleInfoPanel({ article, likeCount, saveCount }) {
  const position = useCategoryPosition(article);
  const created = toMillis(article?.createdAt);
  const updated = toMillis(article?.updatedAt);
  // Only mention an edit made at least a day after writing.
  const showUpdated = updated && created && updated - created > 24 * 60 * 60 * 1000;

  return (
    <div>
      <div className="text-[10px] tracking-[0.45em] uppercase font-black italic opacity-55">/ Article</div>
      <dl className="mt-4">
        {created ? <Row label={t("작성")}><time dateTime={new Date(created).toISOString()}>{formatDateTime(created)}</time></Row> : null}
        {showUpdated ? <Row label={t("최종 수정")}><time dateTime={new Date(updated).toISOString()}>{formatDateTime(updated)}</time></Row> : null}
        {article?.category ? (
          <Row label={t("카테고리")}>
            {categoryLabel(article.category)}
            {position.rank ? <span className="ml-1.5 text-zinc-500 dark:text-zinc-400 font-medium">· {t("{total}개 중 {rank}번째 글", { total: position.total, rank: position.rank })}</span> : null}
          </Row>
        ) : null}
        <Row label={t("좋아요")}>{formatCount(likeCount ?? article?.likes)}</Row>
        <Row label={t("조회수")}>{formatCount(article?.views)}</Row>
        {typeof saveCount === "number" ? <Row label={t("저장")}>{formatCount(saveCount)}</Row> : null}
      </dl>
    </div>
  );
}
