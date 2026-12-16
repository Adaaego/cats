import { useOrganization } from "../firebase/organizationContext";
import { useLayoutEffect, useRef, useState } from "react";

import {
  Sun,
  Moon,
  ArrowRight,
  ArrowDownLeft,
  Receipt,
  Wallet,
} from "lucide-react";

import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "motion/react";

import SundayForm from "./forms/SundayForm";
import MidweekForm from "./forms/MidweekForm";
import IncomeForm from "./forms/IncomeForm";
import ExpenseForm from "./forms/ExpenseForm";
import BudgetForm from "./forms/BudgetForm";

// Entry options

const entryOptions = [
  {
    id: "sunday",
    title: "Sunday Service",
    category: "Worship",
    description:
      "Record offerings, contributions, tithe, attendance numbers, and additional information for Sunday services.",
    Icon: Sun,
    iconClass: "bg-warning-soft text-warning",
  },
  {
    id: "midweek",
    title: "Midweek & Events",
    category: "Worship",
    description:
      "Record attendance and offerings for midweek services and special events.",
    Icon: Moon,
    iconClass:
      "bg-[#E8E5F2] text-[#6F6295] dark:bg-[#393349] dark:text-[#C2B4E5]",
  },
  {
    id: "income",
    title: "Income Entry",
    category: "Finance",
    description:
      "Record donations, gifts, fundraising proceeds, and other church income.",
    Icon: ArrowDownLeft,
    iconClass: "bg-success-soft text-success",
  },
  {
    id: "expense",
    title: "Expense Entry",
    category: "Finance",
    description:
      "Record utilities, maintenance, supplies, and other approved church expenses.",
    Icon: Receipt,
    iconClass: "bg-destructive-soft text-destructive",
  },
  {
    id: "budget",
    title: "Budget Form",
    category: "Planning",
    description:
      "Create income or expense budget items for a selected month or year.",
    Icon: Wallet,
    iconClass: "bg-secondary text-primary",
  },
];

// Entry form configuration

const entryForms = {
  sunday: SundayForm,
  midweek: MidweekForm,
  income: IncomeForm,
  expense: ExpenseForm,
  budget: BudgetForm,
};

// Shared animation configuration

const easing = [0.22, 1, 0.36, 1];

// Directional page transitions

const panelVariants = {
  enter: ({ direction, reduceMotion }) => ({
    opacity: reduceMotion ? 1 : 0,
    x: reduceMotion ? 0 : direction === "forward" ? 16 : -16,
  }),

  visible: {
    opacity: 1,
    x: 0,
  },

  exit: ({ direction, reduceMotion }) => ({
    opacity: reduceMotion ? 1 : 0,
    x: reduceMotion ? 0 : direction === "forward" ? -16 : 16,
  }),
};

export default function NewEntriesTab() {
  // The dashboard remounts when the authenticated workspace changes.
  const workspace = useOrganization();
  const reduceMotion = useReducedMotion();

  const [view, setView] = useState("menu");
  const [direction, setDirection] = useState("forward");

  // Central navigation handler

  const goToView = (nextView) => {
    if (nextView === view) return;

    setDirection(
      nextView === "menu" ? "back" : "forward"
    );

    setView(nextView);
  };

  // Resolve the selected entry form

  const allowBudget = workspace.can("budget.manage");
  const ActiveForm = view === "budget" && !allowBudget ? null : entryForms[view];

  const animationContext = {
    direction,
    reduceMotion,
  };

  if (!workspace.can("finance.create")) return <p>Read-only workspace.</p>;

  return (
    <div className="w-full min-w-0">

      {/* Menu and form transitions */}

      <AnimatePresence
        mode="wait"
        initial={false}
        custom={animationContext}
      >
        <motion.div
          key={view}
          custom={animationContext}
          variants={panelVariants}
          initial="enter"
          animate="visible"
          exit="exit"
          transition={{
            duration: reduceMotion ? 0 : 0.28,
            ease: easing,
          }}
          className="w-full min-w-0"
        >
          {ActiveForm ? (
            <EntryFormPanel Form={ActiveForm} onBack={() => goToView("menu")} />
          ) : (
            <EntryMenu onSelect={goToView} allowBudget={allowBudget} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// Reset the scroll position when the incoming form actually mounts.
// AnimatePresence waits for the outgoing menu, so resetting on click alone
// can leave the browser at the old card position after the transition.
function EntryFormPanel({ Form, onBack }) {
  const panelRef = useRef(null);

  useLayoutEffect(() => {
    // The admin dashboard has its own scrollable main element, while the
    // officer workspace scrolls the document. Handle both layouts.
    let parent = panelRef.current?.parentElement;
    while (parent && parent !== document.body) {
      if (/auto|scroll|overlay/.test(getComputedStyle(parent).overflowY)) {
        parent.scrollTo({ top: 0, behavior: "instant" });
      }
      parent = parent.parentElement;
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  return <div ref={panelRef} className="min-w-0"><Form onBack={onBack} /></div>;
}

// Entry selection menu

function EntryMenu({ onSelect, allowBudget }) {
  const reduceMotion = useReducedMotion();

  // Staggered card entrance animations

  const containerVariants = {
    hidden: {},

    visible: {
      transition: {
        staggerChildren: reduceMotion ? 0 : 0.075,
        delayChildren: reduceMotion ? 0 : 0.05,
      },
    },
  };

  const cardVariants = {
    hidden: {
      opacity: reduceMotion ? 1 : 0,
      y: reduceMotion ? 0 : 14,
      scale: reduceMotion ? 1 : 0.985,
    },

    visible: {
      opacity: 1,
      y: 0,
      scale: 1,

      transition: {
        duration: reduceMotion ? 0 : 0.4,
        ease: easing,
      },
    },
  };

  return (
    <section
      aria-labelledby="new-entry-heading"
      className="w-full"
    >

      {/* Page heading */}

      <div className="mb-7 border-b border-border pb-6 sm:mb-8">

        <p className="eyebrow mb-2 text-primary">
          {allowBudget ? "Parish administration" : "Record keeping"}
        </p>

        <h2
          id="new-entry-heading"
          className="page-heading text-foreground"
        >
          New Entry
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
          Choose the type of entry you want to record.
        </p>
      </div>

      {/* Entry selection cards */}

      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5"
      >
        {entryOptions.filter(option => allowBudget || option.id !== "budget").map((option) => (
          <motion.div
            key={option.id}
            variants={cardVariants}
            className="h-full min-w-0"
          >
            <EntryCard
              option={option}
              onSelect={onSelect}
            />
          </motion.div>
        ))}
      </motion.div>
    </section>
  );
}

// Reusable entry card

function EntryCard({ option, onSelect }) {
  const {
    id,
    title,
    category,
    description,
    Icon,
    iconClass,
  } = option;

  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className="
        surface-card
        interactive-card
        group
        relative
        flex
        h-full
        min-h-[220px]
        w-full
        flex-col
        items-start
        overflow-hidden
        p-5
        text-left
        focus-visible:outline-2
        focus-visible:outline-offset-4
        focus-visible:outline-ring
        sm:p-6
      "
    >

      {/* Entry icon and category */}

      <div className="mb-5 flex w-full items-center justify-between gap-3">

        <div
          className={`
            flex
            size-12
            shrink-0
            items-center
            justify-center
            rounded-xl
            transition-transform
            duration-300
            group-hover:scale-105
            motion-reduce:transform-none
            ${iconClass}
          `}
        >
          <Icon
            size={22}
            strokeWidth={1.8}
            aria-hidden="true"
          />
        </div>

        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          {category}
        </span>
      </div>

      {/* Entry title and description */}

      <div className="mb-5 flex-1">

        <h3 className="text-[17px] font-bold tracking-tight text-card-foreground sm:text-lg">
          {title}
        </h3>

        <p className="mt-2 max-w-[520px] text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>

      {/* Entry action */}

      <div className="mt-auto flex w-full items-center justify-between border-t border-border pt-4">

        <span className="text-sm font-semibold text-primary">
          Enter details
        </span>

        <span
          className="
            flex
            size-8
            items-center
            justify-center
            rounded-lg
            bg-secondary
            text-primary
            transition-colors
            duration-200
            group-hover:bg-primary
            group-hover:text-primary-foreground
          "
        >
          <ArrowRight
            size={16}
            strokeWidth={1.8}
            aria-hidden="true"
            className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none"
          />
        </span>
      </div>
    </button>
  );
}