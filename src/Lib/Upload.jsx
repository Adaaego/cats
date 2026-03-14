import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";



const SERVICE_RECORDS_COLLECTION = "serviceRecords";

/**
 * Removes only empty values that do not add meaning to the record.
 * Keeps numbers like 0, booleans, arrays, and objects.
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
 * Saves one service record into Firestore.
 * Every record goes into the same collection and is separated by `type`.
 *
 * Example types:
 * - sunday-service
 * - mid-week-service
 * - special-service
 */
export const submitServiceRecord = async ({ type, data }) => {
  if (!type) {
    throw new Error("A record type is required.");
  }

  if (!data || typeof data !== "object") {
    throw new Error("A valid data object is required.");
  }

  const cleanData = removeEmptyValues(data);

  const payload = {
    type,
    ...cleanData,
    submittedAt: serverTimestamp(),
  };

  const docRef = await addDoc(
    collection(db, SERVICE_RECORDS_COLLECTION),
    payload
  );

  return {
    id: docRef.id,
    ...payload,
  };
};
