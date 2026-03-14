import { useState } from "react";
import SundayForm from "./forms/SundayForm";
import MidweekForm from "./forms/MidweekForm";

const SunIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <circle cx="12" cy="12" r="5"/>
    <line x1="12" y1="1" x2="12" y2="3"/>
    <line x1="12" y1="21" x2="12" y2="23"/>
    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
    <line x1="1" y1="12" x2="3" y2="12"/>
    <line x1="21" y1="12" x2="23" y2="12"/>
    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
  </svg>
);

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>
  </svg>
);

const ArrowRight = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1">
    <path d="M5 12h14M12 5l7 7-7 7"/>
  </svg>
);

export default function NewEntriesTab() {
  const [formType, setFormType] = useState(null);

  if (formType === "sunday") return <SundayForm onBack={() => setFormType(null)} />;
  if (formType === "midweek") return <MidweekForm onBack={() => setFormType(null)} />;

  return (
    <div className="space-y-8 p-6">
      {/* Header */}
      <div>
        <p className="text-xs uppercase tracking-[0.14em] font-medium mb-2"
          style={{ color: "rgba(196, 164, 100, 0.7)" }}>
          New Entry
        </p>
        <h2 className="text-3xl font-bold text-foreground"
          style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
          Record a Service
        </h2>
        <p className="text-muted-foreground mt-1.5 text-sm">
          Choose the type of service to log information for
        </p>
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

        {/* Sunday */}
        <button
          onClick={() => setFormType("sunday")}
          className="group text-left rounded-2xl p-7 border transition-all duration-300 relative overflow-hidden"
          style={{
            background: "linear-gradient(145deg, rgba(196,164,100,0.06) 0%, rgba(196,164,100,0.02) 100%)",
            border: "1px solid rgba(196,164,100,0.18)",
          }}
          onMouseEnter={e => {
            e.currentTarget.style.border = "1px solid rgba(196,164,100,0.4)";
            e.currentTarget.style.boxShadow = "0 8px 32px rgba(196,164,100,0.1)";
          }}
          onMouseLeave={e => {
            e.currentTarget.style.border = "1px solid rgba(196,164,100,0.18)";
            e.currentTarget.style.boxShadow = "none";
          }}
        >
          {/* Subtle corner glow */}
          <div className="absolute top-0 right-0 w-32 h-32 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(196,164,100,0.08) 0%, transparent 70%)", transform: "translate(30%, -30%)" }} />

          <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-5"
            style={{ background: "rgba(196,164,100,0.12)", color: "#c4a464" }}>
            <SunIcon />
          </div>

          <h3 className="text-xl font-bold text-foreground mb-2"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", letterSpacing: "0.01em" }}>
            Sunday Service
          </h3>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            Record offerings, contributions, tithe, attendance numbers, and
            additional custom information for Sunday services.
          </p>

          <div className="flex items-center gap-2 text-sm font-semibold"
            style={{ color: "#c4a464" }}>
            Enter Details
            <ArrowRight />
          </div>
        </button>

        {/* Midweek */}
        <button
          onClick={() => setFormType("midweek")}
          className="group text-left rounded-2xl p-7 border transition-all duration-300 relative overflow-hidden"
          style={{
            background: "linear-gradient(145deg, rgba(99,130,180,0.06) 0%, rgba(99,130,180,0.02) 100%)",
            border: "1px solid rgba(99,130,180,0.18)",
          }}
          onMouseEnter={e => {
            e.currentTarget.style.border = "1px solid rgba(99,130,180,0.4)";
            e.currentTarget.style.boxShadow = "0 8px 32px rgba(99,130,180,0.1)";
          }}
          onMouseLeave={e => {
            e.currentTarget.style.border = "1px solid rgba(99,130,180,0.18)";
            e.currentTarget.style.boxShadow = "none";
          }}
        >
          <div className="absolute top-0 right-0 w-32 h-32 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(99,130,180,0.08) 0%, transparent 70%)", transform: "translate(30%, -30%)" }} />

          <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-5"
            style={{ background: "rgba(99,130,180,0.12)", color: "#6382b4" }}>
            <MoonIcon />
          </div>

          <h3 className="text-xl font-bold text-foreground mb-2"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", letterSpacing: "0.01em" }}>
            Mid-Week Service
          </h3>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            Record attendance numbers and offerings for mid-week services.
            Streamlined entry for your weekly gatherings.
          </p>

          <div className="flex items-center gap-2 text-sm font-semibold"
            style={{ color: "#6382b4" }}>
            Enter Details
            <ArrowRight />
          </div>
        </button>

      </div>
    </div>
  );
}