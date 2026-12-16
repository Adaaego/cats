/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");

// Never accept a balance, ledger line, or submitter identity from the client.
const fail = (message) => {
 throw new HttpsError("invalid-argument", message);
};
const id = (v) => {
  if (typeof v !== "string" || !v || v.length > 200 ||
      v.includes("/") || [".", ".."].includes(v)) fail("Invalid reference.");
  return v;
};
const text = (v) => {
  if (typeof v !== "string" || !v.trim() || v.length > 200) {
    fail("Enter a valid name.");
  }
  return v.trim();
};
const cents = (v) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 ||
      v > 100000000 || Math.abs(v * 100 - Math.round(v * 100)) > 0.00001) {
    fail("Enter a valid amount with at most two decimal places.");
  }
  return Math.round(v * 100);
};
const count = (v) => {
  if (!Number.isInteger(v) || v < 0 || v > 100000) {
    fail("Invalid attendance count.");
  }
  return v;
};
const stamp = () => FieldValue.serverTimestamp();
const denied = () => {
  throw new HttpsError("permission-denied", "Officer access required.");
};

exports.submitOfficerEntry = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) denied();
  const uid = request.auth.uid;
  const p = request.data || {};
  const kind = p.kind;
  if (!["income", "expense", "sunday", "midweek", "special"].includes(kind)) {
    fail("Invalid entry type.");
  }
  const date = p.date;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    fail("Invalid date.");
  }
  const day = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) {
    fail("Invalid date.");
  }
  const regular = ["income", "expense"].includes(kind);
  if (kind === "sunday" && day.getUTCDay() !== 0 ||
      kind === "midweek" && [0, 6].includes(day.getUTCDay())) {
    fail("Invalid service day.");
  }
  const actor = text(p.actor);
  const walletId = id(p.walletId);
  const db = getFirestore();
  return db.runTransaction(async (tx) => {
    const profile = (await tx.get(db.collection("users").doc(uid))).data();
    if (!profile || profile.access !== true || profile.status !== "active" ||
        profile.role !== "data_entry" || profile.accessLevel !== "contributor" ||
        profile.accessScope !== "own" || profile.organizationId !== p.organizationId) denied();
    const org = db.collection("organizations").doc(id(profile.organizationId));
    const [membership, tenant, organization, wallet] = await Promise.all([
      tx.get(db.collection("memberships").doc(id(profile.membershipId))),
      tx.get(db.collection("tenants").doc(id(profile.tenantId))),
      tx.get(org), tx.get(org.collection("wallets").doc(walletId)),
    ]);
    const m = membership.data();
    const o = organization.data();
    if (!m || m.userId !== uid || m.status !== "active" ||
        ["organizationId", "tenantId", "role", "accessLevel", "accessScope"]
            .some((key) => m[key] !== profile[key]) ||
        tenant.data()?.status !== "active" || !o || o.status !== "active" ||
        o.tenantId !== profile.tenantId ||
        !["parish", "church", "branch"].includes(o.type)) denied();
    if (!wallet.exists) fail("Wallet no longer exists.");
    const w = wallet.data();
    const balance = Number(w.currentBalance ?? w.value ?? w.balance ?? 0);
    if (!Number.isFinite(balance)) fail("Invalid wallet balance.");
    const walletName = text(w.name);
    const collection = regular ? `${kind}s` : "service-records";
    const record = org.collection(collection).doc();
    const common = {date, sourceWalletId: walletId, sourceWalletName: walletName,
      submittedByUid: uid, timestamp: stamp()};
    const ledger = {date, monthKey: date.slice(0, 7), walletId, walletName,
      sourceCollection: collection, sourceRecordId: record.id,
      submittedByUid: uid, timestamp: stamp(), entryType: kind === "expense" ?
        "expense" : "income"};
    let total;
    let data;
    const lines = [];
    if (regular) {
      total = cents(p.amount);
      if (!total) fail("Enter a positive amount.");
      const categoryId = id(p.categoryId);
      const accountItemId = id(p.accountItemId);
      const [category, item] = await Promise.all([
        tx.get(org.collection("account_categories").doc(categoryId)),
        tx.get(org.collection("account_items").doc(accountItemId)),
      ]);
      const c = category.data();
      const i = item.data();
      if (!c?.isActive || !i?.isActive || c.type !== kind || i.type !== kind ||
          i.categoryId !== categoryId) fail("Accounting item unavailable.");
      if (kind === "income" && ["sunday-service", "children-service", "tithes",
        "monthly-offering"].includes(i.code)) fail("Use the service form.");
      const account = {categoryId, accountItemId, itemCategory: text(c.name),
        [`${kind}Type`]: text(i.name)};
      const attribution = {[kind === "expense" ? "approvedBy" : "recordedBy"]: actor};
      data = {...common, ...account, ...attribution, [`${kind}Code`]: text(i.code),
        amount: total / 100};
      lines.push({...account, ...attribution, budgetCode: i.code, amount: total / 100});
    } else {
      const number = p.serviceNumber;
      if (!["1", "2", "3", "4", "5"].includes(number)) fail("Invalid service number.");
      const attendanceSessionId = `session_${date}_${kind}_${number}`;
      const ref = org.collection("attendanceRecords").doc(attendanceSessionId);
      const session = (await tx.get(ref)).data();
      if (Boolean(session) !== p.linked) fail("Attendance changed. Review and retry.");
      let adults = null;
      let children = null;
      if (session) {
        adults = count(session.presentMemberIds.length + session.adultVisitorCount);
        children = count(session.childrenCount);
      } else if (p.manual === true) {
        adults = count(p.numberAdults);
        children = count(p.numberChildren);
      }
      const fields = kind === "sunday" ? [
        ["offering", "sunday-service", "Offering"],
        ["childrenOffering", "children-service", "Children Offering"],
        ["contributions", "special-offering", "Contributions"],
        ["tithe", "tithes", "Tithe"],
      ] : [["offering", "mid-week-service", "Offering"]];
      const eventName = kind === "special" ? text(p.eventName) : "";
      const serviceDay = day.toLocaleDateString("en-GB", {weekday: "long", timeZone: "UTC"});
      data = {...common, recordedBy: actor, serviceType: kind, serviceNumber: number,
        attendanceSessionId, numberAdults: adults, numberChildren: children,
        totalAttendance: adults === null ? null : adults + children,
        type: kind === "sunday" ? "sunday-service" : kind === "special" ?
          "special-service" : "mid-week-service"};
      if (kind !== "sunday") Object.assign(data, {eventName, serviceDay});
      total = 0;
      for (const [field, budgetCode, lineItem] of fields) {
        const amount = cents(p[field]);
        total += amount;
        data[field] = amount / 100;
        if (amount || kind !== "sunday") {
lines.push({budgetCode, amount: amount / 100,
          recordedBy: actor, serviceType: kind, ...(kind === "sunday" ?
            {lineItem} : {eventName, serviceDay})});
}
      }
      if (kind === "sunday" && !total) fail("Enter at least one income amount.");
      if (kind === "sunday") data.totalAmount = total / 100;
      // Existing attendance is authoritative and must never be overwritten here.
      if (!session && adults !== null) {
tx.set(ref, {schema: 2, date, type: kind,
        number, status: "closed", manualHeadcount: true, presentMemberIds: [],
        rosterIds: [], adultVisitorCount: adults, childrenCount: children,
        recordedByUid: uid, closedByUid: uid, closedAt: stamp(), updatedAt: stamp()});
}
    }
    const next = Math.round(balance * 100 + (kind === "expense" ? -total : total)) / 100;
    tx.set(record, data);
    for (const line of lines) tx.set(org.collection("unified_ledger").doc(), {...ledger, ...line});
    tx.update(wallet.ref, {previousBalance: balance, currentBalance: next,
      value: next, lastUpdated: stamp()});
    return {recordId: record.id};
  });
});
