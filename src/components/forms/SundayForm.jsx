import { useState } from "react";
import { ArrowLeft, CheckCircle, Plus, X } from "lucide-react";
import FormField from "./FormField";
import { submitServiceRecord } from "../../Lib/Upload";

export default function SundayForm({ onBack }) {
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    offering: "",
    childrenOffering: "",
    contributions: "",
    tithe: "",
    numberChildren: "",
    numberAdults: "",
    totalAttendance: "",
  });

  const [customFields, setCustomFields] = useState([]);
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldValue, setNewFieldValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const addCustomField = () => {
    if (newFieldName.trim()) {
      setCustomFields((prev) => [
        ...prev,
        { id: Date.now().toString(), name: newFieldName, value: newFieldValue },
      ]);
      setNewFieldName("");
      setNewFieldValue("");
    }
  };

  const removeCustomField = (id) => {
    setCustomFields((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setSuccessMsg("");
  
    try {
      const numberChildren = parseInt(formData.numberChildren, 10) || 0;
      const numberAdults = parseInt(formData.numberAdults, 10) || 0;
      const totalAttendance =
        parseInt(formData.totalAttendance, 10) || numberChildren + numberAdults;
  
      const dataToSubmit = {
        date: formData.date,
        offering: parseFloat(formData.offering) || 0,
        childrenOffering: parseFloat(formData.childrenOffering) || 0,
        contributions: parseFloat(formData.contributions) || 0,
        tithe: parseFloat(formData.tithe) || 0,
        numberChildren,
        numberAdults,
        totalAttendance,
        serviceType: "sunday",
        timestamp: new Date().toISOString(),
        ...(customFields.length > 0 && { additionalInformation: customFields }),
      };
  
      await submitServiceRecord({
        type: "sunday-service",
        data: dataToSubmit,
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
        totalAttendance: "",
      });
      setCustomFields([]);
  
      setTimeout(() => onBack(), 1500);
    } catch (error) {
      console.error("Error saving data:", error);
    } finally {
      setIsLoading(false);
    }
  };
  
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">

      {/* ── Back button ── */}
      <div className="w-full max-w-3xl mb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={15} /> Go Back
        </button>
      </div>

      {/* ── Card ── */}
      <div className="w-full max-w-3xl bg-card rounded-xl p-8 border border-border shadow-sm">
        <h2 className="text-3xl font-bold text-foreground mb-1">
          Sunday Service Entry
        </h2>
        <p className="text-muted-foreground text-sm mb-8">
          Record offerings, attendance, and custom information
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

          {/* ── Financial ── */}
          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 pb-2 border-b border-border">
              Financial Information
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Offering"            type="number" name="offering"         value={formData.offering}         onChange={handleInputChange} placeholder="0.00" />
              <FormField label="Children's Offering" type="number" name="childrenOffering" value={formData.childrenOffering} onChange={handleInputChange} placeholder="0.00" />
            </div>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <FormField label="Contributions" type="number" name="contributions" value={formData.contributions} onChange={handleInputChange} placeholder="0.00" />
              <FormField label="Tithe"         type="number" name="tithe"         value={formData.tithe}         onChange={handleInputChange} placeholder="0.00" />
            </div>
          </div>

          {/* ── Attendance ── */}
          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 pb-2 border-b border-border">
              Attendance
            </h3>
            <div className="grid grid-cols-3 gap-4">
              <FormField label="Number of Children" type="number" name="numberChildren"  value={formData.numberChildren}  onChange={handleInputChange} />
              <FormField label="Number of Adults"   type="number" name="numberAdults"    value={formData.numberAdults}    onChange={handleInputChange} />
              <FormField label="Total Attendance"   type="number" name="totalAttendance" value={formData.totalAttendance} onChange={handleInputChange} />
            </div>
          </div>

          {/* ── Additional / custom fields ── */}
          <div className="border-t border-border pt-8">
            <h3 className="text-base font-semibold text-foreground mb-4 pb-2 border-b border-border">
              Additional Information
            </h3>

            {customFields.length > 0 && (
              <div className="space-y-2 mb-5 p-4 bg-muted/30 rounded-lg">
                {customFields.map((field) => (
                  <div key={field.id} className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{field.name}</p>
                      <p className="text-sm text-muted-foreground">{field.value}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCustomField(field.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                    >
                      <X size={12} /> Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Field name (e.g. Building Fund)"
                  value={newFieldName}
                  onChange={(e) => setNewFieldName(e.target.value)}
                  className="px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                />
                <input
                  type="text"
                  placeholder="Value"
                  value={newFieldValue}
                  onChange={(e) => setNewFieldValue(e.target.value)}
                  className="px-4 py-3 border border-border rounded-lg bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-secondary focus:border-transparent transition-all text-sm"
                />
              </div>
              <button
                type="button"
                onClick={addCustomField}
                className="inline-flex items-center gap-2 w-full justify-center px-4 py-3 text-sm border-2 border-secondary text-secondary-foreground hover:bg-secondary/10 rounded-lg transition-colors font-semibold"
              >
                <Plus size={15} /> Add Field
              </button>
            </div>
          </div>

          {/* ── Success ── */}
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
              disabled={isLoading}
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