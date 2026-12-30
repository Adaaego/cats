import { describeCounts, usesAge, usesSex, normalizeValues } from "../../Lib/attendanceStructure";
import { AdultSexCountFields, AdultSexBreakdown } from "../AttendanceSexBreakdown";
import AdditionalAttendanceCounts from "../AdditionalAttendanceCounts";
import { useAttendanceConfiguration } from "../../Lib/attendanceConfiguration";
import { attendanceRows, parseAttendanceCounts, emptyAdultSexCounts, adultSexCountTotal, hasAdultSexEntry, parseAdultSexCounts, getAdultSexBreakdown } from "../../Lib/attendanceFields";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase/firebase";
import { useAuth } from "../../firebase/authContext";
import { useOrganization } from "../../firebase/organizationContext";
import { createWorkspaceScope } from "../../Lib/firestoreScope";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle, ChevronDown, CalendarDays, Wallet, Users } from "lucide-react";
import {
  onSnapshot,
} from "firebase/firestore";
import { useCollectionEntry } from "../../Lib/useCollectionEntry";
import { sessionKey } from "../../Lib/attendanceService";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { validServiceDate } from "../../Lib/serviceDates";
import { scheduledKind, SERVICE_NUMBERS } from "../../Lib/midweekServiceForms";
import FormField from "./FormField";
import WalletAllocationField from "./WalletAllocationField";
import { walletSplitPayload } from "../../Lib/serviceWallets";

const normalizeWallet = (id, data) => ({
  id,
  name: data?.name || "",
  currentBalance:
    Number(data?.currentBalance ?? data?.value ?? data?.balance ?? 0) || 0,
});

export default function MidweekForm({ onBack }) {
  const workspace = useOrganization();
  const { authUser, userProfile } = useAuth();
  const recorderName = userProfile?.displayName || authUser?.displayName || authUser?.email || "";
  // The dashboard remounts forms when the authorized workspace changes.
  // Use that workspace for every reference, including related transaction records.
  const scope = createWorkspaceScope(workspace);

  const [walletList, setWalletList] = useState([]);
  const [walletSplits, setWalletSplits] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const reduceMotion = useReducedMotion();
  const [formData, setFormData] = useState({
    serviceType: [0,6].includes(new Date().getDay()) ? "special" : "midweek",
    eventName: "",
    date: new Date().toISOString().split("T")[0],
    offering: "",
    serviceNumber: "1",
    numberChildren: "",
    numberAdults: "",
    sourceWalletId: "",
        recordedBy: recorderName,
  });

  const [mode, setMode] = useState("recurring");
  const [templateId, setTemplateId] = useState("");
  const collections = useCollectionEntry(workspace, "midweekOfferingForm", {
    date: formData.date, mode, templateId,
  });
  const schedule = collections.schedule;
  const template = schedule?.selected;
  const recurring = !!template && template.weekday !== null;
  const serviceType = template ? scheduledKind(template.weekday) : formData.serviceType;
  const eventNumbers = schedule && !recurring ? schedule.eventNumbers : SERVICE_NUMBERS;
  const serviceNumber = recurring ? template.serviceNumber
    : eventNumbers.includes(formData.serviceNumber) ? formData.serviceNumber : eventNumbers[0] || "";
  const canEnter = collections.ready && !!serviceNumber && validServiceDate(formData.date, serviceType);
  const allocationRows = collections.fields.map(field => ({
    fieldId: field.id, name: field.name, amount: collections.values[field.id] ?? "",
  }));
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const serviceDay = validServiceDate(formData.date, "special")
    ? new Date(`${formData.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })
    : "";
  const offeringAmount = collections.total;

  useEffect(() => {
    const unsubscribe = onSnapshot(
      scope.collection("wallets"),
      (snapshot) => {
        const wallets = snapshot.docs
          .map((docSnap) => normalizeWallet(docSnap.id, docSnap.data()))
          .sort((a, b) => a.name.localeCompare(b.name));

        setWalletList(wallets);
        setLoadingWallets(false);
      },
      (error) => {
        console.error("Error loading wallets:", error);
        setLoadingWallets(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const selectedWallet = useMemo(() => {
    return walletList.find((wallet) => wallet.id === formData.sourceWalletId);
  }, [walletList, formData.sourceWalletId]);

  const attendanceId = canEnter ? sessionKey(formData.date, serviceType, serviceNumber) : "";
  const [attendance, setAttendance] = useState(null);
  const [loadedAttendanceId, setLoadedAttendanceId] = useState(null);
  const attendanceLookupKey = `${workspace.organizationId}/${attendanceId}`;
  const attendanceReady = !!attendanceId && loadedAttendanceId === attendanceLookupKey;
  useEffect(() => {
    setLoadedAttendanceId(null);
    setAttendance(null);
    if (!attendanceId) return undefined;
    let active = true;
    const unsubscribe = onSnapshot(scope.doc("attendanceRecords", attendanceId), { includeMetadataChanges: true }, (snap) => {
      // A cached missing document does not prove that nobody has taken
      // attendance. Wait for the server before offering manual entry.
      if (!active || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
      setAttendance(snap.exists() ? { ...snap.data(), id: snap.id } : null);
      setLoadedAttendanceId(attendanceLookupKey);
    }, (error) => {
      if (!active) return;
      setLoadedAttendanceId(null);
      setErrorMsg(error.message);
    });
      return () => { active = false; unsubscribe(); };
  }, [attendanceLookupKey]);
  // Only show figures from the selected service after its lookup completes.
  const linked = attendanceReady && attendance?.id === attendanceId ? attendance : null;
  // The configuration is independent of the linked attendance document.
  // For a service without a session, these are the actual manual form fields.
  const { config: attendanceConfig, error: attendanceConfigError, retry: retryAttendanceConfig } =
    useAttendanceConfiguration(workspace, serviceType, attendanceLookupKey);
  const [sexEntry, setSexEntry] = useState({ key: "", values: emptyAdultSexCounts() });
  const sexDraft = sexEntry.key === attendanceLookupKey ? sexEntry.values : emptyAdultSexCounts();
  const setSexCount = (key, value) => setSexEntry(old => ({
    key: attendanceLookupKey,
    values: { ...(old.key === attendanceLookupKey ? old.values : emptyAdultSexCounts()), [key]: value },
  }));
  const linkedBreakdown = getAdultSexBreakdown(linked);
  const sexEnabled = linked ? !!linkedBreakdown : attendanceConfig?.sexBreakdownEnabled === true;
  const [extraEntry, setExtraEntry] = useState({ key: "", values: {} });
  const extraDraft = extraEntry.key === attendanceLookupKey ? extraEntry.values : {};
  const attendancePlan = linked ? linked.attendancePlan : attendanceConfig?.attendancePlan;
  const ageMode = !!attendancePlan && usesAge(attendancePlan.mode);
  const derivedChildren = !!attendancePlan && (ageMode || usesSex(attendancePlan.mode));
  const detail = attendancePlan ? describeCounts(attendancePlan, extraDraft) : null;
  // A manual age-group headcount is authoritative; people are not counted
  // again in standard fields. With a linked session use the saved totals.
  const adultEntered = ageMode ? detail.coreEntered : sexEnabled ? hasAdultSexEntry(sexDraft) : formData.numberAdults !== "";
  const childEntered = derivedChildren ? detail.coreEntered : formData.numberChildren !== "";
  const numberAdults = linked ? linked.presentMemberIds.length + linked.adultVisitorCount : ageMode ? detail.adults : sexEnabled ? adultSexCountTotal(sexDraft) : Number(formData.numberAdults || 0);
  const numberChildren = linked ? linked.childrenCount : derivedChildren ? detail.children : Number(formData.numberChildren || 0);
  const totalAttendance = numberAdults + numberChildren;
  const extraRows = linked ? attendanceRows(linked) : [];
  const extraFields = linked ? (linked.attendanceFields || []) : (attendanceConfig?.fields || []);
  const extraValues = linked ? Object.fromEntries(extraRows.map(row => [row.id, row.value])) : extraDraft;
  // Changing service identity must never carry the preceding service's counts.
  useEffect(() => { setExtraEntry({ key: attendanceLookupKey, values: {} }); setSexEntry({ key: attendanceLookupKey, values: emptyAdultSexCounts() }); }, [attendanceLookupKey]);
  const setExtraCount = (id, value) => setExtraEntry(old => ({
    key: attendanceLookupKey, values: { ...(old.key === attendanceLookupKey ? old.values : {}), [id]: value },
  }));


  // Reset financial and manual attendance values when the identity changes.
  // The same account may be used in different services; its previous amount
  // must never silently carry into another dated submission.
  const clearFigures = () => {
    collections.reset(); setWalletSplits([]);
    setExtraEntry({ key: "", values: {} });
    setSexEntry({ key: "", values: emptyAdultSexCounts() });
    setFormData(prev => ({...prev, numberAdults: "", numberChildren: ""}));
    setErrorMsg("");
  };
  const chooseMode = next => {
    clearFigures(); setMode(next); setTemplateId("");
    setFormData(prev => ({...prev, eventName: "", serviceNumber: "1"}));
  };
  const chooseTemplate = id => {
    clearFigures(); setTemplateId(id);
    setFormData(prev => ({...prev, eventName: "", serviceNumber: "1"}));
  };
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === "date") {
      clearFigures(); setTemplateId("");
      setFormData(prev => ({...prev, eventName: ""}));
    }
    setFormData((prev) => ({ ...prev, [name]: value, ...(["date", "serviceNumber"].includes(name) ? { numberAdults: "", numberChildren: "" } : {}) }));
    if (errorMsg) setErrorMsg("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading || successMsg) return;
    if (!workspace.can("finance.create")) {
      setErrorMsg("You do not have permission to submit this form.");
      return;
    }
    if (!formData.recordedBy.trim()) {
      setErrorMsg("Enter the name of the recorder.");
      return;
    }
    setIsLoading(true);
    setSuccessMsg("");
    setErrorMsg("");

    try {
      if (!canEnter) throw new Error(collections.error || "Select a valid date and service form.");
      if (serviceType === "special" && !template && !formData.eventName.trim()) throw new Error("Enter an event name.");
      const eventName = serviceType === "special"
        ? recurring ? template.name : formData.eventName.trim() || template?.name || "" : "";
      if (!attendanceReady) throw new Error("Wait for attendance to load.");
      // Do not silently save a manual entry using empty fallback fields if
      // configuration could not be loaded. A linked session uses its snapshot.
      if (!linked && !attendanceConfig) throw new Error(attendanceConfigError || "Wait for attendance configuration to load.");
      const manual = adultEntered || childEntered;
      if (!linked && manual && ![numberAdults, numberChildren].every(n => Number.isInteger(n) && n >= 0 && n <= 100000)) throw new Error("Enter valid attendance counts.");
      let attendancePayload = {};
      if (!linked) {
        const rawCounts = parseAttendanceCounts(attendanceConfig?.fields || [], extraDraft);
        const counts = attendancePlan ? normalizeValues(attendancePlan, rawCounts) : rawCounts;
        if (counts.some(n => n !== null) && (!adultEntered || !childEntered)) {
          throw new Error("Enter both adults and children before recording additional attendance counts (use 0 when applicable).");
        }
        if (manual && attendancePlan && (!adultEntered || !childEntered)) throw new Error("Enter the adults and children counts (use 0 when applicable).");
        if (manual) attendancePayload = {
          attendanceRevision: attendanceConfig.revision,
          attendanceCounts: counts,
          ...(sexEnabled ? { adultSexCounts: ageMode ? detail.adultSex : parseAdultSexCounts(sexDraft) } : {}),
        };
      }
      if (!selectedWallet) throw new Error("Select a destination wallet.");
      // Both roles use the same server transaction so account mappings cannot
      // diverge between administrator and officer submissions.
      await httpsCallable(functions, "submitOfficerEntry")({
        organizationId: workspace.organizationId, date: formData.date,
        walletId: formData.sourceWalletId, kind: serviceType,
        actor: formData.recordedBy, serviceNumber,
        linked: Boolean(linked), manual, numberAdults, numberChildren, ...attendancePayload,
        eventName, ...walletSplitPayload(collections.payload(), formData.sourceWalletId, walletSplits, walletList),
      });
      collections.reset();
      setExtraEntry({ key: "", values: {} });
      setSexEntry({ key: "", values: emptyAdultSexCounts() });
      setWalletSplits([]); setTemplateId(""); setMode("recurring");

      setSuccessMsg("Service / event recorded successfully!");
      setFormData({
        serviceType: [0,6].includes(new Date().getDay()) ? "special" : "midweek",
        eventName: "",
        date: new Date().toISOString().split("T")[0],
            offering: "",
        serviceNumber: "1",
    numberChildren: "",
        numberAdults: "",
        sourceWalletId: "",
        recordedBy: recorderName,
      });

      setTimeout(() => onBack(), 1500);
    } catch (error) {
      console.error("Error saving data:", error);
      setErrorMsg(error?.message || "Failed to save entry");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full flex flex-col items-center px-2 py-4 sm:px-4 sm:py-6 animate-page-enter">
      <div className="w-full max-w-3xl mb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={15} /> Back to entries
        </button>
      </div>

      <div className="w-full max-w-3xl surface-card p-4 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-6"><div><p className="eyebrow mb-2">Worship &amp; fellowship</p><h2 className="page-heading">
          Service &amp; Event Entry
        </h2>
        <p className="page-description mt-2">
          Record offerings and attendance for other church services and events.
        </p></div><span className="icon-container bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5] shrink-0"><CalendarDays size={24} /></span></div>

        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="space-y-4"><h3 className="section-heading flex items-center gap-3"><span className="icon-container bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5]"><CalendarDays size={20} /></span>Service &amp; event details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Service / Event Date" type="date" name="date" value={formData.date} onChange={handleInputChange} required />
            <div className="space-y-1.5"><p className="text-sm font-medium">Day of the week</p><div className="flex h-11 items-center gap-2 rounded-lg bg-secondary px-4 text-sm font-semibold text-secondary-foreground"><CalendarDays size={16}/>{serviceDay || "Select a date"}</div></div>
          </div>
          {collections.error && <p role="alert" className="text-sm text-destructive">{collections.error}</p>}
          {!collections.loaded && !collections.error && <p role="status" className="text-sm text-muted-foreground">Loading collection forms…</p>}
          {schedule ? <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Service type">
              {[["recurring", "Scheduled service"], ["event", "Special event"]].map(([value,label]) => <button key={value} type="button" aria-pressed={mode === value} disabled={isLoading || !!successMsg} onClick={() => { if (mode !== value) chooseMode(value); }} className={`min-h-11 px-4 rounded-lg border border-border font-semibold text-sm ${mode === value ? "bg-primary text-primary-foreground" : "bg-card text-foreground"}`}>{label}</button>)}
            </div>
            {!schedule.options.length ? <div role="status" className="rounded-xl bg-secondary/40 p-4 text-sm">
              <strong>{mode === "event" ? "No special event form configured" : "No scheduled service on this day"}</strong>
              <p className="text-muted-foreground mt-1">{mode === "event" ? "Ask your administrator to add an Any date form in Configuration → Collection Forms." : "Choose another date or record a special event using an event form."}</p>
            </div> : schedule.options.length > 1 ? <label className="block text-sm font-medium">Service / event form
              <select aria-label="Service / event form" value={template?.id || ""} onChange={e => chooseTemplate(e.target.value)} disabled={isLoading || !!successMsg} className="mt-2 w-full min-h-11 rounded-lg border border-border bg-card px-3">
                <option value="">Choose the service</option>{schedule.options.map(form => <option key={form.id} value={form.id}>{form.name}{form.weekday !== null ? " · Service " + form.serviceNumber : ""}</option>)}
              </select>
            </label> : <div className="rounded-xl border border-primary/20 bg-secondary/40 px-4 py-3" aria-live="polite">
              <p className="text-xs text-muted-foreground">Service / event form</p><p className="text-lg font-semibold text-foreground">{template?.name}</p>
              {recurring && schedule.recurring.length > 1 && <p className="text-sm text-muted-foreground">Service {template.serviceNumber}</p>}
            </div>}
            {template && !recurring && <FormField label="Event name (optional)" name="eventName" value={formData.eventName} onChange={handleInputChange} placeholder={template.name}/>}
            {template && !serviceNumber && <p role="alert" className="text-sm text-destructive">All five attendance service numbers are reserved for this date. Choose another event date or ask your administrator.</p>}
            {template && <p className="text-xs text-muted-foreground">Changing the date or form clears entered collection and attendance figures.</p>}
          </> : collections.loaded && !collections.error && <>
            {/* Existing settings keep their original entry behaviour until the
                administrator assigns named service forms. */}
            <div className="relative grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1" role="group" aria-label="Service type">
              <motion.div aria-hidden="true" className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg bg-primary" animate={{ x: formData.serviceType === "special" ? "100%" : "0%" }} transition={{ duration: reduceMotion ? 0 : 0.22 }} />
              {[["midweek", "Midweek Service"], ["special", "Special Service / Event"]].map(([type,label]) => <button key={type} type="button" disabled={isLoading} aria-pressed={formData.serviceType === type} onClick={() => {if (formData.serviceType !== type) {clearFigures(); setFormData(prev => ({...prev, serviceType:type}));}}} className={`relative z-10 min-w-0 min-h-11 rounded-lg px-1.5 py-1.5 text-xs leading-tight font-semibold transition-colors sm:px-2 sm:text-sm ${formData.serviceType === type ? "text-primary-foreground" : "text-foreground"}`}>{label}</button>)}
            </div>
            <AnimatePresence initial={false}>{formData.serviceType === "special" && <motion.div key="event" initial={{opacity:0,height:0}} animate={{opacity:1,height:"auto"}} exit={{opacity:0,height:0}} transition={{duration:reduceMotion?0:0.2}} className="overflow-hidden"><FormField label="Event name" name="eventName" value={formData.eventName} onChange={handleInputChange} required/></motion.div>}</AnimatePresence>
            {!validServiceDate(formData.date, formData.serviceType) && <p role="alert" className="text-sm text-destructive">Midweek services can only be recorded Monday to Friday.</p>}
          </>}
          {collections.loaded && !collections.error && (!schedule || template) && !!serviceNumber && !collections.ready && <p className="text-sm text-muted-foreground">Loading collection fields…</p>}
          </div>

          {canEnter && <>
          <FormField label="Recorded by" name="recordedBy" type="text" value={formData.recordedBy} onChange={handleInputChange} required />

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-success-soft text-success"><Wallet size={20} /></span>
              Financial information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {collections.fields.map(field => <FormField key={field.id} label={`${field.name} (GHS)`}
                type="number" name={field.id} value={collections.values[field.id] ?? ""}
                onChange={e => collections.change(field.id, e.target.value)} placeholder="0.00" step="0.01" min="0" />)}
            </div>
            <div className="space-y-4 mt-4">
              <div className="space-y-1.5">
                <label htmlFor="event-wallet" className="text-sm font-medium text-foreground">Destination Wallet</label>
                <div className="relative">
                  <select
                    id="event-wallet"
                    name="sourceWalletId"
                    value={formData.sourceWalletId}
                    onChange={handleInputChange}
                    disabled={isLoading || !!successMsg || !collections.ready || loadingWallets || walletList.length === 0}
                    className="w-full h-11 px-4 pr-10 border border-input rounded-lg bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary appearance-none text-sm transition-colors disabled:opacity-50"
                    required
                  >
                    <option value="">
                      {loadingWallets
                        ? "Loading wallets..."
                        : walletList.length === 0
                        ? "No wallets available"
                        : "Select destination wallet"}
                    </option>
                    {walletList.map((wallet) => (
                      <option key={wallet.id} value={wallet.id} disabled={walletSplits.some(split => split.walletId === wallet.id)}>
                        {wallet.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                  />
                </div>
              </div>
              <WalletAllocationField wallets={walletList} primaryId={formData.sourceWalletId}
                rows={allocationRows} extras={walletSplits} onChange={setWalletSplits}
                disabled={isLoading || !!successMsg || loadingWallets || !collections.ready} />


              </div>
              <div className="balance-card mt-4 p-5 sm:p-6" aria-live="polite">
                <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wider text-white/80">Total money recorded</p><Wallet size={20} /></div>
                <p className="financial-value text-2xl sm:text-3xl mt-2 break-words">GH₵ {offeringAmount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                <p className="text-sm text-white/80 mt-2">{walletSplits.length ? "Funds will be added to the selected wallets according to the allocation above." : selectedWallet ? `Funds will be added to ${selectedWallet.name} when saved.` : "Select a destination wallet to allocate these funds."}</p>
              </div>
          </div>

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5]"><Users size={20} /></span>
              Attendance
            </h3>
            {recurring ? <p className="text-sm text-muted-foreground mb-3">Attendance linked to {template.name} · Service {serviceNumber}</p> : <label className="block text-sm mb-3">Service number
              <select className="ml-2 rounded-lg border border-border bg-background p-2" name="serviceNumber" value={serviceNumber} onChange={handleInputChange}>
                {eventNumbers.map(n => <option key={n} value={n}>{["1st service", "2nd service", "3rd service", "4th service", "5th service"][Number(n) - 1]}</option>)}
              </select>
            </label>}
            <p className="text-sm text-muted-foreground mb-3">{!attendanceReady ? "Loading attendance…" : linked ? (linked.status === "closed" ? "Final attendance from shared session" : "Provisional attendance — updates when closed") : "No session yet. Enter counts to finalise manually, or leave blank if not recorded."}</p>
            {linked?.status === "closed" && workspace.can("finance.edit") && <p className="mb-3 text-sm text-muted-foreground">To correct these counts, use Correct attendance in Service Records or Attendance.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label={attendancePlan ? `Children (below ${attendancePlan.childAge})` : "Number of Children"}>
                <input type="number" name="numberChildren" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked || derivedChildren ? (linked || childEntered ? numberChildren : "") : formData.numberChildren} onChange={handleInputChange} disabled={!!linked || derivedChildren || !attendanceReady || !attendanceConfig || isLoading} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <FormField label="Number of Adults">
                <input type="number" name="numberAdults" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked || sexEnabled || ageMode ? (linked || adultEntered ? numberAdults : "") : formData.numberAdults} onChange={handleInputChange} disabled={!!linked || sexEnabled || ageMode || !attendanceReady || !attendanceConfig || isLoading} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              {attendanceReady && !linked && sexEnabled && !ageMode && <div className="sm:col-span-2 space-y-3 rounded-lg border border-border p-4">
                <div><h4 className="text-sm font-semibold">Adult headcount</h4><p className="mt-1 text-xs text-muted-foreground">Enter the adults present by sex. The adult total is calculated automatically; enter a zero if no adults attended.</p></div>
                <AdultSexCountFields values={sexDraft} onChange={setSexCount} disabled={isLoading || !!successMsg} />
              </div>}
              <div className="sm:col-span-2 flex items-center gap-3 rounded-xl bg-secondary p-4 text-secondary-foreground" aria-live="polite">
                <span className="icon-container bg-accent text-primary shrink-0"><Users size={22} /></span>
                <div className="flex-1"><p className="text-xs font-semibold uppercase tracking-wide">Total attendance</p><p className="text-xs text-muted-foreground mt-1">Children and adults combined</p></div>
                <p className="financial-value text-2xl sm:text-3xl">{!attendanceReady ? "Loading…" : !linked && !adultEntered && !childEntered ? "Not recorded" : totalAttendance.toLocaleString("en-GH")}</p>
              </div>
              {attendanceReady && linkedBreakdown && <div className="sm:col-span-2"><AdultSexBreakdown breakdown={linkedBreakdown} showMembers={!linked.manualHeadcount && !!linked.rosterIds?.length} /></div>}
              {!linked && !attendanceConfig && <p role={attendanceConfigError ? "alert" : "status"} className="sm:col-span-2 text-sm text-muted-foreground">
                {attendanceConfigError ? <>Could not load attendance settings. {attendanceConfigError} <button type="button" className="font-medium text-primary underline" onClick={retryAttendanceConfig}>Retry</button></> : "Loading attendance configuration…"}
              </p>}
              {attendanceReady && !!extraFields.length && <div className="sm:col-span-2">{!linked && derivedChildren && <p className="mb-3 text-sm text-muted-foreground">{ageMode ? "Enter the age groups below. Adults and children are calculated automatically." : "Enter the children’s breakdown below. The children’s total is calculated automatically."}</p>}<AdditionalAttendanceCounts plan={attendancePlan} fields={extraFields} values={extraValues} onChange={setExtraCount} readOnly={!!linked} disabled={isLoading || !!successMsg} /></div>}
            </div>
          </div>

          </>}
          {errorMsg && (
            <div role="alert" className="p-4 bg-destructive-soft border border-destructive/20 rounded-lg text-destructive text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div role="status" className="flex items-center gap-3 p-4 bg-success-soft border border-success/20 rounded-lg text-success text-sm font-medium">
              <CheckCircle size={18} className="flex-shrink-0" />
              {successMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-3 border-t border-border pt-6">
            <button
              type="button"
              onClick={onBack}
              className="flex-1 px-4 py-3 border border-border rounded-lg text-foreground hover:bg-muted transition-colors font-semibold text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || !!successMsg || !canEnter || !attendanceReady || loadingWallets || walletList.length === 0}
              className="flex-[2] px-4 py-3 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              {isLoading ? "Saving..." : "Save Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
