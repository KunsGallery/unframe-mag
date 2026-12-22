import { Link } from "react-router-dom";
import { t } from "../i18n/index.js";

const LINK = "inline-flex items-center justify-center min-h-11 px-6 rounded-full border text-sm font-bold";

// onRetry: the page may exist but could not be loaded.
export default function NotFound({ article = false, onRetry }) {
  const title = onRetry ? t("글을 불러오지 못했어요.") : article ? t("이 글을 찾을 수 없어요.") : t("페이지를 찾을 수 없어요.");
  const hint = onRetry ? t("인터넷 연결을 확인한 뒤 다시 시도해 주세요.") : t("주소가 바뀌었거나, 아직 공개되지 않았을 수 있어요.");
  return (
    <div className="min-h-[60vh] py-24 px-6 flex flex-col items-center justify-center text-center break-keep">
      {onRetry ? null : <p className="text-sm font-bold text-[var(--uf-ink-blue)]">404</p>}
      <h1 className="mt-3 text-2xl sm:text-3xl font-bold">{title}</h1>
      <p className="mt-4 text-[var(--uf-muted)]">{hint}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {onRetry ? <button type="button" onClick={onRetry} className={`${LINK} border-[#004aad] bg-[#004aad] text-white`}>{t("다시 시도")}</button> : null}
        <Link to="/" className={`${LINK} ${onRetry ? "border-zinc-300 dark:border-zinc-700" : "border-[#004aad] bg-[#004aad] text-white"}`}>{t("홈으로 가기")}</Link>
      </div>
    </div>
  );
}
