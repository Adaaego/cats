import { useState } from "react";
import { ArrowLeft, CheckCircle } from "lucide-react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../../firebase/firebase";
import FormField from "./FormField";

const ExpenseForm = ({ onBack }) => {
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    amount: "",
    description: "",
    approvedBy: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setSuccessMsg("");

    try {
      const dataToSubmit = {
        date: formData.date,
        amount: parseFloat(formData.amount),
        description: formData.description.trim(),
        approvedBy: formData.approvedBy.trim(),
        timestamp: serverTimestamp(),
      };

      await addDoc(collection(db, "expenses"), dataToSubmit);

      setSuccessMsg("Expense recorded successfully!");
      setFormData({
        date: new Date().toISOString().split("T")[0],
        amount: "",
        description: "",
        approvedBy: "",
      });

      setTimeout(() => onBack(), 1500);
    } catch (error) {
      console.error("Error saving expense:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full flex justify-center px-4 py-6">
      <div className="w-full max-w-3xl">
        <button
          onClick={onBack}
          className="mb-8 text-primary hover:text-primary/80 font-semibold text-sm flex items-center gap-2"
        >
          <ArrowLeft size={15} />
          Go Back
        </button>

        <div className="bg-card rounded-xl p-8 border border-border shadow-sm">
          <h2 className="text-3xl font-bold text-foreground mb-2">Record Expense</h2>
          <p className="text-muted-foreground text-sm mb-8">
            Add an expense entry to the church account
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

            <FormField
              label="Amount"
              type="number"
              name="amount"
              value={formData.amount}
              onChange={handleInputChange}
              placeholder="0.00"
              step="0.01"
              required
            />

            <div>
              <label className="block text-sm font-semibold text-foreground mb-3">
                Description
              </label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleInputChange}
                placeholder="e.g. Building maintenance, utilities, supplies, etc."
                className="w-full h-32 resize-none px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                required
              />
            </div>

            <FormField
              label="Approved By"
              type="text"
              name="approvedBy"
              value={formData.approvedBy}
              onChange={handleInputChange}
              placeholder="Name of approver"
              required
            />

            {successMsg && (
              <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium">
                <CheckCircle size={18} className="flex-shrink-0" />
                {successMsg}
              </div>
            )}

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={onBack}
                className="flex-1 px-4 py-3 border border-border rounded-lg text-foreground hover:bg-muted transition-colors font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 px-4 py-3 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm text-white"
                style={{ backgroundColor: "#1C5181" }}
                onMouseEnter={(e) => {
                  if (!isLoading) e.currentTarget.style.backgroundColor = "#17456d";
                }}
                onMouseLeave={(e) => {
                  if (!isLoading) e.currentTarget.style.backgroundColor = "#1C5181";
                }}
              >
                {isLoading ? "Saving..." : "Record Expense"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ExpenseForm;