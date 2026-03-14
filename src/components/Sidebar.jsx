import { useState } from "react";

const Icons = {
  NewEntries: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
    </svg>
  ),
  Records: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
      <polyline points="14 2 14 8 20 8"/>
      <line x1="16" y1="13" x2="8" y2="13"/>
      <line x1="16" y1="17" x2="8" y2="17"/>
      <polyline points="10 9 9 9 8 9"/>
    </svg>
  ),
  Members: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
      <circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
    </svg>
  ),
  Attendance: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-[15px] h-[15px]">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/>
      <line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
      <path d="M9 16l2 2 4-4"/>
    </svg>
  ),
  ChurchLogo: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className="w-[22px] h-[22px]">
      <path d="M12 2v4M10 4h4"/>
      <path d="M5 10h14M5 10v10a1 1 0 001 1h4v-5h4v5h4a1 1 0 001-1V10"/>
      <path d="M9 10V7h6v3"/>
    </svg>
  ),
  Chevron: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="w-[14px] h-[14px]">
      <path d="M9 18l6-6-6-6"/>
    </svg>
  ),
};

export default function Sidebar({ activeTab, onTabChange }) {
  const tabs = [
    { id: "entries", label: "New Entries", Icon: Icons.NewEntries, badge: 3 },
    { id: "records", label: "Records", Icon: Icons.Records },
    { id: "members", label: "Members", Icon: Icons.Members },
    { id: "attendance", label: "Attendance", Icon: Icons.Attendance },
  ];

  return (
    <aside
      className="w-64 flex flex-col h-screen border-r relative overflow-hidden"
      style={{
        background: "linear-gradient(160deg, #0f1923 0%, #141e2b 60%, #0d1720 100%)",
        borderColor: "rgba(196, 164, 100, 0.15)",
      }}
    >
      {/* Top gold accent line */}
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(90deg, transparent, #c4a464, transparent)" }}
      />

      {/* Faint cross watermark */}
      <div
        className="absolute bottom-6 right-5 text-[80px] font-serif leading-none pointer-events-none select-none"
        style={{ color: "rgba(196, 164, 100, 0.04)" }}
      >
        ✝
      </div>

      {/* Header */}
      <div className="p-6 pb-5" style={{ borderBottom: "1px solid rgba(196, 164, 100, 0.1)" }}>
        <div className="flex items-center gap-3">
          <div
            className="w-[42px] h-[42px] rounded-[10px] flex items-center justify-center flex-shrink-0"
            style={{
              background: "linear-gradient(135deg, #c4a464, #a8893e)",
              boxShadow: "0 4px 16px rgba(196, 164, 100, 0.3)",
            }}
          >
            <Icons.ChurchLogo />
          </div>
          <div>
            <h1
              className="font-bold text-[17px] leading-tight tracking-wide"
              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: "#f0e8d6" }}
            >
              St. Monica
            </h1>
            <p
              className="text-[11px] mt-0.5 uppercase tracking-widest"
              style={{ color: "rgba(196, 164, 100, 0.7)" }}
            >
              Baatsona Parish
            </p>
          </div>
        </div>
      </div>

      {/* Nav section label */}
      <p
        className="px-5 pt-5 pb-2 text-[9.5px] uppercase tracking-[0.14em] font-medium"
        style={{ color: "rgba(196, 164, 100, 0.4)" }}
      >
        Main Menu
      </p>

      {/* Nav items */}
      <nav className="flex-1 px-3 space-y-0.5">
        {tabs.map(({ id, label, Icon, badge }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => onTabChange(id)}
              className="w-full flex items-center gap-3 px-[14px] py-[11px] rounded-[9px] text-left relative transition-all duration-200"
              style={{
                background: isActive ? "rgba(196, 164, 100, 0.12)" : "transparent",
                border: `1px solid ${isActive ? "rgba(196, 164, 100, 0.2)" : "transparent"}`,
              }}
            >
              {isActive && (
                <div
                  className="absolute left-0 top-[20%] bottom-[20%] w-[2.5px] rounded-r-sm"
                  style={{ background: "#c4a464", marginLeft: "-12px" }}
                />
              )}
              <div
                className="w-8 h-8 rounded-[7px] flex items-center justify-center flex-shrink-0 transition-all"
                style={{
                  background: isActive
                    ? "rgba(196, 164, 100, 0.15)"
                    : "rgba(255, 255, 255, 0.04)",
                  color: isActive ? "#c4a464" : "rgba(255,255,255,0.4)",
                }}
              >
                <Icon />
              </div>
              <span
                className="text-[13.5px] font-medium tracking-tight"
                style={{ color: isActive ? "#e8d9b8" : "rgba(255,255,255,0.5)" }}
              >
                {label}
              </span>
              {badge && (
                <span
                  className="ml-auto text-[10px] font-semibold px-[7px] py-[2px] rounded-full"
                  style={{ background: "rgba(196, 164, 100, 0.18)", color: "#c4a464" }}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer */}
      <div
        className="px-5 py-4 flex items-center gap-2.5 cursor-pointer group"
        style={{ borderTop: "1px solid rgba(196, 164, 100, 0.08)" }}
      >
        <div
          className="w-[30px] h-[30px] rounded-full flex items-center justify-center text-[11px] font-semibold tracking-wide flex-shrink-0"
          style={{
            background: "linear-gradient(135deg, #2a3a4a, #1e2d3d)",
            border: "1px solid rgba(196,164,100,0.2)",
            color: "#c4a464",
          }}
        >
          AD
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-medium" style={{ color: "rgba(255,255,255,0.6)" }}>
            Admin
          </p>
          <p className="text-[10px]" style={{ color: "rgba(196,164,100,0.5)" }}>
            Parish Secretary
          </p>
        </div>
        <div style={{ color: "rgba(255,255,255,0.2)" }}>
          <Icons.Chevron />
        </div>
      </div>
    </aside>
  );
}