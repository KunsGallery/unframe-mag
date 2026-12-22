import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { db } from "../firebase/config";
import { activityRef } from "../lib/visitActivity";

// Falls back to the profile for readers whose private visit record does not exist yet.
export function useMyStreak(uid, profile) {
  const [state, setState] = useState({ uid: null, streak: null });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      activityRef(db, uid),
      (snap) => setState({ uid, streak: snap.exists() ? Number(snap.data().streakCount || 0) : null }),
      (error) => console.error("[useMyStreak] error:", error)
    );
  }, [uid]);

  return (state.uid === uid ? state.streak : null) ?? Number(profile?.streakCount || 0);
}
