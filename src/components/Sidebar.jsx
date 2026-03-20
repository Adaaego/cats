import {
  FilePen,
  FileText,
  Users,
  CalendarCheck,
  Church,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { doSignOut } from "../firebase/authMethods";

export default function Sidebar({ activeTab, onTabChange }) {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const tabs = [
    { id: "entries", label: "New Entries", Icon: FilePen, badge: 3 },
    { id: "records", label: "Records", Icon: FileText },
    { id: "members", label: "Members", Icon: Users },
    { id: "attendance", label: "Attendance", Icon: CalendarCheck },
  ];

  const handleSignOut = async () => {
    try {
      await doSignOut();
      navigate("/");
    } catch (error) {
      console.error("Sign out failed:", error);
    }
  };

  const handleTabChange = (id) => {
    if (activeTab !== id) onTabChange(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <>
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(90deg, transparent, #c4a464, transparent)" }}
      />

      <div
        className="absolute bottom-6 right-5 text-[80px] font-serif leading-none pointer-events-none select-none"
        style={{ color: "rgba(196, 164, 100, 0.04)" }}
      >
        ✝
      </div>

      {/* Logo */}
      <div className="p-6 pb-5 flex items-center justify-between" style={{ borderBottom: "1px solid rgba(196, 164, 100, 0.1)" }}>
        <div className="flex items-center gap-3">
          <div
            className="w-[42px] h-[42px] rounded-[10px] flex items-center justify-center flex-shrink-0"
            style={{
              background: "linear-gradient(135deg, #c4a464, #a8893e)",
              boxShadow: "0 4px 16px rgba(196, 164, 100, 0.3)",
            }}
          >
            <Church size={22} strokeWidth={1.8} color="white" />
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

        {/* Close button — mobile only */}
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden flex items-center justify-center w-8 h-8 rounded-lg"
          style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }}
        >
          <X size={16} />
        </button>
      </div>

      <p
        className="px-5 pt-5 pb-2 text-[9.5px] uppercase tracking-[0.14em] font-medium"
        style={{ color: "rgba(196, 164, 100, 0.4)" }}
      >
        Main Menu
      </p>

      <nav className="flex-1 px-3 space-y-0.5">
        {tabs.map(({ id, label, Icon, badge }) => {
          const isActive = activeTab === id;

          return (
            <button
              key={id}
              onClick={() => handleTabChange(id)}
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
                  background: isActive ? "rgba(196, 164, 100, 0.15)" : "rgba(255, 255, 255, 0.04)",
                  color: isActive ? "#c4a464" : "rgba(255,255,255,0.4)",
                }}
              >
                <Icon size={15} strokeWidth={1.8} />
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

      {/* Sign out */}
      <div className="px-3 pb-3">
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-[14px] py-[11px] rounded-[9px] text-left transition-all duration-200"
          style={{
            background: "transparent",
            border: "1px solid rgba(196, 164, 100, 0.12)",
          }}
        >
          <div
            className="w-8 h-8 rounded-[7px] flex items-center justify-center flex-shrink-0"
            style={{
              background: "rgba(255, 255, 255, 0.04)",
              color: "rgba(255,255,255,0.5)",
            }}
          >
            <LogOut size={15} strokeWidth={1.8} />
          </div>
          <span
            className="text-[13.5px] font-medium tracking-tight"
            style={{ color: "rgba(255,255,255,0.6)" }}
          >
            Sign Out
          </span>
        </button>
      </div>

      {/* User footer */}
      <div
        className="px-5 py-4 flex items-center gap-2.5 cursor-pointer"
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
        <ChevronRight
          size={14}
          strokeWidth={1.8}
          style={{ color: "rgba(255,255,255,0.2)", flexShrink: 0 }}
        />
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex w-64 flex-col h-screen border-r relative overflow-hidden flex-shrink-0"
        style={{
          background: "linear-gradient(160deg, #0f1923 0%, #141e2b 60%, #0d1720 100%)",
          borderColor: "rgba(196, 164, 100, 0.15)",
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile top bar */}
      <div
        className="lg:hidden fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-4 h-14"
        style={{
          background: "linear-gradient(160deg, #0f1923 0%, #141e2b 100%)",
          borderBottom: "1px solid rgba(196, 164, 100, 0.15)",
        }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-[8px] flex items-center justify-center flex-shrink-0"
            style={{
              background: "linear-gradient(135deg, #c4a464, #a8893e)",
            }}
          >
            <Church size={16} strokeWidth={1.8} color="white" />
          </div>
          <span
            className="font-bold text-[15px] tracking-wide"
            style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", color: "#f0e8d6" }}
          >
            St. Monica
          </span>
        </div>

        <button
          onClick={() => setMobileOpen(true)}
          className="flex items-center justify-center w-9 h-9 rounded-lg"
          style={{ background: "rgba(196,164,100,0.1)", color: "#c4a464" }}
        >
          <Menu size={18} />
        </button>
      </div>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          onClick={() => setMobileOpen(false)}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

          {/* Drawer */}
          <aside
            className="relative w-72 flex flex-col h-full overflow-hidden"
            style={{
              background: "linear-gradient(160deg, #0f1923 0%, #141e2b 60%, #0d1720 100%)",
              borderRight: "1px solid rgba(196, 164, 100, 0.15)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}