import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase/firebase";
import { submitMember } from "./Upload";

const MEMBERS_COLLECTION = "members";

let sessionUid = null;
let sessionVersion = 0;

// The legacy member directory belongs to one parish. Never reuse its
// in-memory records after the authenticated account changes.
function syncSession() {
  const uid = auth.currentUser?.uid ?? null;

  if (uid !== sessionUid) {
    sessionUid = uid;
    sessionVersion += 1;
  }

  return uid;
}

// Invalidate old listener sessions even when no member tab is mounted.
onAuthStateChanged(auth, syncSession);

export const members = {
  getCached() {
    // Wait for a fresh server-authorised subscription on each mount.
    // A cached result cannot establish that access is still permitted.
    syncSession();
    return [];
  },

  hasLoaded() {
    syncSession();
    return false;
  },

  subscribe(callback, onError) {
    const uid = syncSession();
    const version = sessionVersion;
    let active = true;
    let serverConfirmed = false;

    const isCurrent = () =>
      active && uid !== null && syncSession() === uid &&
      sessionVersion === version;

    if (!uid) {
      onError?.(new Error("Sign in to load member records."));
      return () => {};
    }

    const q = query(
      collection(db, MEMBERS_COLLECTION),
      orderBy("fullName", "asc")
    );

    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (!isCurrent()) return;

        // Firestore may initially emit data from a previous session's
        // local cache. Wait for the server to confirm this listener.
        if (!serverConfirmed && snapshot.metadata.fromCache) return;
        serverConfirmed = true;

        const list = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));

        callback(list);
      },
      (error) => {
        if (!isCurrent()) return;
        console.error("Error subscribing to members:", error);
        callback([]);
        onError?.(error);
      }
    );

    return () => {
      // Ignore any queued callbacks once the consuming tab is gone.
      active = false;
      unsubscribe();
    };
  },

  async add(data) {
    return submitMember(data);
  },

  async updateStatus(id, status) {
    await updateDoc(doc(db, MEMBERS_COLLECTION, id), { status });
  },

  async delete(id) {
    await deleteDoc(doc(db, MEMBERS_COLLECTION, id));
  },
};
