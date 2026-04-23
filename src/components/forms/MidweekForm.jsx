import { useMemo, useState } from "react";
import { ArrowLeft, CheckCircle, ChevronDown } from "lucide-react";
import FormField from "./FormField";
import { submitServiceRecord } from "../../Lib/Upload";

export default function MidweekForm({ onBack }) {
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split("T")[0],
    serviceDay: "Wednesday",
    offering: "",
    numberChildren: "",
    numberAdults: "",
  });

  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  const totalAttendance = useMemo(() => {
    const numberChildren = parseInt(formData.numberChildren, 10) || 0;
    const numberAdults = parseInt(formData.numberAdults, 10) || 0;
    return numberChildren + numberAdults;
  }, [formData.numberChildren, formData.numberAdults]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setSuccessMsg("");

    try {
      const numberChildren = parseInt(formData.numberChildren, 10) || 0;
      const numberAdults = parseInt(formData.numberAdults, 10) || 0;

      const dataToSubmit = {
        date: formData.date,
        serviceDay: formData.serviceDay,
        offering: parseFloat(formData.offering) || 0,
        numberChildren,
        numberAdults,
        totalAttendance,
        serviceType: "midweek",
        timestamp: new Date().toISOString(),
      };

      await submitServiceRecord({
        type: "mid-week-service",
        data: dataToSubmit,
      });

      setSuccessMsg("Mid-week entry recorded successfully!");
      setFormData({
        date: new Date().toISOString().split("T")[0],
        serviceDay: "Wednesday",
        offering: "",
        numberChildren: "",
        numberAdults: "",
      });

      setTimeout(() => onBack(), 1500);
    } catch (error) {
      console.error("Error saving data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl mb-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-semibold text-sm transition-colors"
        >
          <ArrowLeft size={15} /> Go Back
        </button>
      </div>

      <div className="w-full max-w-2xl bg-card rounded-xl p-8 border border-border shadow-sm">
        <h2 className="text-3xl font-bold text-foreground mb-1">
          Mid-Week Service Entry
        </h2>
        <p className="text-muted-foreground text-sm mb-8">
          Record offerings and attendance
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

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">Service Day</label>
            <div className="relative">
              <select
                name="serviceDay"
                value={formData.serviceDay}
                onChange={handleInputChange}
                className="w-full h-11 px-4 pr-10 border border-border rounded-lg bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary appearance-none"
              >
                <option value="Wednesday">Wednesday</option>
                <option value="Friday">Friday</option>
              </select>
              <ChevronDown
                size={16}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
              />
            </div>
          </div>

          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 pb-2 border-b border-border">
              Financial Information
            </h3>
            <FormField
              label="Offering"
              type="number"
              name="offering"
              value={formData.offering}
              onChange={handleInputChange}
              placeholder="0.00"
            />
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