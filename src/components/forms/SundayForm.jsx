import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle, ChevronDown } from "lucide-react";
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../firebase/firebase";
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
  const [walletList, setWalletList] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    offering: "",
    childrenOffering: "",
    contributions: "",
    tithe: "",
    numberChildren: "",
    numberAdults: "",
    sourceWalletId: "",
  });

  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, "wallets"),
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

  const totalAttendance = useMemo(() => {
    const numberChildren = parseInt(formData.numberChildren, 10) || 0;
    const numberAdults = parseInt(formData.numberAdults, 10) || 0;
    return numberChildren + numberAdults;
  }, [formData.numberChildren, formData.numberAdults]);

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
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMsg) setErrorMsg("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setSuccessMsg("");
    setErrorMsg("");

    try {
      const numberChildren = parseInt(formData.numberChildren, 10) || 0;
      const numberAdults = parseInt(formData.numberAdults, 10) || 0;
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

      const serviceRecordRef = doc(collection(db, "service-records"));
      const walletRef = doc(db, "wallets", formData.sourceWalletId);
      const monthKey = createMonthKey(formData.date);

      await runTransaction(db, async (transaction) => {
        const walletSnap = await transaction.get(walletRef);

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
          numberChildren,
          numberAdults,
          totalAttendance,
          serviceType: "sunday",
          type: "sunday-service",
          sourceWalletId: selectedWallet.id,
          sourceWalletName: selectedWallet.name,
          totalAmount,
          timestamp: serverTimestamp(),
        };

        transaction.set(serviceRecordRef, serviceData);

        if (offeringAmount > 0) {
          const ledgerRef = doc(collection(db, "unified_ledger"));
          transaction.set(ledgerRef, {
            budgetCode: "sunday-service",
            amount: offeringAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Offering",
            timestamp: serverTimestamp(),
          });
        }

        if (childrenOfferingAmount > 0) {
          const ledgerRef = doc(collection(db, "unified_ledger"));
          transaction.set(ledgerRef, {
            budgetCode: "children-service",
            amount: childrenOfferingAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Children Offering",
            timestamp: serverTimestamp(),
          });
        }

        if (contributionsAmount > 0) {
          const ledgerRef = doc(collection(db, "unified_ledger"));
          transaction.set(ledgerRef, {
            budgetCode: "special-offering",
            amount: contributionsAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
            sourceCollection: "service-records",
            sourceRecordId: serviceRecordRef.id,
            serviceType: "sunday",
            lineItem: "Contributions",
            timestamp: serverTimestamp(),
          });
        }

        if (titheAmount > 0) {
          const ledgerRef = doc(collection(db, "unified_ledger"));
          transaction.set(ledgerRef, {
            budgetCode: "tithes",
            amount: titheAmount,
            entryType: "income",
            date: formData.date,
            monthKey,
            walletId: selectedWallet.id,
            walletName: selectedWallet.name,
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
        date: new Date().toISOString().split("T")[0],
        offering: "",
        childrenOffering: "",
        contributions: "",
        tithe: "",
        numberChildren: "",
        numberAdults: "",
        sourceWalletId: "",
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
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-3xl mb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={15} /> Go Back
        </button>
      </div>

      <div className="w-full max-w-3xl bg-card rounded-xl p-8 border border-border shadow-sm">
        <h2 className="text-3xl font-bold text-foreground mb-1">
          Sunday Service Entry
        </h2>
        <p className="text-muted-foreground text-sm mb-8">
          Record offerings, attendance, and source
        </p>

        <form onSubmit={handleSubmit} className="space-y-8">
          <FormField
            label="Date"
            type="date"
            name="date"
            value={formData.date}
            onChange={handleInputChange}
            required
          />

          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 pb-2 border-b border-border">
              Financial Information
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                label="Offering"
                type="number"
                name="offering"
                value={formData.offering}
                onChange={handleInputChange}
                placeholder="0.00"
              />
              <FormField
                label="Children's Offering"
                type="number"
                name="childrenOffering"
                value={formData.childrenOffering}
                onChange={handleInputChange}
                placeholder="0.00"
              />
            </div>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <FormField
                label="Contributions"
                type="number"
                name="contributions"
                value={formData.contributions}
                onChange={handleInputChange}
                placeholder="0.00"
              />
              <FormField
                label="Tithe"
                type="number"
                name="tithe"
                value={formData.tithe}
                onChange={handleInputChange}
                placeholder="0.00"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Source</label>
                <div className="relative">
                  <select
                    name="sourceWalletId"
                    value={formData.sourceWalletId}
                    onChange={handleInputChange}
                    disabled={isLoading || loadingWallets || walletList.length === 0}
                    className="w-full h-11 px-4 pr-10 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary appearance-none"
                    required
                  >
                    <option value="">
                      {loadingWallets
                        ? "Loading wallets..."
                        : walletList.length === 0
                        ? "No wallets available"
                        : "Select source"}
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

              <FormField
                label="Total Money Recorded"
                type="number"
                name="totalAmount"
                value={totalAmount}
                readOnly
              />
            </div>
          </div>

          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 pb-2 border-b border-border">
              Attendance
            </h3>
            <div className="grid grid-cols-3 gap-4">
              <FormField
                label="Number of Children"
                type="number"
                name="numberChildren"
                value={formData.numberChildren}
                onChange={handleInputChange}
              />
              <FormField
                label="Number of Adults"
                type="number"
                name="numberAdults"
                value={formData.numberAdults}
                onChange={handleInputChange}
              />
              <FormField
                label="Total Attendance"
                type="number"
                name="totalAttendance"
                value={totalAttendance}
                readOnly
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium">
              <CheckCircle size={18} className="flex-shrink-0" />
              {successMsg}
            </div>
          )}

          <div className="flex gap-3 pt-2">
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
              className="flex-1 px-4 py-3 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              {isLoading ? "Saving..." : "Save Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}