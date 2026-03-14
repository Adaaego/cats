import { useState } from "react";
import { serviceRecords } from "../../Lib/data-service";
import { Button } from "../ui/Button";
import FormField from "./FormField";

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
      const dataToSubmit = {
        ...formData,
        offering: parseFloat(formData.offering) || 0,
        childrenOffering: parseFloat(formData.childrenOffering) || 0,
        contributions: parseFloat(formData.contributions) || 0,
        tithe: parseFloat(formData.tithe) || 0,
        numberChildren: parseInt(formData.numberChildren) || 0,
        numberAdults: parseInt(formData.numberAdults) || 0,
        totalAttendance: parseInt(formData.totalAttendance) || 0,
        customFields,
        serviceType: "sunday",
        timestamp: new Date().toISOString(),
      };

      await serviceRecords.add(dataToSubmit);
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
    <div className="max-w-3xl">
      <button
        onClick={onBack}
        className="mb-8 text-primary hover:text-primary/80 font-semibold text-sm flex items-center gap-2"
      >
        Go Back
      </button>

      <div className="bg-card rounded-lg p-8 border border-border">
        <h2 className="text-3xl font-bold text-foreground mb-2">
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

          <div>
            <h3 className="text-lg font-semibold text-foreground mb-4">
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
          </div>

          <div>
            <h3 className="text-lg font-semibold text-foreground mb-4">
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
                value={formData.totalAttendance}
                onChange={handleInputChange}
              />
            </div>
          </div>

          <div className="border-t border-border pt-8">
            <h3 className="text-lg font-semibold text-foreground mb-4">
              Additional Information
            </h3>

            {customFields.length > 0 && (
              <div className="space-y-3 mb-6 p-4 bg-muted/30 rounded-lg">
                {customFields.map((field) => (
                  <div key={field.id} className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {field.name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {field.value}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCustomField(field.id)}
                      className="px-3 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded transition-colors"
                    >
                      Remove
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
                className="w-full px-4 py-3 text-sm border-2 border-secondary text-secondary-foreground hover:bg-secondary/10 rounded-lg transition-colors font-semibold"
              >
                Add Field
              </button>
            </div>
          </div>

          {successMsg && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm font-medium">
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