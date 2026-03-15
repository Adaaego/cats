import {
    collection,
    deleteDoc,
    doc,
    getDocs,
    orderBy,
    query,
    updateDoc,
  } from "firebase/firestore";
  import { db } from "../firebase/firebase";
  import { submitMember } from "./Upload";
  
  const MEMBERS_COLLECTION = "members";
  
  export const members = {
    /**
     * Fetches all members sorted alphabetically by full name.
     */
    async getAll() {
      const q = query(
        collection(db, MEMBERS_COLLECTION),
        orderBy("fullName", "asc")
      );
  
      const snapshot = await getDocs(q);
  
      return snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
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
  