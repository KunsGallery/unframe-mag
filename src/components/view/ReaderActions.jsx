import { Bookmark, Heart, Share2 } from "lucide-react";
import { t } from "../../i18n/index.js";

const BUTTON = "inline-flex items-center gap-2 min-h-11 px-4 rounded-full border text-[13px] font-bold transition-colors";
const IDLE = "border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-[#004aad]";

// Phones and tablets: the side rail (SideUtils) only exists on xl screens.
export default function ReaderActions({ liked, saved, likeCount, onToggleLike, onToggleSave, onShare, className = "" }) {
  return (
    <div role="group" aria-label={t("글 반응")} className={`xl:hidden flex flex-wrap items-center justify-center gap-2 ${className}`}>
      <button type="button" aria-pressed={liked} onClick={onToggleLike}
        className={`${BUTTON} ${liked ? "border-red-500 text-red-600 dark:text-red-400" : IDLE}`}>
        <Heart size={16} fill={liked ? "currentColor" : "none"} aria-hidden="true" />
        {t("좋아요")}
        {likeCount > 0 ? <span className="tabular-nums">{likeCount.toLocaleString()}</span> : null}
      </button>
      <button type="button" aria-pressed={saved} onClick={onToggleSave}
        className={`${BUTTON} ${saved ? "border-[#004aad] bg-[#004aad] text-white" : IDLE}`}>
        <Bookmark size={16} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
        {t("저장")}
      </button>
      <button type="button" onClick={onShare} className={`${BUTTON} ${IDLE}`}>
        <Share2 size={16} aria-hidden="true" />
        {t("공유하기")}
      </button>
    </div>
  );
}
