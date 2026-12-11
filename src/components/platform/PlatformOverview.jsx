import {
    Building2,
    Users,
    Wallet,
    Clock,
    Plus,
    Mail,
    Layers,
    CreditCard,
    ArrowUpRight,
    BarChart3,
    History,
    Church,
    PieChart,
  } from "lucide-react";
  
  // Platform performance indicators
  
  const metrics = [
    {
      label: "Total Organisations",
      value: "—",
      description: "Across all church networks",
      Icon: Building2,
    },
    {
      label: "Active Users",
      value: "—",
      description: "Registered platform users",
      Icon: Users,
    },
    {
      label: "Monthly Revenue",
      value: "—",
      description: "Payments received this month",
      Icon: Wallet,
    },
    {
      label: "Outstanding Payments",
      value: "—",
      description: "Unsettled subscription invoices",
      Icon: Clock,
    },
  ];
  
  // Quick navigation actions
  
  const quickActions = [
    {
      label: "Create Organisation",
      description: "Onboard a church or network",
      Icon: Plus,
      tab: "organizations",
    },
    {
      label: "Invite User",
      description: "Manage account invitations",
      Icon: Mail,
      tab: "invitations",
    },
    {
      label: "Manage Plans",
      description: "Configure plans and pricing",
      Icon: Layers,
      tab: "plans",
    },
    {
      label: "Record Payment",
      description: "Manage platform revenue",
      Icon: Wallet,
      tab: "revenue",
    },
  ];
  
  const organizationSizes = [
    { label: "Small", color: "bg-primary/40" },
    { label: "Medium", color: "bg-primary/70" },
    { label: "Large", color: "bg-primary" },
    { label: "Unclassified", color: "bg-muted-foreground/30" },
  ];
  
  const subscriptionStatuses = [
    { label: "Active", color: "bg-emerald-500" },
    { label: "Trial", color: "bg-blue-500" },
    { label: "Grace Period", color: "bg-amber-500" },
    { label: "Suspended", color: "bg-red-500" },
  ];
  
  // Reusable metric card
  
  function MetricCard({ label, value, description, Icon }) {
    return (
      <div className="surface-card min-w-0 p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">
            {label}
          </p>
  
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon size={19} strokeWidth={1.8} />
          </div>
        </div>
  
        <p className="mt-3 text-3xl font-bold tracking-tight text-foreground tabular-nums">
          {value}
        </p>
  
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
    );
  }
  
  // Reusable dashboard section
  
  function OverviewCard({
    title,
    description,
    actionLabel,
    onAction,
    children,
  }) {
    return (
      <section className="surface-card min-w-0 p-5 sm:p-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              {title}
            </h2>
  
            {description && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {description}
              </p>
            )}
          </div>
  
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/70"
            >
              {actionLabel}
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>
  
        {children}
      </section>
    );
  }
  
  // Empty state for sections awaiting data
  
  function OverviewEmptyState({
    Icon,
    title,
    description,
  }) {
    return (
      <div className="flex min-h-[180px] flex-col items-center justify-center px-4 py-8 text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon size={23} strokeWidth={1.6} />
        </div>
  
        <p className="text-sm font-semibold text-foreground">
          {title}
        </p>
  
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
    );
  }
  
  // Reusable breakdown row
  
  function BreakdownRow({ label, color, value = "—" }) {
    return (
      <div className="flex items-center justify-between gap-3 py-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={`size-2.5 shrink-0 rounded-full ${color}`}
          />
  
          <span className="text-sm text-muted-foreground">
            {label}
          </span>
        </div>
  
        <span className="text-sm font-semibold text-foreground tabular-nums">
          {value}
        </span>
      </div>
    );
  }
  
  export default function PlatformOverview({ onTabChange }) {
    const currentMonth = new Intl.DateTimeFormat("en-GH", {
      month: "long",
      year: "numeric",
    }).format(new Date());
  
    return (
      <div className="space-y-7">
        {/* Page heading */}
  
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">
              Platform Administration
            </p>
  
            <h1 className="page-heading">
              Overview
            </h1>
  
            <p className="page-description">
              Monitor your organisations, subscriptions and
              business performance.
            </p>
          </div>
  
          <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-xs font-medium text-muted-foreground">
            {currentMonth}
          </div>
        </div>
  
        {/* Key performance indicators */}
  
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <MetricCard
              key={metric.label}
              {...metric}
            />
          ))}
        </div>
  
        {/* Quick actions */}
  
        <section>
          <h2 className="mb-4 text-base font-semibold text-foreground">
            Quick Actions
          </h2>
  
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {quickActions.map(
              ({ label, description, Icon, tab }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onTabChange(tab)}
                  className="surface-card group flex items-start gap-3 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm"
                >
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon size={19} strokeWidth={1.8} />
                  </div>
  
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">
                      {label}
                    </p>
  
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {description}
                    </p>
                  </div>
  
                  <ArrowUpRight
                    size={15}
                    className="shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                  />
                </button>
              )
            )}
          </div>
        </section>
  
        {/* Revenue and subscription performance */}
  
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <OverviewCard
              title="Revenue Overview"
              description="Monthly platform income and payment performance"
              actionLabel="View revenue"
              onAction={() => onTabChange("revenue")}
            >
              <OverviewEmptyState
                Icon={BarChart3}
                title="Revenue data unavailable"
                description="Your monthly revenue trends will appear here once payment recording is connected."
              />
            </OverviewCard>
          </div>
  
          <OverviewCard
            title="Subscriptions"
            description="Current subscription status"
            actionLabel="View all"
            onAction={() => onTabChange("subscriptions")}
          >
            <div className="divide-y divide-border">
              {subscriptionStatuses.map((status) => (
                <BreakdownRow
                  key={status.label}
                  {...status}
                />
              ))}
            </div>
          </OverviewCard>
        </div>
  
        {/* Organisation insights */}
  
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <OverviewCard
            title="Organisations by Type"
            description="Distribution across church networks and organisational levels"
            actionLabel="View organisations"
            onAction={() => onTabChange("organizations")}
          >
            <OverviewEmptyState
              Icon={Church}
              title="Organisation data unavailable"
              description="Churches, parishes, dioceses and other organisational types will appear here once organisation management is connected."
            />
          </OverviewCard>
  
          <OverviewCard
            title="Organisations by Size"
            description="Organisation classification and distribution"
          >
            <div className="divide-y divide-border">
              {organizationSizes.map((size) => (
                <BreakdownRow
                  key={size.label}
                  {...size}
                />
              ))}
            </div>
  
            <div className="mt-5 flex items-start gap-2 rounded-lg bg-muted/50 p-3">
              <PieChart
                size={15}
                className="mt-0.5 shrink-0 text-muted-foreground"
              />
  
              <p className="text-xs leading-relaxed text-muted-foreground">
                Organisation size helps inform subscription
                pricing and service requirements.
              </p>
            </div>
          </OverviewCard>
        </div>
  
        {/* Recent administrative activity */}
  
        <OverviewCard
          title="Recent Activity"
          description="Latest administrative actions across the platform"
          actionLabel="View activity log"
          onAction={() => onTabChange("activity")}
        >
          <OverviewEmptyState
            Icon={History}
            title="Activity data unavailable"
            description="Organisation creation, account invitations, subscription changes and other administrative actions will appear here once activity logging is connected."
          />
        </OverviewCard>
      </div>
    );
  }