import { attendanceRows, getAdultSexBreakdown } from "./attendanceFields";
import { sessionKey } from "./attendanceService";
import { serviceDay } from "./serviceDates";
import { createWorkspaceScope } from "./firestoreScope";
// Resolve paths from the authorized workspace supplied by the caller.
// If access fails, check the organisation assignment and Firestore rules.
import {
    onSnapshot,
    query,
    orderBy,
    getDocs,
  } from "firebase/firestore";
  
  
  const SERVICE_RECORDS_COLLECTION = "service-records";
  
  /**
   * Normalizes one Firestore service record so the UI can rely on consistent keys.
   * This also keeps backward compatibility with any older records.
   */
  const normalizeRecord = (docSnap) => {
    const data = docSnap.data();
  
    return {
      id: docSnap.id,
      attendanceSessionId: data.attendanceSessionId || "",
      serviceNumber: data.serviceNumber || "1",
      date: data.date || "",
      type: data.type || "",
      eventName: data.eventName || "",
      serviceFormId: data.serviceFormId || "",
      serviceFormName: data.serviceFormName || "",
      serviceDay: data.serviceDay || "",
      serviceType:
        data.serviceType ||
        (data.type === "sunday-service"
          ? "sunday"
          : data.type === "mid-week-service"
          ? "midweek"
          : data.type === "special-service" ? "special" : ""),
      // Historical records have no collection snapshot; retain their legacy fields.
      collections: Array.isArray(data.collections) ? data.collections : null,
      // Preserve the saved total separately so reporting can distinguish a missing
      // total from a genuine zero and derive it from collection snapshots if needed.
      recordedTotalAmount: data.totalAmount ?? null,
      totalAmount: data.totalAmount == null ? [data.offering, data.childrenOffering, data.contributions, data.tithe].reduce((sum, value) => sum + Number(value || 0), 0) : Number(data.totalAmount),
      offering: data.offering == null ? null : Number(data.offering),
      childrenOffering: data.childrenOffering == null ? null : Number(data.childrenOffering),
      contributions: data.contributions == null ? null : Number(data.contributions),
      tithe: data.tithe == null ? null : Number(data.tithe),
      numberChildren: data.numberChildren == null ? null : Number(data.numberChildren),
      numberAdults: data.numberAdults == null ? null : Number(data.numberAdults),
      totalAttendance: data.totalAttendance == null ? null : Number(data.totalAttendance),
      additionalInformation: Array.isArray(data.additionalInformation)
        ? data.additionalInformation
        : [],
      // Keep financial metadata when normalizing records for the register.
      sourceWalletId: data.sourceWalletId || "",
      sourceWalletName: data.sourceWalletName || "",
      walletAllocationVersion: data.walletAllocationVersion ?? null,
      walletAllocations: Array.isArray(data.walletAllocations) ? data.walletAllocations : null,
      approvedBy: data.approvedBy || "",
      recordedBy: data.recordedBy || "",
      timestamp: data.timestamp || data.submittedAt || null,
      submittedAt: data.submittedAt || null,
      // A correction revision prevents a stale editor from replacing newer figures.
      correctionRevision: data.correctionRevision ?? 0,
      lastCorrectedAt: data.lastCorrectedAt || null,
      correctionSupported: Array.isArray(data.collections) && data.collections.length > 0 &&
        data.collections.every(field => field?.collectionFieldId && field?.accountItemId) &&
        Boolean(data.sourceWalletId && data.submittedByUid && data.timestamp) &&
        (data.walletAllocationVersion == null ? data.walletAllocations == null :
          data.walletAllocationVersion === 1 && Array.isArray(data.walletAllocations) &&
          data.walletAllocations.length >= 2 && data.walletAllocations.length <= 5 &&
          data.walletAllocations[0]?.walletId === data.sourceWalletId &&
          data.walletAllocations.every(wallet => wallet?.walletId && typeof wallet.walletName === "string") &&
          data.collections.every(field => Array.isArray(field.walletAllocations))),
    };
  };
 
  // Resolve attendance on read; financial records are never rewritten by an officer.
  function resolveAttendance(record, sessions) {
    // Older records may not have an explicit link. Match the complete service identity.
    const day = serviceDay(record.date);
    const kind = record.serviceType === "sunday" && day >= 1 && day <= 5 && sessions.has(sessionKey(record.date, "midweek", record.serviceNumber)) && !sessions.has(sessionKey(record.date, "sunday", record.serviceNumber)) ? "midweek" : record.serviceType;
    const key = sessionKey(record.date, kind, record.serviceNumber);
    const matched = sessions.get(key);
    const linkMismatch = Boolean(record.attendanceSessionId && record.attendanceSessionId !== key);
    const session = linkMismatch ? null : matched;
    // Preserve the recorded classification for financial reports. Attendance
    // matching may adjust the display type for older service records.
    // Retain the canonical session key and snapshot for the guarded editor.
    // Do not rewrite the financial service record when attendance changes.
    const resolved = {...record, storedServiceType: record.serviceType, serviceType: kind,
      attendanceSessionKey: key, attendanceSession: session || null, attendanceLinkMismatch: linkMismatch,
      legacyAttendance: {adults: record.numberAdults, children: record.numberChildren, total: record.totalAttendance}};
    if (!session && !record.attendanceSessionId) return resolved;
    if (!session) return { ...resolved, numberAdults: null, numberChildren: null, totalAttendance: null, attendanceStatus: "Not recorded" };
    const numberAdults = session.presentMemberIds.length + session.adultVisitorCount;
    const numberChildren = session.childrenCount;
    return { ...resolved, additionalAttendance: attendanceRows(session), adultBreakdown: getAdultSexBreakdown(session), numberAdults, numberChildren, totalAttendance: numberAdults + numberChildren, attendanceStatus: session.status === "closed" ? "Final" : "Provisional" };
  }

  export const subscribeToServiceRecords = (workspace, callback, onError) => {
    const scope = createWorkspaceScope(workspace);
    let records = null;
    let sessions = null;
    const publish = () => {
      if (records && sessions) callback(records.map(record => resolveAttendance(record, sessions)));
    };
    const stopRecords = onSnapshot(query(scope.collection(SERVICE_RECORDS_COLLECTION), orderBy("date", "desc")), snapshot => {
      records = snapshot.docs.map(normalizeRecord);
      publish();
    }, onError);
    const stopAttendance = onSnapshot(scope.collection("attendanceRecords"), snapshot => {
      sessions = new Map(snapshot.docs.filter(doc => doc.data().schema === 2).map(doc => [doc.id, doc.data()]));
      publish();
    }, onError);
    return () => { stopRecords(); stopAttendance(); };
  };

  export const getServiceRecords = async (workspace) => {
    const scope = createWorkspaceScope(workspace);
    const [records, attendance] = await Promise.all([
      getDocs(query(scope.collection(SERVICE_RECORDS_COLLECTION), orderBy("date", "desc"))),
      getDocs(scope.collection("attendanceRecords")),
    ]);
    const sessions = new Map(attendance.docs.filter(doc => doc.data().schema === 2).map(doc => [doc.id, doc.data()]));
    return records.docs.map(normalizeRecord).map(record => resolveAttendance(record, sessions));
  };
