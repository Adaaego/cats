import {
    collection,
    onSnapshot,
    query,
    orderBy,
    getDocs,
  } from "firebase/firestore";
  import { db } from "../firebase/firebase";
  
  const SERVICE_RECORDS_COLLECTION = "serviceRecords";
  
  /**
   * Normalizes one Firestore service record so the UI can rely on consistent keys.
   * This also keeps backward compatibility with any older records.
   */
  const normalizeRecord = (docSnap) => {
    const data = docSnap.data();
  
    return {
      id: docSnap.id,
      date: data.date || "",
      type: data.type || "",
      serviceType:
        data.serviceType ||
        (data.type === "sunday-service"
          ? "sunday"
          : data.type === "mid-week-service"
          ? "midweek"
          : ""),
      offering: Number(data.offering || 0),
      childrenOffering: Number(data.childrenOffering || 0),
      contributions: Number(data.contributions || 0),
      tithe: Number(data.tithe || 0),
      numberChildren: Number(data.numberChildren || 0),
      numberAdults: Number(data.numberAdults || 0),
      totalAttendance: Number(data.totalAttendance || 0),
      additionalInformation: Array.isArray(data.additionalInformation)
        ? data.additionalInformation
        : [],
      submittedAt: data.submittedAt || null,
    };
  };
 
  export const subscribeToServiceRecords = (callback, onError) => {
    const recordsRef = collection(db, SERVICE_RECORDS_COLLECTION);
    const q = query(recordsRef, orderBy("date", "desc"));
  
    return onSnapshot(
      q,
      (snapshot) => {
        const records = snapshot.docs.map(normalizeRecord);
        callback(records);
      },
      (error) => {
        console.error("Error listening to service records:", error);
        if (onError) onError(error);
      }
    );
  };
  
 
  export const getServiceRecords = async () => {
    const recordsRef = collection(db, SERVICE_RECORDS_COLLECTION);
    const q = query(recordsRef, orderBy("date", "desc"));
    const snapshot = await getDocs(q);
  
    return snapshot.docs.map(normalizeRecord);
  };
  