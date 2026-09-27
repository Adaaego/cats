import {
  FilePen,
  FileText,
  Users,
  CalendarCheck,
  Church,
  LogOut,
  Menu,
  X,
  Wallet,
  BarChart3,
  PiggyBank,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { doSignOut } from "../firebase/authMethods";

export default function Sidebar({ activeTab, onTabChange }) {
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const tabs = [
    { id: "entries", label: "New Entries", Icon: FilePen, badge: 3 },
    { id: "balances", label: "Wallets & Balances", Icon: Wallet },
    { id: "records", label: "Records", Icon: FileText },
    { id: "income-expense", label: "Income & Expense", Icon: Wallet },
    {
      id: "budget-management",
      label: "Budget Management",
      Icon: PiggyBank,
    },
    {
      id: "monthly-reports",
      label: "Financial Reports",
      Icon: BarChart3,
    },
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
    if (activeTab !== id) {
      onTabChange(id);
    }

    setMobileOpen(false);
  };

  const renderSidebarContent = (isMobile = false) => {
    const collapsed = !isMobile && sidebarCollapsed;

    return (
      <>
        <div
          className={`flex items-center border-b border-[#E5E5E5] ${
            collapsed
              ? "justify-center px-3 py-5"
              : "justify-between px-5 py-5"
          }`}
        >
          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "gap-3"
            }`}
          >
            <div className="w-9 h-9 rounded-lg bg-black flex items-center justify-center flex-shrink-0">
              <Church size={18} strokeWidth={1.8} color="white" />
            </div>

            {!collapsed && (
              <div>
                <h1 className="text-[14px] font-semibold text-black leading-tight">
                  St. Monica
                </h1>

                <p className="text-[11px] text-[#8A8A8A] mt-0.5">
                  Baatsona Parish
                </p>
              </div>
            )}
          </div>

          {isMobile && (
            <button
              onClick={() => setMobileOpen(false)}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-[#666666] hover:bg-[#F1F1F1] hover:text-black transition-colors"
            >
              <X size={17} strokeWidth={1.8} />
            </button>
          )}
        </div>

        {!collapsed && (
          <div className="px-5 pt-6 pb-2">
            <p className="text-[10px] uppercase tracking-[0.12em] font-medium text-[#A3A3A3]">
              Main Menu
            </p>
          </div>
        )}

        {collapsed && <div className="h-4" />}

        <nav className="flex-1 px-3 space-y-1">
          {tabs.map(({ id, label, Icon, badge }) => {
            const isActive = activeTab === id;

            return (
              <button
                key={id}
                onClick={() => handleTabChange(id)}
                title={collapsed ? label : undefined}
                className={`relative w-full flex items-center rounded-lg transition-colors duration-150 ${
                  collapsed
                    ? "justify-center px-2 py-2.5"
                    : "gap-3 px-3 py-2.5"
                } ${
                  isActive
                    ? "bg-[#F1F1F1] text-black"
                    : "text-[#666666] hover:bg-[#F7F7F7] hover:text-black"
                }`}
              >
                <Icon
                  size={17}
                  strokeWidth={1.8}
                  className="flex-shrink-0"
                />

                {!collapsed && (
                  <>
                    <span className="text-[13px] font-medium whitespace-nowrap">
                      {label}
                    </span>

                    {badge && (
                      <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-black text-white text-[10px] font-medium flex items-center justify-center">
                        {badge}
                      </span>
                    )}
                  </>
                )}

                {collapsed && badge && (
                  <span className="absolute top-[6px] right-[8px] w-2 h-2 rounded-full bg-black" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-3 py-4 border-t border-[#E5E5E5]">
          <button
            onClick={handleSignOut}
            title={collapsed ? "Sign Out" : undefined}
            className={`w-full flex items-center rounded-lg text-[#666666] hover:bg-[#F7F7F7] hover:text-black transition-colors duration-150 ${
              collapsed
                ? "justify-center px-2 py-2.5"
                : "gap-3 px-3 py-2.5"
            }`}
          >
            <LogOut size={17} strokeWidth={1.8} />

            {!collapsed && (
              <span className="text-[13px] font-medium">
                Sign Out
              </span>
            )}
          </button>
        </div>
      </>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:flex ${
          sidebarCollapsed ? "w-[72px]" : "w-[240px]"
        } flex-col h-screen bg-white border-r border-[#E5E5E5] relative flex-shrink-0 transition-all duration-300`}
      >
        <button
          onClick={() => setSidebarCollapsed((current) => !current)}
          className="absolute top-[26px] -right-3 z-30 w-6 h-6 rounded-md bg-white border border-[#DCDCDC] flex items-center justify-center text-[#777777] hover:text-black hover:bg-[#F7F7F7] transition-colors shadow-sm"
          title={
            sidebarCollapsed
              ? "Expand sidebar"
              : "Collapse sidebar"
          }
        >
          {sidebarCollapsed ? (
            <ChevronRight size={14} strokeWidth={1.8} />
          ) : (
            <ChevronLeft size={14} strokeWidth={1.8} />
          )}
        </button>

        <div className="flex flex-col h-full overflow-hidden">
          {renderSidebarContent(false)}
        </div>
      </aside>

      <header className="lg:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-white border-b border-[#E5E5E5] flex items-center justify-between px-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-black flex items-center justify-center">
            <Church size={16} strokeWidth={1.8} color="white" />
          </div>

          <div>
            <p className="text-[13px] font-semibold text-black leading-tight">
              St. Monica
            </p>

            <p className="text-[10px] text-[#8A8A8A]">
              Baatsona Parish
            </p>
          </div>
        </div>

        <button
          onClick={() => setMobileOpen(true)}
          className="w-9 h-9 flex items-center justify-center rounded-lg text-[#555555] hover:bg-[#F1F1F1] hover:text-black transition-colors"
        >
          <Menu size={19} strokeWidth={1.8} />
        </button>
      </header>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          onClick={() => setMobileOpen(false)}
        >
          <div className="absolute inset-0 bg-black/20" />

          <aside
            className="relative w-[260px] h-full bg-white flex flex-col shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}