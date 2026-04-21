import { useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../../firebase/firebase";
import FormField from "./FormField";

const IncomeForm = ({ onBack }) => {
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    amount: "",
    description: "",
    approvedBy: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errorMsg) setErrorMsg("");
  };

  const validateForm = () => {
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      setErrorMsg("Please enter a valid amount");
      return false;
    }
    if (!formData.description.trim()) {
      setErrorMsg("Please enter a description");
      return false;
    }
    if (!formData.approvedBy.trim()) {
      setErrorMsg("Please enter approver name");
      return false;
    }
    if (!formData.date) {
      setErrorMsg("Please select a date");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSuccessMsg("");
    setErrorMsg("");

    if (!validateForm()) return;

    setIsLoading(true);

    try {
      const dataToSubmit = {
        date: formData.date,
        amount: parseFloat(formData.amount),
        description: formData.description.trim(),
        approvedBy: formData.approvedBy.trim(),
        timestamp: serverTimestamp(),
      };

      await addDoc(collection(db, "incomes"), dataToSubmit);

      setSuccessMsg("Income recorded successfully!");
      setFormData({
        date: new Date().toISOString().split("T")[0],
        amount: "",
        description: "",
        approvedBy: "",
      });

      setTimeout(() => {
        onBack();
      }, 1500);
    } catch (error) {
      setErrorMsg("Failed to record income. Please try again.");
      console.error("Error recording income:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full flex justify-center px-4 py-6">
      <div className="w-full max-w-3xl space-y-8">
        <div>
          <button
            onClick={onBack}
            className="text-sm font-semibold text-primary hover:text-primary/80 transition-colors mb-4"
          >
            ← Back to Entries
          </button>
          <h2 className="text-3xl font-bold text-foreground">
            Record Income Entry
          </h2>
          <p className="text-muted-foreground mt-2">
            Record donations, gifts, and other income sources for the church
          </p>
        </div>

        {successMsg && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
            <p className="text-emerald-800 font-semibold text-sm">
              {successMsg}
            </p>
          </div>
        )}

        {errorMsg && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-800 font-semibold text-sm">{errorMsg}</p>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-card rounded-xl border border-border p-8 space-y-6 shadow-sm"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormField
              label="Date"
              type="date"
              name="date"
              value={formData.date}
              onChange={handleInputChange}
              required
              disabled={isLoading}
            />
            <FormField
              label="Amount"
              type="number"
              name="amount"
              value={formData.amount}
              onChange={handleInputChange}
              placeholder="Enter amount"
              step="0.01"
              required
              disabled={isLoading}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-foreground mb-3">
              Description
            </label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              placeholder="e.g., Member donation, Gift, Fundraising proceeds"
              className="w-full h-32 resize-none px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
              required
              disabled={isLoading}
            />
          </div>

          <FormField
            label="Approved By"
            type="text"
            name="approvedBy"
            value={formData.approvedBy}
            onChange={handleInputChange}
            placeholder="Enter approver name or committee"
            required
            disabled={isLoading}
          />

          <div className="flex gap-4 pt-6">
            <button
              type="submit"
              disabled={isLoading}
              className="flex-1 px-6 py-3 text-white rounded-lg font-semibold transition-colors disabled:opacity-50"
              style={{ backgroundColor: "#1C5181" }}
              onMouseEnter={(e) => {
                if (!isLoading)
                  e.currentTarget.style.backgroundColor = "#17456d";
              }}
              onMouseLeave={(e) => {
                if (!isLoading)
                  e.currentTarget.style.backgroundColor = "#1C5181";
              }}
            >
              {isLoading ? "Recording..." : "Record Income"}
            </button>
            <button
              type="button"
              onClick={onBack}
              disabled={isLoading}
              className="flex-1 px-6 py-3 bg-muted text-foreground hover:bg-muted/80 rounded-lg font-semibold transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default IncomeForm;
