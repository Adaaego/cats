import { useEffect, useRef, useState } from "react";

import {
  Sun,
  Moon,
  ArrowRight,
  DollarSign,
  Receipt,
  Wallet,
} from "lucide-react";

import SundayForm from "./forms/SundayForm";
import MidweekForm from "./forms/MidweekForm";
import IncomeForm from "./forms/IncomeForm";
import ExpenseForm from "./forms/ExpenseForm";
import BudgetForm from "./forms/BudgetForm";

export default function NewEntriesTab() {
  /*
   * `view` stores the destination the user has selected.
   * `displayView` stores the view currently rendered on screen.
   *
   * They are intentionally separate so the current screen can animate
   * out before React switches to the next screen.
   */
  const [view, setView] = useState("menu");
  const [displayView, setDisplayView] = useState("menu");

  /*
   * Controls the animation state when moving between the entry menu
   * and the individual entry forms.
   */
  const [transitionState, setTransitionState] = useState("idle");

  /*
   * "forward" is used when opening a form.
   * "back" is used when returning to the main New Entry menu.
   */
  const [direction, setDirection] = useState("forward");

  /*
   * Stores timeout references so they can be safely cleared if the
   * component unmounts before an animation has completed.
   */
  const timers = useRef([]);

  useEffect(() => {
    return () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current = [];
    };
  }, []);

  /*
   * Handles the transition between screens.
   *
   * The current screen exits first, the displayed view is then updated,
   * and the new screen enters from the appropriate direction.
   */
  useEffect(() => {
    if (view === displayView) return;

    setTransitionState("exiting");

    const exitTimer = setTimeout(() => {
      setDisplayView(view);
      setTransitionState("pre-enter");

      /*
       * requestAnimationFrame allows the browser to render the initial
       * incoming position before starting the enter animation.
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
  }, [view, displayView]);

  /*
   * Central navigation function used by both the entry cards
   * and the Back actions inside the entry forms.
   */
  const goToView = (nextView) => {
    if (nextView === view) return;

    setDirection(nextView === "menu" ? "back" : "forward");
    setView(nextView);
  };

  /*
   * Builds the classes required for the current animation state.
   */
  const panelClass = [
    "ne-panel",
    transitionState === "idle" ? "ne-idle" : "",
    transitionState === "exiting" ? `ne-exit ne-${direction}` : "",
    transitionState === "pre-enter"
      ? `ne-pre-enter ne-${direction}`
      : "",
    transitionState === "entering" ? "ne-enter" : "",
  ]
    .filter(Boolean)
    .join(" ");

  /*
   * All entry menu items are defined here rather than repeating the
   * same card markup for every entry type.
   *
   * This makes future changes easier because a new entry type can
   * normally be added by adding another object to this array.
   */
  const entryOptions = [
    {
      id: "sunday",
      title: "Sunday Service",
      description:
        "Record offerings, contributions, tithe, attendance numbers, and additional information for Sunday services.",
      Icon: Sun,
    },
    {
      id: "midweek",
      title: "Mid-Week Service",
      description:
        "Record attendance numbers and offerings for mid-week services.",
      Icon: Moon,
    },
    {
      id: "income",
      title: "Income Entry",
      description:
        "Record donations, gifts, fundraising proceeds, and other church income.",
      Icon: DollarSign,
    },
    {
      id: "expense",
      title: "Expense Entry",
      description:
        "Record utilities, maintenance, supplies, and other approved church expenses.",
      Icon: Receipt,
    },
    {
      id: "budget",
      title: "Budget Form",
      description:
        "Create income or expense budget items for a selected month or year.",
      Icon: Wallet,
    },
  ];

  const renderContent = () => {
    if (displayView === "sunday") {
      return <SundayForm onBack={() => goToView("menu")} />;
    }

    if (displayView === "midweek") {
      return <MidweekForm onBack={() => goToView("menu")} />;
    }

    if (displayView === "income") {
      return <IncomeForm onBack={() => goToView("menu")} />;
    }

    if (displayView === "expense") {
      return <ExpenseForm onBack={() => goToView("menu")} />;
    }

    if (displayView === "budget") {
      return <BudgetForm onBack={() => goToView("menu")} />;
    }

    return (
      <div className="w-full">
        <div className="mb-7">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1F1F1F]">
            New Entry
          </h2>

          <p className="mt-1.5 text-sm sm:text-base text-[#706D68]">
            Choose the type of entry you want to record
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {entryOptions.map(({ id, title, description, Icon }) => (
            <button
              key={id}
              onClick={() => goToView(id)}
              className="
                group
                w-full
                text-left
                rounded-xl
                bg-white
                border
                border-[#E8E4DD]
                p-5
                sm:p-6
                transition-all
                duration-200
                hover:border-[#D8D0C3]
                hover:shadow-[0_4px_16px_rgba(31,31,31,0.04)]
                focus:outline-none
                focus:ring-2
                focus:ring-[#A88954]/20
              "
            >
              {/*
               * The icon treatment uses one shared warm neutral instead
               * of assigning different colors to Sunday, income, expense,
               * budget, etc.
               *
               * This keeps the dashboard visually calm while still giving
               * the interface a warmer character appropriate for the church.
               */}
              <div className="w-10 h-10 rounded-lg bg-[#F5F1EA] text-[#756347] flex items-center justify-center mb-5">
                <Icon size={19} strokeWidth={1.7} />
              </div>

              <h3 className="text-base sm:text-lg font-semibold text-[#1F1F1F] mb-2">
                {title}
              </h3>

              <p className="text-sm text-[#706D68] leading-relaxed mb-5">
                {description}
              </p>

              {/*
               * The warm accent is reserved for interactive emphasis.
               * Avoid using it across large surfaces so the page remains
               * minimal and easy on the eyes.
               */}
              <div className="inline-flex items-center gap-2 text-sm font-medium text-[#8A744E]">
                Enter Details

                <ArrowRight
                  size={15}
                  strokeWidth={1.8}
                  className="transition-transform duration-200 group-hover:translate-x-1"
                />
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      <style>{`
        /*
         * These styles only control transitions within the New Entry
         * workflow and do not affect the rest of the dashboard.
         */
        .ne-panel {
          will-change: transform, opacity;

          transition:
            opacity 180ms ease,
            transform 180ms cubic-bezier(.22, .61, .36, 1);
        }

        .ne-idle {
          opacity: 1;
          transform: translate3d(0, 0, 0);
        }

        .ne-exit {
          opacity: 0;
        }

        /*
         * Opening a form moves the current menu slightly to the left.
         */
        .ne-exit.ne-forward {
          transform: translate3d(-12px, 0, 0);
        }

        /*
         * Returning to the menu moves the current form slightly right.
         */
        .ne-exit.ne-back {
          transform: translate3d(12px, 0, 0);
        }

        .ne-pre-enter {
          opacity: 0;
        }

        .ne-pre-enter.ne-forward {
          transform: translate3d(12px, 0, 0);
        }

        .ne-pre-enter.ne-back {
          transform: translate3d(-12px, 0, 0);
        }

        .ne-enter {
          opacity: 1;
          transform: translate3d(0, 0, 0);
        }

        /*
         * Respect the user's operating-system accessibility preference.
         */
        @media (prefers-reduced-motion: reduce) {
          .ne-panel {
            transition: none !important;
          }
        }
      `}</style>

      <div className="min-h-full bg-[#F6F6F6]">
        <div className={panelClass}>
          {renderContent()}
        </div>
      </div>
    </>
  );
}