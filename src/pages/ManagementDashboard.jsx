import { useEffect, useMemo, useRef, useState } from "react";

import Sidebar from "../components/Sidebar";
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

export default function Dashboard() {
  /*
   * `activeTab` represents the tab the user has selected.
   * `displayTab` represents the tab currently rendered on screen.
   *
   * Keeping these separate allows the current tab to animate out
   * before the next tab is displayed.
   */
  const [activeTab, setActiveTab] = useState("entries");
  const [displayTab, setDisplayTab] = useState("entries");

  /*
   * Controls the animation state used when switching between
   * dashboard sections.
   */
  const [transitionState, setTransitionState] = useState("idle");

  /*
   * Stores transition timer references so they can be cleared if
   * the dashboard unmounts before an animation has completed.
   */
  const timers = useRef([]);

  /*
   * Defines the visual order of the sidebar tabs.
   *
   * This order is also used to determine whether a tab transition
   * should move forward or backward.
   */
  const tabOrder = useMemo(
    () => [
      "entries",
      "balances",
      "records",
      "budget-management",
      "income-expense",
      "monthly-reports",
      "members",
      "attendance",
      "youth-church",
    ],
    []
  );

  /*
   * Determines the direction of the tab transition based on the
   * position of the selected tab in the sidebar.
   */
  const direction = useMemo(() => {
    const currentIndex = tabOrder.indexOf(displayTab);
    const nextIndex = tabOrder.indexOf(activeTab);

    return nextIndex >= currentIndex ? "forward" : "back";
  }, [activeTab, displayTab, tabOrder]);

  /*
   * Clear any active timers when the dashboard unmounts.
   * This prevents delayed state updates after the component is gone.
   */
  useEffect(() => {
    return () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current = [];
    };
  }, []);

  /*
   * Handles transitions between dashboard tabs.
   *
   * The current tab fades/slides out first. Once that animation
   * completes, the new tab is rendered and animated into view.
   */
  useEffect(() => {
    if (activeTab === displayTab) return;

    setTransitionState("exiting");

    const exitTimer = setTimeout(() => {
      setDisplayTab(activeTab);
      setTransitionState("pre-enter");

      /*
       * Allow the browser to render the pre-enter position before
       * starting the incoming animation.
       */
      requestAnimationFrame(() => {
        setTransitionState("entering");
      });

      const enterTimer = setTimeout(() => {
        setTransitionState("idle");
      }, 220);

      timers.current.push(enterTimer);
    }, 180);

    timers.current.push(exitTimer);
  }, [activeTab, displayTab]);

  /*
   * Renders the component associated with the currently displayed tab.
   *
   * The sidebar only changes `activeTab`; the transition logic above
   * determines when `displayTab` is updated.
   */
  const renderContent = () => {
    switch (displayTab) {
      case "entries":
        return <NewEntriesTab />;

      case "balances":
        return <BalancesTab />;

      case "records":
        return <RecordsTab />;

      case "income-expense":
        return <IncomeAndExpenseTab />;

      case "monthly-reports":
        return <MonthlyReportsTab />;

      case "chart-of-accounts":
        return <ChartOfAccountsTab />;

      case "outstanding-obligations":
        return <OutstandingObligationsTab />;

      case "members":
        return <MembersTab />;

      case "attendance":
        return <AttendanceTab />;

      case "budget-management":
        return <BudgetManagementTab />;

      case "youth-church":
        return <YouthChurchTab />;

      default:
        return <NewEntriesTab />;
    }
  };

  /*
   * Builds the classes used for the current tab transition state.
   */
  const panelClass = [
    "tab-panel",
    transitionState === "idle" ? "tab-idle" : "",
    transitionState === "exiting" ? `tab-exit tab-${direction}` : "",
    transitionState === "pre-enter"
      ? `tab-pre-enter tab-${direction}`
      : "",
    transitionState === "entering" ? "tab-enter" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <style>{`
        /*
         * Dashboard-level transition used when moving between
         * sidebar sections.
         */
        .tab-panel {
          will-change: transform, opacity;

          transition:
            opacity 180ms ease,
            transform 180ms cubic-bezier(.22, .61, .36, 1);
        }

        .tab-idle {
          opacity: 1;
          transform: translate3d(0, 0, 0);
        }

        .tab-exit {
          opacity: 0;
        }

        .tab-exit.tab-forward {
          transform: translate3d(-12px, 0, 0);
        }

        .tab-exit.tab-back {
          transform: translate3d(12px, 0, 0);
        }

        .tab-pre-enter {
          opacity: 0;
        }

        .tab-pre-enter.tab-forward {
          transform: translate3d(12px, 0, 0);
        }

        .tab-pre-enter.tab-back {
          transform: translate3d(-12px, 0, 0);
        }

        .tab-enter {
          opacity: 1;
          transform: translate3d(0, 0, 0);
        }

        /*
         * Respect the user's operating-system accessibility preference
         * by removing transitions when reduced motion is enabled.
         */
        @media (prefers-reduced-motion: reduce) {
          .tab-panel {
            transition: none !important;
          }
        }
      `}</style>

      {/*
       * Dashboard shell
       *
       * Sidebar:
       *   White background is handled inside the Sidebar component.
       *
       * Main content:
       *   #F6F6F6 provides a soft neutral background that is warmer
       *   and less harsh than pure white while still keeping the
       *   dashboard clean and minimal.
       */}
      <div className="flex h-screen bg-[#F6F6F6]">
        <Sidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />

        <main className="flex-1 min-w-0 overflow-auto bg-[#F6F6F6]">
          {/*
           * Mobile needs top spacing for the fixed mobile header.
           * Desktop does not need it because the sidebar sits beside
           * the content rather than above it.
           */}
          <div className="pt-14 px-4 pb-6 sm:px-5 lg:p-8">
            <div className={panelClass}>
              {renderContent()}
            </div>
          </div>
        </main>
      </div>
    </>
  );
}