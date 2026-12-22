import { useId } from "react";
import { Link } from "react-router-dom";
import { t } from "../../i18n/index.js";

const button = "min-h-11 px-4 text-sm font-bold rounded-md";
const link = "inline-flex min-h-11 items-center underline underline-offset-4";

// React's autoFocus only acts on mount; showModal() looks for the attribute itself.
const focusFirst = (element) => element?.setAttribute("autofocus", "");

// Shown before every Google sign-in, because the first one also creates the account.
// It stays mounted so that closing it returns focus to the button that opened it.
export default function LoginDialog({ ref, onContinue }) {
  const heading = useId();
  const notice = useId();
  const close = (event) => event.currentTarget.closest("dialog").close();
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      aria-describedby={notice}
      className="m-auto max-h-[calc(100dvh_-_32px)] w-[calc(100%_-_32px)] max-w-sm overflow-y-auto rounded-lg bg-[var(--uf-bg)] p-6 text-[var(--uf-text)] backdrop:bg-black/50"
    >
      <h2 id={heading} className="text-lg font-bold">{t("로그인")}</h2>
      <div id={notice} className="mt-4 space-y-2 text-sm leading-relaxed break-keep">
        <p>{t("처음 로그인하면 회원으로 가입돼요. 만 14세 이상만 가입할 수 있어요.")}</p>
        <p>{t("계속하면 이용약관에 동의하게 돼요. 개인정보처리방침도 확인해 주세요.")}</p>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-5 text-sm">
        <Link to="/terms" target="_blank" className={link}>{t("이용약관")}</Link>
        <Link to="/privacy" target="_blank" className={link}>{t("개인정보처리방침")}</Link>
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-3">
        <button type="button" onClick={close} className={`${button} border border-current`}>{t("취소")}</button>
        <button type="button" ref={focusFirst} onClick={(event) => { close(event); onContinue(); }} className={`${button} bg-[#004aad] text-white`}>{t("Google로 계속")}</button>
      </div>
    </dialog>
  );
}
