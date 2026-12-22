import { useEffect, useId, useRef, useState } from "react";
import { deleteUser, GoogleAuthProvider, reauthenticateWithPopup } from "firebase/auth";
import { db } from "../../firebase/config";
import { isAdminEmail } from "../../constants/admin";
import { clearAccountStorage, deleteAccountData, deletionStarted } from "../../lib/accountDeletion.js";
import SectionShell from "./SectionShell";
import { t } from "../../i18n/index.js";

function identityMessage(code) {
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return t("Google 확인을 마치지 않아 탈퇴하지 않았어요.");
  if (code === "auth/user-mismatch") return t("지금 로그인한 계정과 다른 계정이에요. 같은 계정을 골라 주세요.");
  if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") return t("Google 확인 창을 열지 못했어요. 크롬이나 사파리에서 다시 시도해 주세요.");
  return t("Google 계정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
}

export default function AccountSection({ user, role, toast, isDarkMode }) {
  const dialog = useRef(null);
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);
  const isStaff = role === "editor" || role === "admin" || isAdminEmail(user.email);

  useEffect(() => {
    if (isStaff) return;
    let active = true;
    deletionStarted(db, user.uid).then((value) => active && setStarted(value)).catch(() => {});
    return () => { active = false; };
  }, [user.uid, isStaff]);

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);

  const close = () => {
    if (step) return;
    dialog.current?.close();
    setOpen(false);
    setAgreed(false);
    setError("");
  };

  const leave = async () => {
    setError("");
    setStep("identity");
    try {
      // First, straight from the click: browsers block a popup that opens later.
      const provider = new GoogleAuthProvider();
      if (user.email) provider.setCustomParameters({ login_hint: user.email });
      await reauthenticateWithPopup(user, provider);
    } catch (e) {
      console.error("[AccountSection] identity check failed:", e);
      setError(identityMessage(String(e?.code || "")));
      setStep("");
      return;
    }

    setStep("records");
    try {
      await deleteAccountData(db, user.uid);
    } catch (e) {
      console.error("[AccountSection] deletion failed:", e);
      const begun = await deletionStarted(db, user.uid).catch(() => false);
      setStarted(begun);
      setError(begun
        ? t("기록을 다 지우지 못했어요. 다시 누르면 남은 기록부터 이어서 지워요.")
        : t("탈퇴를 시작하지 못했어요. 지워진 기록은 없어요. 잠시 후 다시 시도해 주세요."));
      setStep("");
      return;
    }
    clearAccountStorage(window.localStorage, user.uid);

    try {
      await deleteUser(user);
      toast(t("탈퇴가 끝났어요. 그동안 함께해 주셔서 고맙습니다."));
    } catch (e) {
      console.error("[AccountSection] login deletion failed:", e);
      setStarted(true);
      setError(t("기록은 모두 지웠지만 로그인 계정을 지우지 못했어요. 다시 눌러 마무리해 주세요."));
      setStep("");
    }
  };

  const button = "min-h-11 rounded-full px-5 text-sm font-bold";
  return (
    <SectionShell
      title="Account"
      subtitle={isStaff
        ? t("에디터와 관리자 계정은 발행한 글과 연결되어 있어 여기에서 탈퇴할 수 없어요. 다른 관리자에게 요청해 주세요.")
        : started
          ? t("탈퇴가 아직 끝나지 않았어요. 남은 기록을 마저 지워 주세요.")
          : t("탈퇴하면 계정과 활동 기록을 바로 지워요.")}
      isDarkMode={isDarkMode}
    >
      {isStaff ? null : (
        <button type="button" onClick={() => setOpen(true)} className={`${button} border border-current`}>
          {started ? t("탈퇴 마치기") : t("회원 탈퇴")}
        </button>
      )}

      {open ? (
        <dialog
          ref={dialog}
          aria-labelledby={heading}
          onCancel={(event) => { event.preventDefault(); close(); }}
          className="m-auto max-h-[calc(100dvh_-_32px)] w-[calc(100%_-_32px)] max-w-md overflow-y-auto rounded-lg bg-[var(--uf-bg)] p-6 text-[var(--uf-text)] backdrop:bg-black/50"
        >
          <h2 id={heading} className="text-lg font-bold">{t("정말 탈퇴할까요?")}</h2>
          <p className="mt-4 text-sm leading-relaxed">{t("아래 기록을 지우며, 되돌릴 수 없어요.")}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed">
            <li>{t("로그인 계정, 닉네임, 이메일")}</li>
            <li>{t("작성한 댓글 전체")}</li>
            <li>{t("저장한 글, 좋아요, 투표, 팔로우")}</li>
            <li>{t("경험치, 스티커, 업적, 방문 기록")}</li>
          </ul>
          <p className="mt-3 text-sm leading-relaxed opacity-75">
            {t("좋아요·저장·투표의 합계 숫자는 누구의 것인지 알 수 없는 상태로 남아요. 직접 올린 프로필 사진 파일은 담당자가 따로 지워요.")}
          </p>
          <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={agreed} disabled={!!step} onChange={(event) => setAgreed(event.target.checked)} />
            {t("모두 지워지고 되돌릴 수 없다는 것을 확인했어요.")}
          </label>
          <p role="status" className="mt-3 text-sm">
            {step === "identity" ? t("Google 창에서 본인 확인을 마쳐 주세요.") : step === "records" ? t("기록을 지우는 중이에요. 창을 닫지 말아 주세요.") : ""}
          </p>
          {error ? <p role="alert" className="mt-1 text-sm font-bold text-red-600 dark:text-red-400">{error}</p> : null}
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button type="button" autoFocus onClick={close} disabled={!!step} className={`${button} border border-current disabled:opacity-50`}>{t("취소")}</button>
            <button type="button" onClick={leave} disabled={!agreed || !!step} className={`${button} bg-red-700 text-white disabled:opacity-50`}>{t("Google로 확인하고 탈퇴")}</button>
          </div>
        </dialog>
      ) : null}
    </SectionShell>
  );
}
