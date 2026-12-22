// src/hooks/useAdminUsers.js
import { useEffect, useState } from "react";
import { collection, collectionGroup, getDocs } from "firebase/firestore";
import { db } from "../firebase/config";

export function useAdminUsers({ enabled }) {
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    if (!enabled) return;

    (async () => {
      setLoading(true);
      try {
        const [snap, contacts] = await Promise.all([
          getDocs(collection(db, "users")),
          // Emails and visit records live in users/{uid}/private, readable only by admins.
          getDocs(collectionGroup(db, "private")).catch((e) => {
            console.warn("[useAdminUsers] contacts unavailable:", e);
            return { docs: [] };
          }),
        ]);
        const privateData = new Map();
        for (const d of contacts.docs) {
          const uid = d.ref.parent.parent?.id;
          const shown = d.id === "contact" ? { email: d.data().email } : d.id === "activity" ? { lastActiveAt: d.data().lastActiveAt } : null;
          if (uid && shown) privateData.set(uid, { ...privateData.get(uid), ...shown });
        }
        const latest = (u) => Math.max(u.lastActiveAt?.toMillis?.() || 0, u.updatedAt?.toMillis?.() || 0);
        setUsers(
          snap.docs
            .map((d) => ({ uid: d.id, email: null, ...d.data(), ...privateData.get(d.id) }))
            .sort((a, b) => latest(b) - latest(a))
        );
      } catch (e) {
        console.error("[useAdminUsers] error:", e);
        setUsers([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [enabled]);

  return { users, loading };
}
