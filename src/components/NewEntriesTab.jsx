import { useState } from "react";
import SundayForm from "./forms/SundayForm";
import MidweekForm from "./forms/MidweekForm";

export default function NewEntriesTab() {
  const [formType, setFormType] = useState(null);

  if (formType === "sunday") {
    return <SundayForm onBack={() => setFormType(null)} />;
  }

  if (formType === "midweek") {
    return <MidweekForm onBack={() => setFormType(null)} />;
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-bold text-foreground">
          Enter New Service Entry
        </h2>
        <p className="text-muted-foreground mt-2">
          Choose the type of service to record information for
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <button
          onClick={() => setFormType("sunday")}
          className="group p-8 bg-card border-2 border-secondary rounded-xl hover:border-secondary hover:shadow-lg hover:bg-secondary/5 transition-all text-left"
        >
          <div className="flex items-start justify-between mb-4">
            <div className="w-12 h-12 bg-secondary/20 rounded-lg flex items-center justify-center group-hover:bg-secondary/30 transition-colors">
              <span className="text-lg font-bold text-secondary">S</span>
            </div>
          </div>
          <h3 className="text-2xl font-bold text-foreground mb-2">
            Sunday Service
          </h3>
          <p className="text-sm text-muted-foreground mb-6">
            Record offerings, contributions, tithe, attendance numbers, and
            additional custom information for Sunday services
          </p>
          <div className="inline-flex items-center text-sm font-semibold text-secondary group-hover:gap-2 transition-all gap-1">
            Enter Details
            <span>→</span>
          </div>
        </button>

        <button
          onClick={() => setFormType("midweek")}
          className="group p-8 bg-card border-2 border-accent rounded-xl hover:border-accent hover:shadow-lg hover:bg-accent/5 transition-all text-left"
        >
          <div className="flex items-start justify-between mb-4">
            <div className="w-12 h-12 bg-accent/20 rounded-lg flex items-center justify-center group-hover:bg-accent/30 transition-colors">
              <span className="text-lg font-bold text-accent">M</span>
            </div>
          </div>
          <h3 className="text-2xl font-bold text-foreground mb-2">
            Mid-Week Service
          </h3>
          <p className="text-sm text-muted-foreground mb-6">
            Record attendance numbers and offerings for mid-week services.
            Streamlined entry for your weekly gatherings
          </p>
          <div className="inline-flex items-center text-sm font-semibold text-accent group-hover:gap-2 transition-all gap-1">
            Enter Details
            <span>→</span>
          </div>
        </button>
      </div>
    </div>
  );
}