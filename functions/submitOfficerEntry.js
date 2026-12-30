/* eslint-disable max-len, require-jsdoc, object-curly-spacing, indent, operator-linebreak */
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const structure = require("./attendanceStructureServer");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");
const {queueAssessmentIncome, finishAssessmentIncome} = require("./assessmentIncomeRefresh");

// Never accept a balance, ledger line, or submitter identity from the client.
const fail = (message) => {
  throw new HttpsError("invalid-argument", message);
};
const id = (v) => {
  if (typeof v !== "string" || !v || v.length > 200 ||
      v.includes("/") || [".", ".."].includes(v)) {
    fail("Invalid reference.");
  }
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
  throw new HttpsError("permission-denied", "Authorized contributor access required.");
};

// Resolve the saved template on the server. A client cannot submit fields
// from another service, choose a different weekday or claim its identity.
const resolveNamedForm = (config, p, kind, weekday, number, activeFields) => {
  if (kind === "sunday" || !config || !Object.hasOwn(config, "serviceForms")) {
    if (p.serviceFormId !== undefined) {
      fail("Collection configuration changed. Reopen the form and retry.");
    }
    return null;
  }
  const forms = config.serviceForms;
  if (!Array.isArray(forms) || !forms.length || forms.length > 40) {
    fail("Invalid named service configuration.");
  }
  const active = new Map(activeFields.map((f) => [f.id, f]));
  const ids = new Set();
  const slots = new Set();
  const names = new Set();
  for (const form of forms) {
    if (!form || typeof form !== "object" || Array.isArray(form) ||
        typeof form.id !== "string" || !form.id || form.id.length > 200 ||
        form.id.includes("/") || ids.has(form.id) ||
        typeof form.name !== "string" || !form.name.trim() || form.name.length > 100 ||
        !(form.weekday === null || Number.isInteger(form.weekday) &&
          form.weekday >= 0 && form.weekday <= 6) ||
        !Array.isArray(form.fieldIds) || !form.fieldIds.length ||
        new Set(form.fieldIds).size !== form.fieldIds.length ||
        form.fieldIds.some((key) => !active.has(key))) {
      fail("Invalid named service configuration.");
    }
    const nameKey = JSON.stringify([form.weekday, form.name.trim().toLowerCase()]);
    const labels = form.fieldIds.map((key) => text(active.get(key).name).toLowerCase());
    if (names.has(nameKey) || new Set(labels).size !== labels.length) {
      fail("Duplicate service or collection name.");
    }
    ids.add(form.id);
    names.add(nameKey);
    if (form.weekday !== null) {
      const slot = JSON.stringify([form.weekday, form.serviceNumber]);
      if (!["1", "2", "3", "4", "5"].includes(form.serviceNumber) || slots.has(slot)) {
        fail("Invalid or duplicate service number.");
      }
      slots.add(slot);
    } else if (form.serviceNumber !== null) {
      fail("Invalid event template.");
    }
  }
  const form = forms.find((f) => f.id === p.serviceFormId);
  if (!form) {
    fail("Select a configured service or event form.");
  }
  if (form.weekday === null) {
    if (kind !== "special" || ([0, 6].includes(weekday) &&
        slots.has(JSON.stringify([weekday, number])))) {
      fail("Choose an available service number for the event.");
    }
  } else if (form.weekday !== weekday || form.serviceNumber !== number ||
      kind !== ([0, 6].includes(weekday) ? "special" : "midweek")) {
    fail("This service form does not match the selected date or service number.");
  }
  return form;
};

exports.submitOfficerEntry = onCall(async (request) => {
  if (!request.auth || request.auth.token.email_verified !== true) {
    denied();
  }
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
  // The primary wallet remains the default. Split requests explicitly list
  // additional destinations and every collection's distribution in pesewas.
  const extraIds = p.splitWalletIds === undefined ? [] : p.splitWalletIds;
  if (!Array.isArray(extraIds) || extraIds.length > 4) {
    fail("Select up to five wallets for an entry.");
  }
  const walletIds = [walletId, ...extraIds.map(id)];
  if (new Set(walletIds).size !== walletIds.length) {
    fail("Each destination wallet must be different.");
  }
  const split = walletIds.length > 1;
  if ((regular && p.collections !== undefined) || (!regular && p.walletAllocations !== undefined)) {
    fail("Invalid wallet allocation for this entry type.");
  }
  const db = getFirestore();
  const result = await db.runTransaction(async (tx) => {
    const profile = (await tx.get(db.collection("users").doc(uid))).data();
    if (!profile || profile.access !== true || profile.status !== "active" ||
        !["data_entry", "admin"].includes(profile.role) || profile.accessLevel !== "contributor" ||
        profile.accessScope !== "own" || profile.organizationId !== p.organizationId) {
      denied();
    }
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
        !["parish", "church", "branch"].includes(o.type)) {
      denied();
    }
    if (!wallet.exists) {
      fail("Wallet no longer exists.");
    }
    const w = wallet.data();
    const balance = Number(w.currentBalance ?? w.value ?? w.balance ?? 0);
    if (!Number.isFinite(balance)) {
      fail("Invalid wallet balance.");
    }
    const walletName = text(w.name);
    // Resolve all destinations within the authenticated parish, not from
    // client-supplied wallet names or balances.
    const extraWallets = await Promise.all(extraIds.map((key) =>
      tx.get(org.collection("wallets").doc(key))));
    const destinations = new Map([[walletId, {ref: wallet.ref, name: walletName, balance}]]);
    for (let index = 0; index < extraWallets.length; index++) {
      const snap = extraWallets[index];
      if (!snap.exists) {
        fail("A destination wallet no longer exists.");
      }
      const extra = snap.data();
      const previous = Number(extra.currentBalance ?? extra.value ?? extra.balance ?? 0);
      if (!Number.isFinite(previous)) {
        fail("Invalid wallet balance.");
      }
      destinations.set(extraIds[index], {ref: snap.ref, name: text(extra.name), balance: previous});
    }
    const walletTotals = new Map(walletIds.map((key) => [key, 0]));
    if (split && Array.from(destinations.values()).some((dest) =>
      !Number.isSafeInteger(Math.round(dest.balance * 100)) ||
      Math.abs(dest.balance * 100 - Math.round(dest.balance * 100)) > 0.00001)) {
      fail("A destination wallet has an invalid balance.");
    }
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
      if (!total) {
        fail("Enter a positive amount.");
      }
      const categoryId = id(p.categoryId);
      const accountItemId = id(p.accountItemId);
      const [category, item] = await Promise.all([
        tx.get(org.collection("account_categories").doc(categoryId)),
        tx.get(org.collection("account_items").doc(accountItemId)),
      ]);
      const c = category.data();
      const i = item.data();
      if (!c?.isActive || !i?.isActive || c.type !== kind || i.type !== kind ||
          i.categoryId !== categoryId) {
        fail("Accounting item unavailable.");
      }
      // Accounting codes describe the income account, not the entry workflow.
      // Service receipts must be recorded once, through the appropriate form.
      const account = {categoryId, accountItemId, itemCategory: text(c.name),
        [`${kind}Type`]: text(i.name)};
      const attribution = {[kind === "expense" ? "approvedBy" : "recordedBy"]: actor};
      data = {...common, ...account, ...attribution, [`${kind}Code`]: text(i.code),
        amount: total / 100};
      // A regular entry has one account and one total. Its ledger postings
      // carry the actual amount received into or paid from each wallet.
      if (split) {
        const submitted = p.walletAllocations;
        if (!Array.isArray(submitted) || submitted.length !== walletIds.length) {
          fail("Allocate the full entry amount across the selected wallets.");
        }
        const amounts = new Map();
        for (const allocation of submitted) {
          if (!allocation || !destinations.has(allocation.walletId) || amounts.has(allocation.walletId)) {
            fail("Invalid or duplicate wallet allocation.");
          }
          amounts.set(allocation.walletId, cents(allocation.amount));
        }
        if (Array.from(amounts.values()).reduce((sum, value) => sum + value, 0) !== total ||
            extraIds.some((key) => amounts.get(key) <= 0)) {
          fail("Wallet allocations must equal the entry amount, with a positive amount for each extra wallet.");
        }
        data.walletAllocationVersion = 1;
        data.walletAllocations = walletIds.map((key) => {
          const part = amounts.get(key);
          walletTotals.set(key, part);
          return {walletId: key, walletName: destinations.get(key).name, amount: part / 100};
        });
        for (const allocation of data.walletAllocations) {
          if (allocation.amount > 0) {
            lines.push({...account, ...attribution, budgetCode: i.code, ...allocation});
          }
        }
        // Preserve the existing expense behavior (including negative recorded balances),
        // but require exact and representable balance arithmetic for split entries.
        for (const [key, dest] of destinations) {
          const delta = (kind === "expense" ? -1 : 1) * walletTotals.get(key);
          if (!Number.isSafeInteger(Math.round(dest.balance * 100) + delta)) {
            fail("A wallet balance exceeds the supported amount.");
          }
        }
      } else {
        if (p.walletAllocations !== undefined) {
          fail("Select additional wallets before submitting a split.");
        }
        lines.push({...account, ...attribution, budgetCode: i.code, amount: total / 100});
      }
    } else {
      const number = p.serviceNumber;
      if (!["1", "2", "3", "4", "5"].includes(number)) {
        fail("Invalid service number.");
      }
      // Read the saved revision and account metadata inside the transaction.
      // A stale form must fail rather than silently post to a different account.
      const formId = kind === "sunday" ? "sundayOfferingForm" : "midweekOfferingForm";
      const config = (await tx.get(org.collection("configurations").doc(formId))).data();
      const defaults = kind === "sunday" ? [
        ["sunday-offering", "Offering", "sunday-service", "offering"],
        ["sunday-children", "Children's Offering", "children-service", "children_offering"],
        ["sunday-contributions", "Contributions", "special-offering", null],
        ["sunday-tithe", "Tithe", "tithes", "tithe"],
      ] : [["midweek-offering", "Offering", "mid-week-service", "offering"]];
      const revision = config?.revision ?? 0;
      if (config && (!Array.isArray(config.fields) || config.schemaVersion !== 1)) {
        fail("Invalid collection configuration.");
      }
      const activeFields = config ? config.fields.filter((f) => f.isActive) : defaults.map(([fieldId, name, code, semanticKey]) => ({id: fieldId, name, accountItemId: `income-${code}`, semanticKey}));
      const template = resolveNamedForm(config, p, kind, day.getUTCDay(), number, activeFields);
      const fields = template ? activeFields.filter((f) => template.fieldIds.includes(f.id)) : activeFields;
      const formSnapshot = template ? {serviceFormId: template.id, serviceFormName: text(template.name)} : {};
      if (p.configurationRevision !== revision || !Array.isArray(p.collections) || p.collections.length !== fields.length || !fields.length || fields.length > 40 || (!template && fields.filter((f) => f.semanticKey === "offering").length !== 1) || new Set(fields.map((f) => f.id)).size !== fields.length) {
        fail("Collection configuration changed. Reopen the form and retry.");
      }
      const attendanceSessionId = `session_${date}_${kind}_${number}`;
      const ref = org.collection("attendanceRecords").doc(attendanceSessionId);
      const session = (await tx.get(ref)).data();
      if (Boolean(session) !== p.linked) {
        fail("Attendance changed. Review and retry.");
      }
      let adults = null;
      let children = null;
      let attendanceExtras = {};
      if (session) {
        adults = count(session.presentMemberIds.length + session.adultVisitorCount);
        children = count(session.childrenCount);
      } else if (p.manual === true) {
        adults = count(p.numberAdults);
        children = count(p.numberChildren);
        // The client sends values only. Names and field identities are read
        // from the parish configuration in the same transaction as the session.
        const attendanceForm = kind === "sunday" ?
          "sundayAttendanceForm" : "otherAttendanceForm";
        const attendanceConfig = (await tx.get(
          org.collection("configurations").doc(attendanceForm))).data();
        const structured = attendanceConfig?.schemaVersion === 2;
        let plan = null;
        if (structured) {
          try {
            plan = structure.validatePlan(attendanceConfig.attendancePlan);
            if (!structure.sameFields(attendanceConfig.fields, structure.planFields(plan)) ||
                attendanceConfig.sexBreakdownEnabled !== structure.usesSex(plan.mode)) {
              fail("Invalid attendance configuration.");
            }
          } catch (error) {
            fail(error.message);
          }
          if (p.attendanceRevision !== attendanceConfig.revision) {
            fail("Attendance configuration changed. Reopen the form and retry.");
          }
        }
        const revision = attendanceConfig?.revision ?? 0;
        const fields = attendanceConfig?.fields ?? [];
        const sexEnabled = attendanceConfig?.sexBreakdownEnabled === true;
        if ((attendanceConfig && (![1, 2].includes(attendanceConfig.schemaVersion) ||
            !Number.isInteger(revision) || revision < 1 ||
            (attendanceConfig.sexBreakdownEnabled !== undefined &&
            typeof attendanceConfig.sexBreakdownEnabled !== "boolean"))) ||
            !Array.isArray(fields) || fields.length > (structured ? structure.MAX_CELLS : 10) ||
            fields.some((f) => !f || typeof f.id !== "string" ||
              !/^[a-zA-Z0-9_-]{1,160}$/.test(f.id) ||
              typeof f.name !== "string" || !f.name.trim() ||
              f.name.length > (structured ? 200 : 80)) ||
            new Set(fields.map((f) => f.id)).size !== fields.length) {
          fail("Invalid attendance configuration.");
        }
        // Older clients can still submit the two standard counts. Optional
        // values they did not record remain null, not zero.
        let values = fields.map(() => null);
        if (p.attendanceRevision !== undefined || p.attendanceCounts !== undefined) {
          if (p.attendanceRevision !== revision) {
            fail("Attendance configuration changed. Reopen the form and retry.");
          }
          if (!Array.isArray(p.attendanceCounts) ||
              p.attendanceCounts.length !== fields.length) {
            fail("Invalid additional attendance counts.");
          }
          values = p.attendanceCounts.map((n) => n === null ? null : count(n));
        }
        attendanceExtras = {attendanceConfigurationRevision: revision,
          attendanceFields: fields.map((f) => ({id: f.id, name: f.name})),
          attendanceCounts: values, ...(structured ? {attendancePlan: plan} : {})};
        if (sexEnabled) {
          // A manual headcount has no marked roster. Store all adults in
          // the three headcount buckets, without inventing member marks.
          const splitCounts = p.adultSexCounts;
          let male = 0;
          let female = 0;
          let unclassified = adults;
          if (splitCounts !== undefined) {
            if (!splitCounts || typeof splitCounts !== "object" ||
                Array.isArray(splitCounts) ||
                Object.keys(splitCounts).length !== 3 ||
                !["male", "female", "unclassified"].every(
                  (key) => Object.hasOwn(splitCounts, key))) {
              fail("Invalid adult attendance breakdown.");
            }
            male = count(splitCounts.male);
            female = count(splitCounts.female);
            unclassified = count(splitCounts.unclassified);
            if (male + female + unclassified !== adults) {
              fail("The adult breakdown must equal the adult total.");
            }
          } else if (p.attendanceRevision !== undefined) {
            fail("Enter the adult attendance breakdown or use sex not recorded.");
          }
          // Old clients without an attendance revision may only supply an
          // overall adult total. Keep it unclassified rather than losing it.
          attendanceExtras.adultSexBreakdown = {
            maleMemberIds: [], femaleMemberIds: [],
            maleVisitors: male, femaleVisitors: female,
            unclassifiedVisitors: unclassified, lastMarkId: "",
          };
        } else if (p.adultSexCounts !== undefined) {
          fail("The adult sex breakdown is not enabled for this service.");
        }
        if (structured) {
          try {
            attendanceExtras.attendanceCounts = structure.validateFinal({
              ...attendanceExtras, presentMemberIds: [], rosterIds: [],
              adultVisitorCount: adults, childrenCount: children,
              manualHeadcount: true,
            });
          } catch (error) {
            fail(error.message);
          }
        }
      }
      const eventName = kind === "special" ?
        text(template && template.weekday !== null ? template.name : p.eventName || template?.name) : "";
      const serviceDay = day.toLocaleDateString("en-GB", {weekday: "long", timeZone: "UTC"});
      data = {...common, ...formSnapshot, recordedBy: actor, serviceType: kind, serviceNumber: number,
        attendanceSessionId, numberAdults: adults, numberChildren: children,
        totalAttendance: adults === null ? null : adults + children,
        type: kind === "sunday" ? "sunday-service" : kind === "special" ?
          "special-service" : "mid-week-service"};
      if (kind !== "sunday") {
        Object.assign(data, {eventName, serviceDay});
      }
      const values = new Map(p.collections.map((f) => [id(f.fieldId), cents(f.amount)]));
      if (values.size !== fields.length || fields.some((f) => !values.has(f.id))) {
        fail("Invalid collection fields.");
      }
      const entries = new Map(p.collections.map((entry) => [entry.fieldId, entry]));
      total = 0;
      data.collections = [];
      data.configurationRevision = revision;
      data.collectionFormId = formId;
      Object.assign(data, {offering: 0, childrenOffering: 0, contributions: 0, tithe: 0});
      for (const field of fields) {
        const amount = values.get(field.id);
        const accountItemId = id(field.accountItemId);
        const item = (await tx.get(org.collection("account_items").doc(accountItemId))).data();
        let account;
        if (item) {
          const category = (await tx.get(org.collection("account_categories").doc(id(item.categoryId)))).data();
          if (!item.isActive || item.type !== "income" || !category?.isActive || category.type !== "income") {
            fail(`Income account unavailable for ${field.name}.`);
          }
          account = {accountItemId, categoryId: item.categoryId, accountName: text(item.name), itemCategory: text(category.name), budgetCode: text(item.code)};
        } else {
          fail(`Link ${field.name} to an active income account.`);
        }
        const collection = {...account, collectionFieldId: field.id, collectionName: text(field.name), semanticKey: field.semanticKey ?? null, amount: amount / 100};
        if (split) {
          const submitted = entries.get(field.id).walletAllocations;
          if (!Array.isArray(submitted) || submitted.length !== walletIds.length) {
            fail(`Allocate the full amount for ${field.name} across the selected wallets.`);
          }
          const amounts = new Map();
          for (const allocation of submitted) {
            if (!allocation || !destinations.has(allocation.walletId) || amounts.has(allocation.walletId)) {
              fail("Invalid or duplicate wallet allocation.");
            }
            amounts.set(allocation.walletId, cents(allocation.amount));
          }
          if (Array.from(amounts.values()).reduce((sum, value) => sum + value, 0) !== amount) {
            fail(`Wallet allocations must equal the recorded amount for ${field.name}.`);
          }
          const allocations = walletIds.map((key) => {
            const part = amounts.get(key);
            walletTotals.set(key, walletTotals.get(key) + part);
            return {walletId: key, walletName: destinations.get(key).name, amount: part / 100};
          });
          data.collections.push({...collection, walletAllocations: allocations});
          // A posting represents money in exactly one wallet. Account totals
          // still sum to the collection total, rather than doubling the income.
          for (const allocation of allocations) {
            if (allocation.amount > 0) {
              lines.push({...collection, ...allocation, configurationRevision: revision,
                collectionFormId: formId, description: collection.collectionName,
                lineItem: collection.collectionName, recordedBy: actor,
                serviceType: kind, eventName, serviceDay, ...formSnapshot});
            }
          }
        } else {
          if (entries.get(field.id).walletAllocations !== undefined) {
            fail("Select the additional wallets before submitting a split.");
          }
          data.collections.push(collection);
          if (amount) {
            lines.push({...collection, configurationRevision: revision, collectionFormId: formId,
              description: collection.collectionName, lineItem: collection.collectionName,
              recordedBy: actor, serviceType: kind, eventName, serviceDay, ...formSnapshot});
          }
        }
        total += amount;
        const legacyKey = field.semanticKey === "offering" ? "offering" : field.semanticKey === "children_offering" ? "childrenOffering" : field.semanticKey === "tithe" ? "tithe" : field.id === "sunday-contributions" ? "contributions" : null;
        if (legacyKey) {
          data[legacyKey] += amount / 100;
        }
      }
      if (kind === "sunday" && !total) {
        fail("Enter at least one income amount.");
      }
      data.totalAmount = total / 100;
      if (split) {
        if (extraIds.some((key) => walletTotals.get(key) <= 0)) {
          fail("Allocate a positive amount to each additional wallet, or remove it.");
        }
        if (Array.from(walletTotals.values()).reduce((sum, value) => sum + value, 0) !== total) {
          fail("Wallet allocations do not match the total collections.");
        }
        data.walletAllocationVersion = 1;
        data.walletAllocations = walletIds.map((key) => ({
          walletId: key, walletName: destinations.get(key).name, amount: walletTotals.get(key) / 100,
        }));
        for (const [key, dest] of destinations) {
          if (!Number.isSafeInteger(Math.round(dest.balance * 100) + walletTotals.get(key))) {
            fail("A destination balance exceeds the supported amount.");
          }
        }
      }
      // Existing attendance is authoritative and must never be overwritten here.
      if (!session && adults !== null) {
        tx.set(ref, {...attendanceExtras, schema: 2, date, type: kind,
          number, status: "closed", manualHeadcount: true, presentMemberIds: [],
          rosterIds: [], adultVisitorCount: adults, childrenCount: children,
          recordedByUid: uid, closedByUid: uid, closedAt: stamp(), updatedAt: stamp()});
      }
    }
    const next = Math.round(balance * 100 + (kind === "expense" ? -total : total)) / 100;
    tx.set(record, data);
    for (const line of lines) {
      tx.set(org.collection("unified_ledger").doc(), {...ledger, ...line});
    }
    if (split) {
      for (const [key, dest] of destinations) {
        const allocation = walletTotals.get(key);
        if (allocation > 0) {
          const updated = (Math.round(dest.balance * 100) + (kind === "expense" ? -allocation : allocation)) / 100;
          tx.update(dest.ref, {previousBalance: dest.balance, currentBalance: updated,
            value: updated, lastUpdated: stamp()});
        }
      }
    } else {
      tx.update(wallet.ref, {previousBalance: balance, currentBalance: next,
        value: next, lastUpdated: stamp()});
    }
    const assessmentQueued = kind !== "expense" && total > 0 &&
      queueAssessmentIncome(tx, db, p.organizationId, [date]);
    return {recordId: record.id, assessmentQueued};
  });
  return finishAssessmentIncome(db, p.organizationId, result);
});
