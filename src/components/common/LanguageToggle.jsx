import { setLang, t, useLang } from "../../i18n/index.js";

// 한 / EN switch in the header. The choice is remembered in this browser.
export default function LanguageToggle() {
  const lang = useLang();
  const next = lang === "en" ? "ko" : "en";
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      aria-label={t("언어 바꾸기: English")}
      title={t("언어 바꾸기: English")}
      lang={next}
      className="min-h-11 px-2 inline-flex items-center gap-1 text-[12px] font-semibold tracking-normal text-zinc-500 hover:text-[#004aad] transition-colors"
    >
      <span className={lang === "ko" ? "text-[var(--uf-text)]" : undefined}>한</span>
      <span aria-hidden="true">/</span>
      <span className={lang === "en" ? "text-[var(--uf-text)]" : undefined}>EN</span>
    </button>
  );
}
