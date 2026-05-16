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

export default function Dashboard() {
  const [activeTab, setActiveTab] = useState("entries");
  const [displayTab, setDisplayTab] = useState("entries");
  const [transitionState, setTransitionState] = useState("idle");
  const timers = useRef([]);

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

  const direction = useMemo(() => {
    const currentIndex = tabOrder.indexOf(displayTab);
    const nextIndex = tabOrder.indexOf(activeTab);
    return nextIndex >= currentIndex ? "forward" : "back";
  }, [activeTab, displayTab, tabOrder]);

  useEffect(() => {
    return () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current = [];
    };
  }, []);

  useEffect(() => {
    if (activeTab === displayTab) return;

    setTransitionState("exiting");

    const exitTimer = setTimeout(() => {
      setDisplayTab(activeTab);
      setTransitionState("pre-enter");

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

  const panelClass = [
    "tab-panel",
    transitionState === "idle" ? "tab-idle" : "",
    transitionState === "exiting" ? `tab-exit tab-${direction}` : "",
    transitionState === "pre-enter" ? `tab-pre-enter tab-${direction}` : "",
    transitionState === "entering" ? "tab-enter" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <style>{`
        .tab-panel {
          will-change: transform, opacity;
          transition:
            opacity 180ms ease,
            transform 180ms cubic-bezier(.22,.61,.36,1);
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

        @media (prefers-reduced-motion: reduce) {
          .tab-panel {
            transition: none !important;
          }
        }
      `}</style>

      <div className="flex h-screen bg-background">
        <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />

        <main className="flex-1 overflow-auto">
          <div className="pt-14 px-4 pb-6 lg:p-8">
            <div className={panelClass}>{renderContent()}</div>
          </div>
        </main>
      </div>
    </>
  );
}