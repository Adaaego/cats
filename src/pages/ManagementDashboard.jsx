import { useOrganization } from "../firebase/organizationContext";
import { useAuth } from "../firebase/authContext";
import { useRef, useState } from "react";

import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "motion/react";

import ParishOverviewTab from "../components/ParishOverviewTab";
import Sidebar from "../components/Sidebar";
import AnalyticsTab from "../components/AnalyticsTab";
import { canReadAnalytics } from "../Lib/useParishAnalytics";
import { canReadAuditRegister } from "../Lib/auditRegisterService";
import AuditActivityTab from "../components/AuditActivityTab";
import AttendanceTab from "../components/AttendanceTab";
import MembersTab from "../components/MembersTab";
import NewEntriesTab from "../components/NewEntriesTab";
import RecordsTab from "../components/RecordsTab";
import IncomeAndExpenseTab from "../components/IncomeAndExpenseTab";
import MonthlyReportsTab from "../components/MonthlyReportsTab";
import BudgetManagementTab from "../components/BudgetManagementTab";
import BalancesTab from "../components/BalancesTab";
import YouthChurchTab from "../components/YouthChurchTab";
import ChartOfAccountsTab from "../components/ChartOfAccountsTab";
import OutstandingObligationsTab from "../components/OutstandingObligationsTab";

// Keep all supported dashboard sections in one place.
// Their order determines the direction of the page transition.

const DASHBOARD_TABS = {
  overview: ParishOverviewTab,
  analytics: AnalyticsTab,
  entries: NewEntriesTab,
  records: RecordsTab,
  "audit-activity": AuditActivityTab,
  balances: BalancesTab,
  "income-expense": IncomeAndExpenseTab,
  "budget-management": BudgetManagementTab,
  "monthly-reports": MonthlyReportsTab,
  "chart-of-accounts": ChartOfAccountsTab,
  "outstanding-obligations": OutstandingObligationsTab,
  members: MembersTab,
  attendance: AttendanceTab,
  "youth-church": YouthChurchTab,
};

const TAB_ORDER = Object.keys(DASHBOARD_TABS);

// Motion manages the exit and entry lifecycle, removing the need
// for manual timers that could overlap during rapid navigation.

const panelVariants = {
  initial: ({ direction, reduceMotion }) => ({
    opacity: 0,
    x: reduceMotion ? 0 : direction * 12,
  }),

  animate: {
    opacity: 1,
    x: 0,
  },

  exit: ({ direction, reduceMotion }) => ({
    opacity: 0,
    x: reduceMotion ? 0 : direction * -12,
  }),
};

export default function Dashboard() {
  const workspace = useOrganization();
  const { authUser } = useAuth();
  if (!workspace.authorized) return null;
  // Remount all tab state and listeners when the account or permissions change.
  const key = JSON.stringify([authUser?.uid, workspace.organizationId, workspace.tenantId, workspace.permissions]);
  return <DashboardContent key={key} canCreate={workspace.can("finance.create")} canAnalytics={canReadAnalytics(workspace)} canAudit={canReadAuditRegister(workspace)} />;
}

function DashboardContent({ canCreate, canAnalytics, canAudit }) {
  // The first page for authorized parish administrators is a summary,
  // not a transaction form. Other roles retain their existing entry point.
  const defaultTab = canAnalytics ? "overview" : canCreate ? "entries" : "records";
  const [navigation, setNavigation] = useState({
    activeTab: defaultTab,
    direction: 1,
  });

  const reduceMotion = useReducedMotion();

  // Track the last section that actually entered the screen.
  // This keeps transition direction consistent when users select
  // several tabs before the current exit animation finishes.

  const displayedTab = useRef(defaultTab);

  const { activeTab, direction } = navigation;

  const ActiveTab = DASHBOARD_TABS[activeTab];

  const transitionContext = {
    direction,
    reduceMotion: Boolean(reduceMotion),
  };

  // Ignore unsupported tab identifiers and repeated selections.
  // Selecting the current tab should not remount its component
  // or unnecessarily restart its Firestore subscriptions.

  const handleTabChange = (nextTab) => {
    if (!Object.hasOwn(DASHBOARD_TABS, nextTab) || (nextTab === "entries" && !canCreate) || (["analytics", "overview"].includes(nextTab) && !canAnalytics) || (nextTab === "audit-activity" && !canAudit)) return;

    const currentIndex = TAB_ORDER.indexOf(displayedTab.current);
    const nextIndex = TAB_ORDER.indexOf(nextTab);

    setNavigation((previous) => {
      if (previous.activeTab === nextTab) {
        return previous;
      }

      return {
        activeTab: nextTab,
        direction: nextIndex >= currentIndex ? 1 : -1,
      };
    });
  };

  return (
    <div className="flex h-screen bg-[#F6F6F6]">
      {/* Dashboard navigation */}

      <Sidebar
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />

      {/* Main dashboard content */}

      <main className="flex-1 min-w-0 overflow-auto bg-[#F6F6F6]">
        {/* Allow space for the fixed mobile navigation header. */}

        <div className="pt-14 px-4 pb-6 sm:px-5 lg:p-8">
          {/*
           * Wait for the outgoing section to finish animating
           * before mounting the next section.
           *
           * This allows the outgoing component to clean up its
           * subscriptions before the incoming component starts
           * its own real-time listeners.
           */}

          <AnimatePresence
            mode="wait"
            initial={false}
            custom={transitionContext}
          >
            <motion.div
              key={activeTab}
              custom={transitionContext}
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{
                duration: reduceMotion ? 0 : 0.18,
                ease: [0.22, 0.61, 0.36, 1],
              }}
              onAnimationStart={(definition) => {
                if (definition === "animate") {
                  displayedTab.current = activeTab;
                }
              }}
            >
              <ActiveTab {...(activeTab === "overview" ? { onNavigate: handleTabChange } : {})} />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
