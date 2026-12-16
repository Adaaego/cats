import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase/firebase";
import { useAuth } from "../../firebase/authContext";
import { useOrganization } from "../../firebase/organizationContext";
import { createWorkspaceScope } from "../../Lib/firestoreScope";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle, ChevronDown, Sun, CalendarDays, Wallet, Users } from "lucide-react";
import {
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";
import { sessionKey } from "../../Lib/attendanceService";
import { recentSunday, validServiceDate } from "../../Lib/serviceDates";
import FormField from "./FormField";

const createMonthKey = (dateString) => {
  const date = new Date(dateString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
};

const normalizeWallet = (id, data) => ({
  id,
  name: data?.name || "",
  currentBalance:
    Number(data?.currentBalance ?? data?.value ?? data?.balance ?? 0) || 0,
});

export default function SundayForm({ onBack }) {
  const workspace = useOrganization();
  const { authUser, userProfile, role } = useAuth();
  const officer = role === "data_entry";
  const recorderName = userProfile?.displayName || authUser?.displayName || authUser?.email || "";
  // The dashboard remounts forms when the authorized workspace changes.
  // Use that workspace for every reference, including related transaction records.
  const scope = createWorkspaceScope(workspace);

  const [walletList, setWalletList] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const [formData, setFormData] = useState({
    date: recentSunday(),
    offering: "",
    childrenOffering: "",
    contributions: "",
    tithe: "",
    serviceNumber: "1",
    numberChildren: "",
    numberAdults: "",
    sourceWalletId: "",
        recordedBy: recorderName,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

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

  const attendanceId = sessionKey(formData.date, "sunday", formData.serviceNumber);
  const [attendance, setAttendance] = useState(null);
  const [loadedAttendanceId, setLoadedAttendanceId] = useState(null);
  const attendanceLookupKey = `${workspace.organizationId}/${attendanceId}`;
  const attendanceReady = loadedAttendanceId === attendanceLookupKey;
  useEffect(() => {
    setLoadedAttendanceId(null);
    setAttendance(null);
    let active = true;
    const unsubscribe = onSnapshot(scope.doc("attendanceRecords", attendanceId), (snap) => {
      if (!active) return;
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
  const numberAdults = linked ? linked.presentMemberIds.length + linked.adultVisitorCount : Number(formData.numberAdults || 0);
  const numberChildren = linked ? linked.childrenCount : Number(formData.numberChildren || 0);
  const totalAttendance = numberAdults + numberChildren;


  const totalAmount = useMemo(() => {
    return (
      (parseFloat(formData.offering) || 0) +
      (parseFloat(formData.childrenOffering) || 0) +
      (parseFloat(formData.contributions) || 0) +
      (parseFloat(formData.tithe) || 0)
    );
  }, [
    formData.offering,
    formData.childrenOffering,
    formData.contributions,
    formData.tithe,
  ]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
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
      if (!validServiceDate(formData.date, "sunday")) throw new Error("Sunday services can only be recorded on Sundays.");
      if (!attendanceReady) throw new Error("Wait for attendance to load.");
      const manual = formData.numberAdults !== "" || formData.numberChildren !== "";
      if (!linked && manual && ![numberAdults, numberChildren].every(n => Number.isInteger(n) && n >= 0 && n <= 100000)) throw new Error("Enter valid attendance counts.");
      const offeringAmount = parseFloat(formData.offering) || 0;
      const childrenOfferingAmount = parseFloat(formData.childrenOffering) || 0;
      const contributionsAmount = parseFloat(formData.contributions) || 0;
      const titheAmount = parseFloat(formData.tithe) || 0;

      if (!selectedWallet) {
        throw new Error("Selected wallet does not exist");
      }

      if (totalAmount <= 0) {
        throw new Error("Please enter at least one income amount");
      }

      const serviceRecordRef = scope.newDoc("service-records");
      const walletRef = scope.doc("wallets", formData.sourceWalletId);
      const monthKey = createMonthKey(formData.date);

      // Officers submit through the server; direct wallet writes remain admin-only.
      if (officer) {
        await httpsCallable(functions, "submitOfficerEntry")({
          organizationId: workspace.organizationId, date: formData.date,
          walletId: formData.sourceWalletId, kind: "sunday", actor: formData.recordedBy, serviceNumber: formData.serviceNumber, linked: Boolean(linked), manual, numberAdults, numberChildren, offering: offeringAmount, childrenOffering: childrenOfferingAmount, contributions: contributionsAmount, tithe: titheAmount,
        });
      } else await runTransaction(db, async (transaction) => {
        const walletSnap = await transaction.get(walletRef);
        const attendanceRef = scope.doc("attendanceRecords", attendanceId);
        const attendanceSnap = await transaction.get(attendanceRef);
        const session = attendanceSnap.exists() ? attendanceSnap.data() : null;
        // Recheck inside the financial transaction to prevent concurrent manual entry.
        if (Boolean(session) !== Boolean(linked)) throw new Error("Attendance changed. Review the figures and submit again.");
        const adults = session ? session.presentMemberIds.length + session.adultVisitorCount : numberAdults;
        const children = session ? session.childrenCount : numberChildren;
        if (!session && manual) {
          transaction.set(attendanceRef, { schema: 2, date: formData.date, type: "sunday", number: formData.serviceNumber, status: "closed", manualHeadcount: true, presentMemberIds: [], rosterIds: [], adultVisitorCount: adults, childrenCount: children, recordedByUid: authUser.uid, closedByUid: authUser.uid, closedAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }

        if (!walletSnap.exists()) {
          throw new Error("Selected wallet does not exist");
        }

        const walletData = walletSnap.data();
        const currentBalance =
          Number(
            walletData?.currentBalance ??
              walletData?.value ??
              walletData?.balance ??
              0
          ) || 0;

        const newBalance = currentBalance + totalAmount;

        const serviceData = {
          date: formData.date,
          offering: offeringAmount,
          childrenOffering: childrenOfferingAmount,
          contributions: contributionsAmount,
          tithe: titheAmount,
          numberChildren: session || manual ? children : null,
          numberAdults: session || manual ? adults : null,
          totalAttendance: session || manual ? adults + children : null,
          attendanceSessionId: attendanceId,
          serviceNumber: formData.serviceNumber,
          serviceType: "sunday",
          type: "sunday-service",
          sourceWalletId: selectedWallet.id,
          sourceWalletName: selectedWallet.name,
          recordedBy: formData.recordedBy.trim(),
          submittedByUid: authUser.uid,
          totalAmount,
          timestamp: serverTimestamp(),
        };

        transaction.set(serviceRecordRef, serviceData);

        if (offeringAmount > 0) {
          const ledgerRef = scope.newDoc("unified_ledger");
          transaction.set(ledgerRef, {
            budgetCode: "sunday-service",
            amount: offeringAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            recordedBy: formData.recordedBy.trim(),
          submittedByUid: authUser.uid,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Offering",
            timestamp: serverTimestamp(),
          });
        }

        if (childrenOfferingAmount > 0) {
          const ledgerRef = scope.newDoc("unified_ledger");
          transaction.set(ledgerRef, {
            budgetCode: "children-service",
            amount: childrenOfferingAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            recordedBy: formData.recordedBy.trim(),
          submittedByUid: authUser.uid,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Children Offering",
            timestamp: serverTimestamp(),
          });
        }

        if (contributionsAmount > 0) {
          const ledgerRef = scope.newDoc("unified_ledger");
          transaction.set(ledgerRef, {
            budgetCode: "special-offering",
            amount: contributionsAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            recordedBy: formData.recordedBy.trim(),
          submittedByUid: authUser.uid,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Contributions",
            timestamp: serverTimestamp(),
          });
        }

        if (titheAmount > 0) {
          const ledgerRef = scope.newDoc("unified_ledger");
          transaction.set(ledgerRef, {
            budgetCode: "tithes",
            amount: titheAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            recordedBy: formData.recordedBy.trim(),
          submittedByUid: authUser.uid,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Tithe",
            timestamp: serverTimestamp(),
          });
        }

        transaction.update(walletRef, {
          previousBalance: currentBalance,
          currentBalance: newBalance,
          value: newBalance,
          lastUpdated: serverTimestamp(),
        });
      });

      setSuccessMsg("Sunday entry recorded successfully!");
      setFormData({
        date: recentSunday(),
        offering: "",
        childrenOffering: "",
        contributions: "",
        tithe: "",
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
          Sunday Service Entry
        </h2>
        <p className="page-description mt-2">
          Record service offerings and congregation attendance.
        </p></div><span className="icon-container bg-warning-soft text-warning shrink-0"><Sun size={24} /></span></div>

        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="space-y-4"><h3 className="section-heading flex items-center gap-3"><span className="icon-container bg-warning-soft text-warning"><CalendarDays size={20} /></span>Service details</h3>
          <FormField
            label="Service Date"
            type="date"
            name="date"
            value={formData.date}
            onChange={handleInputChange}
            required
          /></div>

          <FormField label="Recorded by" name="recordedBy" type="text" value={formData.recordedBy} onChange={handleInputChange} required />

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-success-soft text-success"><Wallet size={20} /></span>
              Financial information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label="Offering (GHS)"
                type="number"
                name="offering"
                value={formData.offering}
                onChange={handleInputChange}
                placeholder="0.00"
              />
              <FormField
                label="Children's Offering (GHS)"
                type="number"
                name="childrenOffering"
                value={formData.childrenOffering}
                onChange={handleInputChange}
                placeholder="0.00"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
              <FormField
                label="Contributions (GHS)"
                type="number"
                name="contributions"
                value={formData.contributions}
                onChange={handleInputChange}
                placeholder="0.00"
              />
              <FormField
                label="Tithe (GHS)"
                type="number"
                name="tithe"
                value={formData.tithe}
                onChange={handleInputChange}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-4 mt-4">
              <div className="space-y-1.5">
                <label htmlFor="sunday-wallet" className="text-sm font-medium text-foreground">Destination Wallet</label>
                <div className="relative">
                  <select
                    id="sunday-wallet"
                    name="sourceWalletId"
                    value={formData.sourceWalletId}
                    onChange={handleInputChange}
                    disabled={isLoading || loadingWallets || walletList.length === 0}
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
                      <option key={wallet.id} value={wallet.id}>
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

              <div className="balance-card p-5 sm:p-6" aria-live="polite">
                <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wider text-white/80">Total money recorded</p><Wallet size={20} /></div>
                <p className="financial-value text-2xl sm:text-3xl mt-2 break-words">GHS {totalAmount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                <p className="text-sm text-white/80 mt-2">{selectedWallet ? `Funds will be added to ${selectedWallet.name} when saved.` : "Select a destination wallet to allocate these funds."}</p>
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-6">
            <h3 className="section-heading flex items-center gap-3 mb-4"><span className="icon-container bg-warning-soft text-warning"><Users size={20} /></span>
              Attendance
            </h3>
            <label className="block text-sm mb-3">Service number
              <select className="ml-2 rounded-lg border border-border bg-background p-2" name="serviceNumber" value={formData.serviceNumber} onChange={handleInputChange}>
                {[1,2,3,4,5].map(n => <option key={n} value={String(n)}>{["1st service", "2nd service", "3rd service", "4th service", "5th service"][n - 1]}</option>)}
              </select>
            </label>
            <p className="text-sm text-muted-foreground mb-3">{!attendanceReady ? "Loading attendance…" : linked ? (linked.status === "closed" ? "Final attendance from shared session" : "Provisional attendance — updates when closed") : "No session yet. Enter counts to finalise manually, or leave blank if not recorded."}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Number of Children">
                <input type="number" name="numberChildren" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked ? numberChildren : formData.numberChildren} onChange={handleInputChange} disabled={!!linked || !attendanceReady} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <FormField label="Number of Adults">
                <input type="number" name="numberAdults" min="0" max="100000" step="1" value={!attendanceReady ? "" : linked ? numberAdults : formData.numberAdults} onChange={handleInputChange} disabled={!!linked || !attendanceReady} className="w-full px-4 py-2 border border-border rounded-md bg-input text-foreground disabled:opacity-70" />
              </FormField>
              <div className="sm:col-span-2 flex items-center gap-3 rounded-xl bg-secondary p-4 text-secondary-foreground" aria-live="polite">
                <span className="icon-container bg-accent text-primary shrink-0"><Users size={22} /></span>
                <div className="flex-1"><p className="text-xs font-semibold uppercase tracking-wide">Total attendance</p><p className="text-xs text-muted-foreground mt-1">Children and adults combined</p></div>
                <p className="financial-value text-2xl sm:text-3xl">{!attendanceReady ? "Loading…" : !linked && formData.numberAdults === "" && formData.numberChildren === "" ? "Not recorded" : totalAttendance.toLocaleString("en-GH")}</p>
              </div>
            </div>
          </div>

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
              disabled={isLoading || loadingWallets || walletList.length === 0}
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