import { useState } from "react";

export default function Sidebar({ activeTab, onTabChange }) {
  const tabs = [
    { id: "entries", label: "New Entries" },
    { id: "records", label: "Records" },
    { id: "members", label: "Members" },
    { id: "attendance", label: "Attendance" },
  ];

  return (
    <aside className="w-64 bg-sidebar text-sidebar-foreground flex flex-col h-screen border-r border-sidebar-border">
      <div className="p-6 border-b border-sidebar-border/30">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-sidebar-primary rounded-lg flex items-center justify-center font-bold text-sidebar-primary-foreground">
            SM
          </div>
          <div>
            <h1 className="font-bold text-base">St Monica&apos;s</h1>
            <p className="text-xs text-sidebar-foreground/70">Church</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-4 space-y-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`w-full text-left px-4 py-3 rounded-lg transition-all text-sm font-semibold ${
              activeTab === tab.id
                ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-md"
                : "text-sidebar-foreground hover:bg-sidebar-accent/20"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </aside>
  );
}