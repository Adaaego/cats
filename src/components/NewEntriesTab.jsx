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
   * `view` is the destination selected by the user.
   * `displayView` is the view currently rendered on screen.
   *
   * They remain separate so the existing screen can animate out
   * before the next screen is displayed.
   */
  const [view, setView] = useState("menu");
  const [displayView, setDisplayView] = useState("menu");

  /*
   * Controls the transition stage when navigating between
   * the New Entry menu and an individual entry form.
   */
  const [transitionState, setTransitionState] = useState("idle");

  /*
   * "forward" is used when opening a form.
   * "back" is used when returning to the New Entry menu.
   */
  const [direction, setDirection] = useState("forward");

  /*
   * Stores active timers so they can be cleared if the component
   * unmounts before a transition completes.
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
   * The current screen first fades/slides out, then the new
   * view is rendered and animated into place.
   */
  useEffect(() => {
    if (view === displayView) return;

    setTransitionState("exiting");

    const exitTimer = setTimeout(() => {
      setDisplayView(view);
      setTransitionState("pre-enter");

      /*
       * Allows the browser to render the starting position
       * before beginning the enter animation.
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
   * Central navigation handler for this section.
   *
   * Keeping this logic in one place ensures every form uses
   * the same transition behaviour.
   */
  const goToView = (nextView) => {
    if (nextView === view) return;

    setDirection(nextView === "menu" ? "back" : "forward");
    setView(nextView);
  };

  /*
   * Builds the appropriate animation classes based on the
   * current transition stage.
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
   * Entry options are defined as configuration data rather than
   * repeating the card layout for each type.
   *
   * This makes adding or changing an entry type much easier later.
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
        {/*
         * Slightly larger heading and supporting text improve readability,
         * especially for older users, without making the page feel heavy.
         */}
        <div className="mb-8">
          <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.02em] text-[#1F1F1F]">
            New Entry
          </h2>

          <p className="mt-2 text-[15px] sm:text-base text-[#6F6F6F] leading-relaxed">
            Choose the type of entry you want to record
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {entryOptions.map(({ id, title, description, Icon }) => (
            <button
              key={id}
              onClick={() => goToView(id)}
              className="
                group
                w-full
                min-h-[215px]
                text-left
                rounded-2xl
                bg-white
                border
                border-[#E5E5E5]
                p-6
                sm:p-7
                transition-all
                duration-200
                hover:border-[#D2D2D2]
                hover:shadow-[0_5px_20px_rgba(0,0,0,0.045)]
                hover:-translate-y-[1px]
                focus:outline-none
                focus:ring-2
                focus:ring-black/10
              "
            >
              {/*
               * Icons intentionally use a single neutral treatment:
               *
               * background: #F6F6F6
               * icon: black
               *
               * This keeps the interface consistent and avoids unnecessary
               * colour coding between entry types.
               */}
              <div
                className="
                  w-11
                  h-11
                  rounded-xl
                  bg-[#F6F6F6]
                  text-black
                  flex
                  items-center
                  justify-center
                  mb-5
                "
              >
                <Icon size={21} strokeWidth={1.8} />
              </div>

              {/*
               * Card headings use strong contrast and a comfortable size
               * so each option is easy to identify at a glance.
               */}
              <h3 className="text-[17px] sm:text-lg font-semibold text-[#1F1F1F] mb-2">
                {title}
              </h3>

              <p className="text-[14px] sm:text-[15px] text-[#707070] leading-[1.65] mb-6 max-w-[520px]">
                {description}
              </p>

              {/*
               * The primary card action is black rather than a decorative
               * accent colour. The arrow movement provides enough visual
               * feedback on hover without adding unnecessary styling.
               */}
              <div className="inline-flex items-center gap-2 text-[14px] font-semibold text-black">
                Enter Details

                <ArrowRight
                  size={16}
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
         * Transition styles are scoped to the New Entry workflow.
         * They do not affect other dashboard pages.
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
         * Opening a form moves the menu slightly left.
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
         * Respect accessibility preferences for users who have
         * reduced motion enabled on their device.
         */
        @media (prefers-reduced-motion: reduce) {
          .ne-panel {
            transition: none !important;
          }
        }
      `}</style>

      <div className={panelClass}>
        {renderContent()}
      </div>
    </>
  );
}