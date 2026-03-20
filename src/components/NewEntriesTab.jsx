import { useEffect, useRef, useState } from "react";
import { Sun, Moon, ArrowRight } from "lucide-react";
import SundayForm from "./forms/SundayForm";
import MidweekForm from "./forms/MidweekForm";

export default function NewEntriesTab() {
  const [view, setView] = useState("menu");
  const [displayView, setDisplayView] = useState("menu");
  const [transitionState, setTransitionState] = useState("idle");
  const [direction, setDirection] = useState("forward");
  const timers = useRef([]);

  useEffect(() => {
    return () => {
      timers.current.forEach((timer) => clearTimeout(timer));
      timers.current = [];
    };
  }, []);

  useEffect(() => {
    if (view === displayView) return;

    setTransitionState("exiting");

    const exitTimer = setTimeout(() => {
      setDisplayView(view);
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
  }, [view, displayView]);

  const goToView = (nextView) => {
    if (nextView === view) return;
    setDirection(nextView === "menu" ? "back" : "forward");
    setView(nextView);
  };

  const panelClass = [
    "ne-panel",
    transitionState === "idle" ? "ne-idle" : "",
    transitionState === "exiting" ? `ne-exit ne-${direction}` : "",
    transitionState === "pre-enter" ? `ne-pre-enter ne-${direction}` : "",
    transitionState === "entering" ? "ne-enter" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const renderContent = () => {
    if (displayView === "sunday") {
      return <SundayForm onBack={() => goToView("menu")} />;
    }

    if (displayView === "midweek") {
      return <MidweekForm onBack={() => goToView("menu")} />;
    }

    return (
      <div className="space-y-6 p-1">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">New Entry</h2>
          <p className="text-muted-foreground mt-1 text-sm sm:text-base">
            Choose the type of service to record information for
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <button
            onClick={() => goToView("sunday")}
            className="group text-left rounded-xl p-5 sm:p-7 border-2 border-border bg-card hover:border-secondary hover:shadow-md transition-all duration-200"
          >
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center mb-4 sm:mb-5">
              <Sun size={22} strokeWidth={1.8} />
            </div>

            <h3 className="text-lg sm:text-xl font-bold text-foreground mb-1.5 sm:mb-2">
              Sunday Service
            </h3>
            <p className="text-sm text-muted-foreground mb-4 sm:mb-6 leading-relaxed">
              Record offerings, contributions, tithe, attendance numbers, and
              additional custom information for Sunday services.
            </p>

            <div className="inline-flex items-center gap-2 text-sm font-semibold text-secondary">
              Enter Details
              <ArrowRight
                size={15}
                className="transition-transform duration-200 group-hover:translate-x-1"
              />
            </div>
          </button>

          <button
            onClick={() => goToView("midweek")}
            className="group text-left rounded-xl p-5 sm:p-7 border-2 border-border bg-card hover:border-accent hover:shadow-md transition-all duration-200"
          >
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-accent/10 text-accent flex items-center justify-center mb-4 sm:mb-5">
              <Moon size={22} strokeWidth={1.8} />
            </div>

            <h3 className="text-lg sm:text-xl font-bold text-foreground mb-1.5 sm:mb-2">
              Mid-Week Service
            </h3>
            <p className="text-sm text-muted-foreground mb-4 sm:mb-6 leading-relaxed">
              Record attendance numbers and offerings for mid-week services.
              Streamlined entry for your weekly gatherings.
            </p>

            <div className="inline-flex items-center gap-2 text-sm font-semibold text-accent">
              Enter Details
              <ArrowRight
                size={15}
                className="transition-transform duration-200 group-hover:translate-x-1"
              />
            </div>
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <style>{`
        .ne-panel {
          will-change: transform, opacity;
          transition:
            opacity 180ms ease,
            transform 180ms cubic-bezier(.22,.61,.36,1);
        }

        .ne-idle {
          opacity: 1;
          transform: translate3d(0, 0, 0);
        }

        .ne-exit {
          opacity: 0;
        }

        .ne-exit.ne-forward {
          transform: translate3d(-12px, 0, 0);
        }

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

        @media (prefers-reduced-motion: reduce) {
          .ne-panel {
            transition: none !important;
          }
        }
      `}</style>

      <div className={panelClass}>{renderContent()}</div>
    </>
  );
}