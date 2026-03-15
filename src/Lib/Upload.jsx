import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";

const SERVICE_RECORDS_COLLECTION = "serviceRecords";
const MEMBERS_COLLECTION = "members";

/**
 * Removes values that do not add useful meaning to the document.
 * Keeps 0, false, arrays, and objects.
 */
const removeEmptyValues = (data) => {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => {
      if (value === undefined || value === null) return false;
      if (typeof value === "string" && value.trim() === "") return false;
      return true;
    })
  );
};

/**
 * Writes one document into any Firestore collection.
 * A timestamp is added so records can be sorted later.
 */
const addDocumentToCollection = async (collectionName, data) => {
  if (!collectionName) {
    throw new Error("A collection name is required.");
  }

  if (!data || typeof data !== "object") {
    throw new Error("A valid data object is required.");
  }

  const cleanData = removeEmptyValues(data);

  const payload = {
    ...cleanData,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, collectionName), payload);

  return {
    id: docRef.id,
    ...payload,
  };
};

/**
 * Saves one service record into Firestore.
 * Records stay in one collection and are separated by type.
 */
export const submitServiceRecord = async ({ type, data }) => {
  if (!type) {
    throw new Error("A record type is required.");
  }

  return addDocumentToCollection(SERVICE_RECORDS_COLLECTION, {
    type,
    ...data,
    submittedAt: serverTimestamp(),
  });
};

/**
 * Saves one church member into Firestore.
 * Each member stores the core directory details needed by the app.
 */
export const submitMember = async ({ fullName, phoneNumber, status = "active" }) => {
  return addDocumentToCollection(MEMBERS_COLLECTION, {
    fullName: fullName?.trim(),
    phoneNumber: phoneNumber?.trim(),
    status,
  });
};
