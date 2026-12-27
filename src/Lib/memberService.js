import { validMemberSex } from "./attendanceFields";
import { validateBirthday } from "./birthday";
import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import {
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase/firebase";
import { submitMember } from "./Upload";

const MEMBERS_COLLECTION = "members";

let sessionUid = null;
let sessionVersion = 0;

// The member directory is scoped to a parish. Never reuse its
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

  subscribe(workspace, callback, onError) {
    const scope = createWorkspaceScope(workspace);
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
      scope.collection(MEMBERS_COLLECTION),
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

  async add(workspace, data) {
    return submitMember(workspace, data);
  },

  async update(workspace, id, data) {
    if (!workspace.can?.("members.edit")) throw new Error("Member edit permission is required.");
    const fullName = data.fullName.trim();
    // Imported members may not yet have contact details.
    const phoneNumber = data.phoneNumber?.trim() || "";
    if (!fullName) throw new Error("Name is required.");
    if (!["active", "inactive"].includes(data.status)) throw new Error("Invalid member status.");
    if (data.sex && !validMemberSex(data.sex)) throw new Error("Select a valid sex.");
    // Update only editable fields so the member ID and attendance links remain intact.
    await updateDoc(createWorkspaceScope(workspace).doc(MEMBERS_COLLECTION, id), {
      fullName, phoneNumber, status: data.status, ...(validMemberSex(data.sex) ? { sex: data.sex } : {}), birthday: validateBirthday(data.birthday),
    });
  },

  async updateBirthday(workspace, id, birthday) {
    if (!workspace.can?.("members.edit")) throw new Error("Member edit permission is required.");
    await updateDoc(createWorkspaceScope(workspace).doc(MEMBERS_COLLECTION, id), { birthday: validateBirthday(birthday) });
  },

  async updateStatus(workspace, id, status) {
    const scope = createWorkspaceScope(workspace);
    if (!workspace.can?.("members.edit")) throw new Error("Member edit permission is required.");
    await updateDoc(scope.doc(MEMBERS_COLLECTION, id), { status });
  },

  async delete(workspace, id) {
    const scope = createWorkspaceScope(workspace);
    if (!workspace.can?.("members.delete")) throw new Error("Member delete permission is required.");
    await deleteDoc(scope.doc(MEMBERS_COLLECTION, id));
  },
};
