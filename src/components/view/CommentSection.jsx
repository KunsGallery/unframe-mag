import React, { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { GoogleAuthProvider, signInWithPopup, signOut, getAuth } from "firebase/auth";
import { db } from "../../firebase/config";
import { useUserProfile } from "../../hooks/useUserProfile";
import { useUserProfiles } from "../../hooks/useUserProfiles";
import { trackEvent } from "../../lib/trackEvent"; // ✅ NEW
import { isAdminEmail } from "../../constants/admin";
import {
  getProfileInitials,
  resolveProfileDisplayName,
  resolveProfilePhotoURL,
} from "../../lib/profileImage";
import { t } from "../../i18n/index.js";

/** ✅ 스팸 방지(프론트 쿨타임) */
const COOLDOWN_MS = 30_000; // 30초

function timeAgo(ts) {
  if (!ts) return "";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const diff = Date.now() - d.getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return t("방금");
  if (m < 60) return t("{n}분 전", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("{n}시간 전", { n: h });
  const day = Math.floor(h / 24);
  return t("{n}일 전", { n: day });
}

function lsKey(uid, editionNo, suffix) {
  return `uf_comment_${suffix}_${uid}_${editionNo}`;
}

export default function CommentSection({ article, onLogin }) {
  const editionNo = article?.editionNo ? String(article.editionNo) : null;

  const auth = useMemo(() => getAuth(), []);
  const { user, profile, loading: loadingProfile } = useUserProfile();
  const currentUserPhotoURL = resolveProfilePhotoURL(profile, user);
  const currentUserName =
    resolveProfileDisplayName(profile, user) || user?.email || "U# User";
  const currentUserInitials = getProfileInitials(currentUserName);

  const isAdmin = isAdminEmail(user?.email);

  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(true);

  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");

  // 쿨타임 표시용
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const authorUids = useMemo(() => {
    const ids = comments
      .map((c) => String(c?.authorUid || "").trim())
      .filter(Boolean)
      .filter((uid) => uid !== user?.uid);
    return [...new Set(ids)];
  }, [comments, user?.uid]);
  const { profiles: authorProfiles } = useUserProfiles(authorUids);

  /** 댓글 실시간 구독 */
  useEffect(() => {
    if (!editionNo) return;

    setLoadingComments(true);
    const q = query(
      collection(db, "comments"),
      where("editionNo", "==", editionNo),
      orderBy("createdAt", "asc")
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setComments(list);
        setLoadingComments(false);
      },
      (e) => {
        console.error("[CommentSection] snapshot error:", e);
        setError(t("댓글을 불러오지 못했어요."));
        setLoadingComments(false);
      }
    );

    return () => unsub();
  }, [editionNo]);

  /** ✅ 쿨타임 타이머(로그인 상태일 때만) */
  useEffect(() => {
    if (!user || !editionNo) {
      setCooldownLeft(0);
      return;
    }

    const tick = () => {
      try {
        const raw = localStorage.getItem(lsKey(user.uid, editionNo, "lastAt"));
        const lastAt = raw ? Number(raw) : 0;
        const left = Math.max(0, COOLDOWN_MS - (Date.now() - lastAt));
        setCooldownLeft(left);
      } catch {
        setCooldownLeft(0);
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [user, editionNo]);

  const login = async () => {
    if (onLogin) return onLogin();
    setError("");
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (e) {
      console.error(e);
      setError(t("로그인에 실패했어요."));
    }
  };

  const logout = async () => {
    setError("");
    try {
      await signOut(auth);
    } catch (e) {
      console.error(e);
      setError(t("로그아웃에 실패했어요."));
    }
  };

  /** ✅ 스팸 방지(쿨타임 + 연속 중복 방지) */
  const canPostNow = () => {
    if (!user || !editionNo) return { ok: false, msg: t("로그인이 필요해요.") };

    try {
      const raw = localStorage.getItem(lsKey(user.uid, editionNo, "lastAt"));
      const lastAt = raw ? Number(raw) : 0;
      if (lastAt && Date.now() - lastAt < COOLDOWN_MS) {
        const sec = Math.ceil((COOLDOWN_MS - (Date.now() - lastAt)) / 1000);
        return { ok: false, msg: t("잠깐! {n}초 후에 다시 작성할 수 있어요.", { n: sec }) };
      }
    } catch {
      // Ignore localStorage issues; Firestore validation still applies.
    }

    try {
      const raw = localStorage.getItem(lsKey(user.uid, editionNo, "lastText"));
      const lastText = raw ? String(raw) : "";
      if (lastText && lastText === text.trim()) {
        return { ok: false, msg: t("같은 내용을 연속으로 등록할 수 없어요.") };
      }
    } catch {
      // Ignore localStorage issues; Firestore validation still applies.
    }

    return { ok: true, msg: "" };
  };

  const submit = async () => {
    setError("");

    if (!user) return setError(t("댓글을 작성하려면 로그인해야 해요."));
    if (!editionNo) return setError(t("글 정보를 찾을 수 없어요."));
    if (loadingProfile) return setError(t("프로필 로딩 중이에요. 잠깐만!"));

    const clean = text.trim();
    if (clean.length < 1) return setError(t("댓글 내용을 입력해줘."));
    if (clean.length > 500) return setError(t("댓글은 500자 이내로 작성해줘."));

    const nickname = profile?.nickname?.trim();
    if (!nickname) return setError(t("닉네임이 없어요. My#에서 닉네임을 설정해줘."));

    const gate = canPostNow();
    if (!gate.ok) return setError(gate.msg);

    setPosting(true);
    try {
      await addDoc(collection(db, "comments"), {
        editionNo,
        sortIndex: typeof article?.sortIndex === "number" ? article.sortIndex : null,
        articleTitle: article?.title ? String(article.title) : null,
        articleAuthorEmail: article?.authorEmail ? String(article.authorEmail) : null,
        text: clean,
        nickname, // ✅ 댓글에서 수정 불가

        // ✅ rules 호환: author(string) 필드 추가 (필수!)
        author: nickname, // 또는 user.displayName
        authorUid: user.uid,
        authorIsAdmin: isAdmin,
        authorPhotoURL: currentUserPhotoURL,
        createdAt: serverTimestamp(),
      });

      // ✅ 쿨타임/중복 저장
      try {
        localStorage.setItem(lsKey(user.uid, editionNo, "lastAt"), String(Date.now()));
        localStorage.setItem(lsKey(user.uid, editionNo, "lastText"), clean);
      } catch {
        // Cooldown metadata is best-effort only.
      }

      setText("");

      // ✅ NEW: 트래킹(댓글)
      // The comment is already posted; a failed activity record must not look like a failed comment.
      trackEvent("comment", { editionNo }).catch((error) => console.warn("[CommentSection] activity:", error));
    } catch (e) {
      console.error(e);
      setError(t("댓글 등록에 실패했어요."));
    } finally {
      setPosting(false);
    }
  };

  /** ✅ 삭제: 본인 OR 관리자 */
  const remove = async (commentId, authorUid) => {
    setError("");
    if (!user) return;

    const canDelete = isAdmin || user.uid === authorUid;
    if (!canDelete) return setError(t("삭제 권한이 없어요."));

    try {
      await deleteDoc(doc(db, "comments", commentId));
    } catch (e) {
      console.error(e);
      setError(t("삭제에 실패했어요."));
    }
  };

  return (
    <section className="mt-16 border-t border-zinc-200 dark:border-zinc-800 pt-10">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-lg font-black tracking-tight">Comments</h3>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {profile?.nickname || user.email}
              </span>
              {isAdmin && (
                <span className="text-[10px] px-2 py-1 rounded-full bg-[#004aad] text-white font-black">
                  ADMIN
                </span>
              )}
              <button
                onClick={logout}
                className="px-3 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-bold"
                type="button"
              >
                {t("로그아웃")}
              </button>
            </>
          ) : (
            <button
              onClick={login}
              className="px-3 py-1.5 rounded-md bg-black text-white dark:bg-white dark:text-black text-xs font-black"
              type="button"
            >
              {t("Google로 로그인")}
            </button>
          )}
        </div>
      </div>

      {/* 입력 영역 */}
      <div className="mt-6 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 bg-white/70 dark:bg-zinc-900/40">
        {user ? (
          <>
            <div className="mb-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                      {currentUserPhotoURL ? (
                        <img
                          src={currentUserPhotoURL}
                          alt={currentUserName}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                ) : (
                  <span className="text-[11px] font-black opacity-45">
                    {currentUserInitials}
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
                {t("작성자:")}{" "}<b>{currentUserName || t("프로필 로딩...")}</b>{" "}{t("(댓글에서 변경 불가)")}
              </div>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("댓글을 남겨주세요 (최대 500자)")}
              className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-sm min-h-[90px]"
            />

            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {text.trim().length}/500
              </span>

              <button
                onClick={submit}
                disabled={posting || cooldownLeft > 0}
                className="px-4 py-2 rounded-md bg-[#004aad] text-white text-sm font-black disabled:opacity-50"
                title={
                  cooldownLeft > 0
                    ? t("쿨타임: {n}초", { n: Math.ceil(cooldownLeft / 1000) })
                    : ""
                }
                type="button"
              >
                {posting
                  ? t("등록 중...")
                  : cooldownLeft > 0
                  ? t("대기 {n}s", { n: Math.ceil(cooldownLeft / 1000) })
                  : t("댓글 등록")}
              </button>
            </div>
          </>
        ) : (
          <div className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("댓글을 작성하려면")}{" "}<b>{t("Google 로그인")}</b>{t("이 필요해요.")}
          </div>
        )}

        {error && <div className="mt-3 text-sm font-bold text-red-600">{error}</div>}
      </div>

      {/* 목록 */}
      <div className="mt-8">
        {loadingComments ? (
          <div className="text-sm text-zinc-500 dark:text-zinc-400">{t("댓글 불러오는 중...")}</div>
        ) : comments.length === 0 ? (
          <div className="text-sm text-zinc-500 dark:text-zinc-400">
            {t("아직 댓글이 없어요. 첫 댓글을 남겨보세요!")}
          </div>
        ) : (
          <ul className="space-y-4">
            {comments.map((c) => {
              const commentIsAdmin = c.authorIsAdmin === true || isAdminEmail(c.authorEmail);
              const profileSource =
                c.authorUid === user?.uid ? profile : authorProfiles[c.authorUid];
              const commentName =
                resolveProfileDisplayName(profileSource, c, {
                  displayName: c.nickname,
                  name: c.author,
                }) || c.nickname || c.author || c.authorEmail || t("익명");
              const commentPhotoURL = resolveProfilePhotoURL(
                profileSource,
                c.authorPhotoURL,
                c
              );
              const commentInitials = getProfileInitials(commentName);
              return (
                <li
                  key={c.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 bg-white dark:bg-zinc-950"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                      {commentPhotoURL ? (
                        <img
                          src={commentPhotoURL}
                          alt={commentName}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <span className="text-[11px] font-black opacity-45">
                          {commentInitials}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm">{commentName}</span>

                        {commentIsAdmin && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#004aad] text-white font-black">
                            ADMIN
                          </span>
                        )}

                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {timeAgo(c.createdAt)}
                        </span>
                      </div>

                      <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap">{c.text}</p>
                    </div>

                    {(isAdmin || user?.uid === c.authorUid) && (
                      <button
                        onClick={() => remove(c.id, c.authorUid)}
                        className="text-xs font-black text-zinc-500 hover:text-red-600"
                        title={isAdmin && user?.uid !== c.authorUid ? t("관리자 삭제") : t("삭제")}
                        type="button"
                      >
                        {t("삭제")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
