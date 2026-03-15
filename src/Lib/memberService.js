import {
    collection,
    deleteDoc,
    doc,
    onSnapshot,
    orderBy,
    query,
    updateDoc,
  } from "firebase/firestore";
  import { db } from "../firebase/firebase";
  import { submitMember } from "./Upload";
  
  const MEMBERS_COLLECTION = "members";
  
  let membersCache = [];
  let hasLoadedMembers = false;
  
  const normalizeMembers = (snapshot) => {
    const list = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
  
    membersCache = list;
    hasLoadedMembers = true;
  
    return list;
  };
  
  export const members = {
    /**
     * Returns the last loaded members immediately.
     * This avoids the visible delay when the tab is opened again.
     */
    getCached() {
      return membersCache;
    },
  
    /**
     * Tells the UI whether members have already been loaded before.
     */
    hasLoaded() {
      return hasLoadedMembers;
    },
  
    /**
     * Subscribes to the members collection in real time.
     * The UI gets updates immediately when data changes.
     */
    subscribe(callback, onError) {
      const q = query(
        collection(db, MEMBERS_COLLECTION),
        orderBy("fullName", "asc")
      );
  
      return onSnapshot(
        q,
        (snapshot) => {
          const list = normalizeMembers(snapshot);
          callback(list);
        },
        (error) => {
          console.error("Error subscribing to members:", error);
          if (onError) onError(error);
        }
      );
    },
  
    /**
     * Saves one member into Firestore.
     */
    async add(data) {
      return submitMember(data);
    },
  
    /**
     * Switches a member between active and inactive.
     */
    async updateStatus(id, status) {
      await updateDoc(doc(db, MEMBERS_COLLECTION, id), { status });
    },
  
    /**
     * Removes one member from Firestore.
     */
    async delete(id) {
      await deleteDoc(doc(db, MEMBERS_COLLECTION, id));
    },
  };
  