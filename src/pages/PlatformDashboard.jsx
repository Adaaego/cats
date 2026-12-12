import { useEffect, useState } from "react";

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
  Loader2,
  AlertCircle,
} from "lucide-react";

import PlatformSidebar from "../components/platform/PlatformSidebar";
import PlatformOverview from "../components/platform/PlatformOverview";
import OrganizationsTab from "../components/platform/OrganizationsTab";
import OrganizationDetails from "../components/platform/OrganizationDetails";
import OrganizationTree from "../components/platform/OrganizationTree";
import UsersTab from "../components/platform/UsersTab";
import InvitationsTab from "../components/platform/InvitationsTab";

import {
  subscribeToOrganizations,
} from "../Lib/organizationService";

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

// Supported organisation views

const ORGANIZATION_VIEWS = Object.freeze({
  DIRECTORY: "directory",
  DETAILS: "details",
  TREE: "tree",
});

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

// Platform-wide users workspace

function PlatformUsersWorkspace({ invitations = false }) {
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [subscriptionVersion, setSubscriptionVersion] =
    useState(0);

  // Load organisation records for user assignments.
  // The subscription is active only while this workspace is mounted.

  useEffect(() => {
    const unsubscribe = subscribeToOrganizations(
      (records) => {
        setOrganizations(records);
        setError("");
        setLoading(false);
      },
      (err) => {
        console.error(
          "Unable to load organisations for user management:",
          err
        );

        setError(
          "Unable to load organisations. Please try again."
        );

        setLoading(false);
      }
    );

    return unsubscribe;
  }, [subscriptionVersion]);

  // Retry a failed organisation subscription

  const handleRetry = () => {
    setLoading(true);
    setError("");

    setSubscriptionVersion(
      (previous) => previous + 1
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2
          size={26}
          className="animate-spin text-primary"
        />

        <p className="text-sm text-muted-foreground">
          {invitations ? "Loading invitation workspace..." : "Loading user workspace..."}
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="surface-card flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <div className="flex size-14 items-center justify-center rounded-xl bg-destructive-soft text-destructive">
          <AlertCircle size={26} />
        </div>

        <h2 className="section-heading">
          {invitations ? "Unable to load invitation workspace" : "Unable to load user workspace"}
        </h2>

        <p
          role="alert"
          className="text-sm text-muted-foreground"
        >
          {error}
        </p>

        <button
          type="button"
          onClick={handleRetry}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
        >
          Try again
        </button>
      </div>
    );
  }

  // User records and creation handlers will be connected
  // once the user management workflow is implemented.

  return (
    invitations ? <InvitationsTab organizations={organizations} /> :
      <UsersTab organizations={organizations} />
  );
}

export default function PlatformDashboard() {
  const [activeTab, setActiveTab] = useState("overview");

  const [organizationView, setOrganizationView] =
    useState(ORGANIZATION_VIEWS.DIRECTORY);

  const [selectedOrganizationId, setSelectedOrganizationId] =
    useState(null);

  const [treeOrganizations, setTreeOrganizations] =
    useState([]);

  const reduceMotion = useReducedMotion();

  // Reset organisation navigation

  const resetOrganizationView = () => {
    setOrganizationView(ORGANIZATION_VIEWS.DIRECTORY);
    setSelectedOrganizationId(null);
    setTreeOrganizations([]);
  };

  // Handle navigation between supported sections

  const handleTabChange = (tab) => {
    if (!Object.hasOwn(sections, tab)) return;

    resetOrganizationView();
    setActiveTab(tab);
  };

  // Open an individual organisation profile

  const handleViewOrganization = (organizationId) => {
    if (!organizationId) return;

    setSelectedOrganizationId(organizationId);
    setOrganizationView(ORGANIZATION_VIEWS.DETAILS);
  };

  // Open the organisation hierarchy

  const handleViewTree = (organizations) => {
    setTreeOrganizations(organizations);
    setSelectedOrganizationId(null);
    setOrganizationView(ORGANIZATION_VIEWS.TREE);
  };

  // Return to the organisation directory

  const handleBackToOrganizations = () => {
    resetOrganizationView();
  };

  // Render the selected organisation view

  const renderOrganizationContent = () => {
    switch (organizationView) {
      case ORGANIZATION_VIEWS.DETAILS:
        return (
          <OrganizationDetails
            key={selectedOrganizationId}
            organizationId={selectedOrganizationId}
            onBack={handleBackToOrganizations}
            onViewOrganization={handleViewOrganization}
          />
        );

      case ORGANIZATION_VIEWS.TREE:
        return (
          <OrganizationTree
            organizations={treeOrganizations}
            onBack={handleBackToOrganizations}
            onViewOrganization={handleViewOrganization}
          />
        );

      case ORGANIZATION_VIEWS.DIRECTORY:
      default:
        return (
          <OrganizationsTab
            onViewOrganization={handleViewOrganization}
            onViewTree={handleViewTree}
          />
        );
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

      case "organizations":
        return renderOrganizationContent();

      case "users":
        return <PlatformUsersWorkspace />;

      case "invitations":
        return <PlatformUsersWorkspace invitations />;

      default:
        return (
          <SectionPlaceholder
            section={sections[activeTab] ?? sections.overview}
          />
        );
    }
  };

  // Resolve the transition key for nested organisation views

  const panelKey =
    activeTab === "organizations"
      ? [
          activeTab,
          organizationView,
          selectedOrganizationId,
        ]
          .filter(Boolean)
          .join("-")
      : activeTab;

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
              key={panelKey}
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