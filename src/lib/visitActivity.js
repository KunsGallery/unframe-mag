import { doc } from "firebase/firestore";

// When and how often someone visits is theirs alone: users/{uid} is public, so these
// fields live in users/{uid}/private/activity, readable by the reader and admins.
export const VISIT_FIELDS = ["lastActiveAt", "lastVisitDate", "streakCount", "streakUpdatedAt", "visitDayCount"];

export const activityRef = (db, uid) => doc(db, "users", uid, "private", "activity");

export function visitFieldsOf(data) {
  return Object.fromEntries(VISIT_FIELDS.filter((key) => data?.[key] !== undefined).map((key) => [key, data[key]]));
}

// Day ids are local YYYYMMDD strings.
export function nextVisit(previous, { dayId, yesterday }) {
  const streak = Number(previous?.streakCount || 0);
  const days = Number(previous?.visitDayCount || 0);
  if (previous?.lastVisitDate === dayId) return { isNewDay: false, streakCount: streak, visitDayCount: days };
  return { isNewDay: true, streakCount: previous?.lastVisitDate === yesterday ? streak + 1 : 1, visitDayCount: days + 1 };
}
