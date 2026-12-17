import { getLang, t } from "../i18n/index.js";
// src/lib/relativeTime.js
export function toMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  const time = value instanceof Date ? value.getTime() : Number.isFinite(value) ? value : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

// "방금", "3분 전", "2시간 전", "어제", "4일 전", then a calendar date.
export function formatRelativeTime(value, now = Date.now()) {
  const time = toMillis(value);
  if (time === null) return "";
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 45) return t("방금");
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t("{n}분 전", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("{n}시간 전", { n: hours });
  const days = Math.round(hours / 24);
  if (days === 1) return t("어제");
  if (days < 7) return t("{n}일 전", { n: days });
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  if (getLang() === "en") return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
  return `${sameYear ? "" : `${date.getFullYear()}년 `}${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function formatClock(value) {
  const time = toMillis(value);
  if (time === null) return "";
  const date = new Date(time);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
