import { useState } from "react";

import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "motion/react";

import {
  LayoutDashboard,
  Building2,
  Users,
  Mail,
  Layers,
  CreditCard,
  Wallet,
  History,
  Settings,
} from "lucide-react";

import PlatformSidebar from "../components/platform/PlatformSidebar";
import PlatformOverview from "../components/platform/PlatformOverview";

// Platform dashboard sections

const sections = {
  overview: {
    title: "Overview",
    description:
      "Monitor platform performance, growth and business operations.",
    Icon: LayoutDashboard,
  },
  organizations: {
    title: "Organisations",
    description:
      "Manage church networks, dioceses, parishes and organisational hierarchies.",
    Icon: Building2,
  },
  users: {
    title: "Users",
    description:
      "Manage platform users, account permissions and organisational access.",
    Icon: Users,
  },
  invitations: {
    title: "Invitations",
    description:
      "Create and manage invitations for new organisation users.",
    Icon: Mail,
  },
  plans: {
    title: "Plans & Pricing",
    description:
      "Configure subscription plans, pricing, features and usage limits.",
    Icon: Layers,
  },
  subscriptions: {
    title: "Subscriptions",
    description:
      "Manage organisation subscriptions, renewals and service access.",
    Icon: CreditCard,
  },
  revenue: {
    title: "Revenue",
    description:
      "Track platform income, payments and outstanding invoices.",
    Icon: Wallet,
  },
  activity: {
    title: "Activity Log",
    description:
      "Monitor important administrative actions across the platform.",
    Icon: History,
  },
  settings: {
    title: "Settings",
    description:
      "Manage platform-wide preferences and configurations.",
    Icon: Settings,
  },
};

// Temporary placeholder for sections under development

function SectionPlaceholder({ section }) {
  const { title, description, Icon } = section;

  return (
    <div className="space-y-6">
      {/* Page heading */}

      <div>
        <h1 className="page-heading">
          {title}
        </h1>

        <p className="page-description">
          {description}
        </p>
      </div>

      {/* Section placeholder */}

      <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
        <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Icon
            size={26}
            strokeWidth={1.7}
            aria-hidden="true"
          />
        </div>

        <h2 className="text-base font-semibold text-foreground">
          {title}
        </h2>

        <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
          This section is currently under development.
          Its functionality will be available in a future update.
        </p>
      </div>
    </div>
  );
}

export default function PlatformDashboard() {
  const [activeTab, setActiveTab] = useState("overview");

  const reduceMotion = useReducedMotion();

  // Handle navigation between supported sections

  const handleTabChange = (tab) => {
    if (Object.hasOwn(sections, tab)) {
      setActiveTab(tab);
    }
  };

  // Render the selected platform section

  const renderContent = () => {
    switch (activeTab) {
      case "overview":
        return (
          <PlatformOverview
            onTabChange={handleTabChange}
          />
        );
  
      default:
        return (
          <SectionPlaceholder
            section={sections[activeTab] ?? sections.overview}
          />
        );
    }
  };

  // Dashboard transition configuration

  const panelVariants = {
    initial: {
      opacity: 0,
      y: reduceMotion ? 0 : 8,
    },
    animate: {
      opacity: 1,
      y: 0,
    },
    exit: {
      opacity: 0,
      y: reduceMotion ? 0 : -8,
    },
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#F6F6F6]">
      {/* Platform navigation */}

      <PlatformSidebar
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />

      {/* Main dashboard content */}

      <main
        id="platform-main-content"
        className="min-w-0 flex-1 overflow-auto bg-[#F6F6F6]"
      >
        <div className="px-4 pb-6 pt-[76px] sm:px-5 lg:p-8">
          <AnimatePresence
            mode="wait"
            initial={false}
          >
            <motion.div
              key={activeTab}
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{
                duration: reduceMotion ? 0 : 0.18,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}