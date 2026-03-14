import { useState } from "react";
import { Sun, Moon, ArrowRight } from "lucide-react";
import SundayForm from "./forms/SundayForm";
import MidweekForm from "./forms/MidweekForm";

export default function NewEntriesTab() {
  const [formType, setFormType] = useState(null);

  if (formType === "sunday") return <SundayForm onBack={() => setFormType(null)} />;
  if (formType === "midweek") return <MidweekForm onBack={() => setFormType(null)} />;

  return (
    <div className="space-y-8 p-1">

      {/* Header */}
      <div>
        <h2 className="text-3xl font-bold text-foreground">New Entry</h2>
        <p className="text-muted-foreground mt-1">
          Choose the type of service to record information for
        </p>
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

        {/* Sunday */}
        <button
          onClick={() => setFormType("sunday")}
          className="group text-left rounded-xl p-7 border-2 border-border bg-card hover:border-secondary hover:shadow-md transition-all duration-200"
        >
          <div className="w-12 h-12 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center mb-5">
            <Sun size={24} strokeWidth={1.8} />
          </div>

          <h3 className="text-xl font-bold text-foreground mb-2">
            Sunday Service
          </h3>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            Record offerings, contributions, tithe, attendance numbers, and
            additional custom information for Sunday services.
          </p>

          <div className="inline-flex items-center gap-2 text-sm font-semibold text-secondary">
            Enter Details
            <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
          </div>
        </button>

        {/* Midweek */}
        <button
          onClick={() => setFormType("midweek")}
          className="group text-left rounded-xl p-7 border-2 border-border bg-card hover:border-accent hover:shadow-md transition-all duration-200"
        >
          <div className="w-12 h-12 rounded-xl bg-accent/10 text-accent flex items-center justify-center mb-5">
            <Moon size={24} strokeWidth={1.8} />
          </div>

          <h3 className="text-xl font-bold text-foreground mb-2">
            Mid-Week Service
          </h3>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            Record attendance numbers and offerings for mid-week services.
            Streamlined entry for your weekly gatherings.
          </p>

          <div className="inline-flex items-center gap-2 text-sm font-semibold text-accent">
            Enter Details
            <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
          </div>
        </button>

      </div>
    </div>
  );
}