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
    Church,
    LogOut,
    Menu,
    X,
    ChevronLeft,
  } from "lucide-react";
  
  import { useEffect, useState } from "react";
  import { useNavigate } from "react-router-dom";
  
  import {
    AnimatePresence,
    motion,
    useReducedMotion,
  } from "motion/react";
  
  import { doSignOut } from "../../firebase/authMethods";
  
  // Platform navigation groups
  
  const navigationGroups = [
    {
      label: "Workspace",
      items: [
        {
          id: "overview",
          label: "Overview",
          Icon: LayoutDashboard,
        },
        {
          id: "organizations",
          label: "Organisations",
          Icon: Building2,
        },
        {
          id: "users",
          label: "Users",
          Icon: Users,
        },
        {
          id: "invitations",
          label: "Invitations",
          Icon: Mail,
        },
      ],
    },
    {
      label: "Business",
      items: [
        {
          id: "plans",
          label: "Plans & Pricing",
          Icon: Layers,
        },
        {
          id: "subscriptions",
          label: "Subscriptions",
          Icon: CreditCard,
        },
        {
          id: "revenue",
          label: "Revenue",
          Icon: Wallet,
        },
      ],
    },
    {
      label: "System",
      items: [
        {
          id: "activity",
          label: "Activity Log",
          Icon: History,
        },
        {
          id: "settings",
          label: "Settings",
          Icon: Settings,
        },
      ],
    },
  ];
  
  const easing = [0.22, 1, 0.36, 1];
  
  export default function PlatformSidebar({
    activeTab,
    onTabChange,
  }) {
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
  
    const [mobileOpen, setMobileOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] =
      useState(false);
  
    const [signingOut, setSigningOut] = useState(false);
    const [signOutError, setSignOutError] = useState("");
  
    const transition = {
      duration: reduceMotion ? 0 : 0.35,
      ease: easing,
    };
  
    // Sign out of the platform
  
    const handleSignOut = async () => {
      if (signingOut) return;
  
      setSigningOut(true);
      setSignOutError("");
  
      try {
        await doSignOut();
        navigate("/", { replace: true });
      } catch (error) {
        console.error("Sign out failed:", error);
        setSignOutError("Unable to sign out. Please try again.");
      } finally {
        setSigningOut(false);
      }
    };
  
    // Navigate between platform sections
  
    const handleTabChange = (id) => {
      if (activeTab !== id) {
        onTabChange(id);
      }
  
      setMobileOpen(false);
    };
  
    // Close mobile navigation using Escape
  
    useEffect(() => {
      if (!mobileOpen) return;
  
      const handleKeyDown = (event) => {
        if (event.key === "Escape") {
          setMobileOpen(false);
        }
      };
  
      window.addEventListener("keydown", handleKeyDown);
  
      return () => {
        window.removeEventListener(
          "keydown",
          handleKeyDown
        );
      };
    }, [mobileOpen]);
  
    // Close mobile navigation when switching to desktop
  
    useEffect(() => {
      const mediaQuery = window.matchMedia(
        "(min-width: 1024px)"
      );
  
      const handleResize = (event) => {
        if (event.matches) {
          setMobileOpen(false);
        }
      };
  
      mediaQuery.addEventListener("change", handleResize);
  
      return () => {
        mediaQuery.removeEventListener(
          "change",
          handleResize
        );
      };
    }, []);
  
    // Shared desktop and mobile sidebar content
  
    const renderSidebarContent = (isMobile = false) => {
      const collapsed = !isMobile && sidebarCollapsed;
  
      return (
        <>
          {/* Platform branding */}
  
          <div className="relative flex h-20 shrink-0 items-center gap-3 border-b border-sidebar-border px-4">
            <PlatformLogo />
  
            <motion.div
              initial={false}
              animate={{
                opacity: collapsed ? 0 : 1,
                width: collapsed ? 0 : "auto",
                x: collapsed && !reduceMotion ? -8 : 0,
              }}
              transition={{
                duration: reduceMotion ? 0 : 0.2,
                ease: easing,
              }}
              className="min-w-0 overflow-hidden whitespace-nowrap"
              aria-hidden={collapsed}
            >
              <h1 className="text-sm font-bold tracking-tight text-sidebar-foreground">
                Church Management
              </h1>
  
              <p className="mt-1 text-[11px] text-sidebar-muted">
                Platform Administration
              </p>
            </motion.div>
  
            {isMobile && (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <X size={18} strokeWidth={1.8} />
              </button>
            )}
          </div>
  
          {/* Platform navigation */}
  
          <nav
            aria-label={
              isMobile
                ? "Mobile platform navigation"
                : "Platform navigation"
            }
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-3 py-4"
          >
            {navigationGroups.map((group, index) => (
              <section
                key={group.label}
                aria-label={group.label}
                className="space-y-1"
              >
                {/* Navigation group heading */}
  
                <motion.div
                  initial={false}
                  animate={{
                    height: collapsed ? 8 : 26,
                  }}
                  transition={transition}
                  className="relative flex items-center overflow-hidden px-2"
                >
                  <motion.span
                    initial={false}
                    animate={{
                      opacity: collapsed ? 0 : 1,
                    }}
                    transition={transition}
                    aria-hidden={collapsed}
                    className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-muted"
                  >
                    {group.label}
                  </motion.span>
  
                  {collapsed && index > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-2 top-1/2 border-t border-sidebar-border"
                    />
                  )}
                </motion.div>
  
                {/* Navigation items */}
  
                {group.items.map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
  
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleTabChange(id)}
                      title={collapsed ? label : undefined}
                      aria-label={label}
                      aria-current={
                        isActive ? "page" : undefined
                      }
                      className={`relative isolate flex h-11 w-full items-center rounded-lg text-left transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-ring ${
                        collapsed
                          ? "justify-center gap-0 px-0"
                          : "gap-3 px-3"
                      } ${
                        isActive
                          ? "text-sidebar-primary-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      }`}
                    >
                      {/* Animated active navigation background */}
  
                      {isActive && (
                        <motion.span
                          layoutId={
                            isMobile
                              ? "platform-mobile-active-tab"
                              : "platform-desktop-active-tab"
                          }
                          className="absolute inset-0 -z-10 rounded-lg bg-sidebar-primary"
                          transition={
                            reduceMotion
                              ? { duration: 0 }
                              : {
                                  type: "spring",
                                  stiffness: 380,
                                  damping: 32,
                                }
                          }
                        />
                      )}
  
                      <Icon
                        size={18}
                        strokeWidth={1.8}
                        aria-hidden="true"
                        className={`shrink-0 transition-colors duration-200 ${
                          isActive
                            ? "text-sidebar-primary-foreground"
                            : "text-sidebar-muted"
                        }`}
                      />
  
                      <motion.div
                        initial={false}
                        animate={{
                          opacity: collapsed ? 0 : 1,
                          width: collapsed ? 0 : "auto",
                        }}
                        transition={{
                          duration: reduceMotion ? 0 : 0.2,
                          ease: easing,
                        }}
                        className={`flex min-w-0 items-center overflow-hidden ${
                          collapsed
                            ? "flex-none"
                            : "flex-1"
                        }`}
                        aria-hidden={collapsed}
                      >
                        <span
                          className={`whitespace-nowrap text-[12px] ${
                            isActive
                              ? "font-semibold"
                              : "font-medium"
                          }`}
                        >
                          {label}
                        </span>
                      </motion.div>
                    </button>
                  );
                })}
              </section>
            ))}
          </nav>
  
          {/* Sidebar footer */}
  
          <div className="shrink-0 border-t border-sidebar-border px-3 py-4">
            {!collapsed && (
              <div className="mb-3 px-3">
                <p className="text-[12px] font-semibold text-sidebar-foreground">
                  Platform Owner
                </p>
  
                <p className="mt-1 text-[11px] text-sidebar-muted">
                  Super Admin
                </p>
              </div>
            )}
  
            {signOutError && (
              <p
                role="alert"
                className="mb-2 px-2 text-xs text-red-300"
              >
                {collapsed
                  ? "Sign out failed"
                  : signOutError}
              </p>
            )}
  
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              title={collapsed ? "Sign Out" : undefined}
              aria-label="Sign Out"
              className={`flex h-11 w-full items-center rounded-lg text-sidebar-muted transition-colors duration-200 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground disabled:cursor-not-allowed disabled:opacity-50 ${
                collapsed
                  ? "justify-center gap-0 px-0"
                  : "gap-3 px-3"
              }`}
            >
              <LogOut
                size={18}
                strokeWidth={1.8}
                className="shrink-0"
                aria-hidden="true"
              />
  
              <motion.span
                initial={false}
                animate={{
                  opacity: collapsed ? 0 : 1,
                  width: collapsed ? 0 : "auto",
                }}
                transition={{
                  duration: reduceMotion ? 0 : 0.2,
                  ease: easing,
                }}
                className="overflow-hidden whitespace-nowrap text-[13px] font-medium"
                aria-hidden={collapsed}
              >
                {signingOut ? "Signing out..." : "Sign Out"}
              </motion.span>
            </button>
          </div>
        </>
      );
    };
  
    return (
      <>
        {/* Desktop sidebar */}
  
        <motion.aside
          initial={false}
          animate={{
            width: sidebarCollapsed ? 72 : 256,
          }}
          transition={transition}
          className="relative hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex"
        >
          {/* Sidebar collapse toggle */}
  
          <button
            type="button"
            onClick={() =>
              setSidebarCollapsed((current) => !current)
            }
            aria-expanded={!sidebarCollapsed}
            aria-label={
              sidebarCollapsed
                ? "Expand sidebar"
                : "Collapse sidebar"
            }
            title={
              sidebarCollapsed
                ? "Expand sidebar"
                : "Collapse sidebar"
            }
            className="absolute -right-3 top-7 z-30 grid size-6 place-items-center rounded-full border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-sm transition-colors duration-200 hover:bg-sidebar-accent"
          >
            <motion.span
              initial={false}
              animate={{
                rotate: sidebarCollapsed ? 180 : 0,
              }}
              transition={transition}
              className="flex items-center justify-center"
            >
              <ChevronLeft
                size={14}
                strokeWidth={2}
                aria-hidden="true"
              />
            </motion.span>
          </button>
  
          <div className="flex h-full min-h-0 flex-col overflow-hidden">
            {renderSidebarContent(false)}
          </div>
        </motion.aside>
  
        {/* Mobile header */}
  
        <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-sidebar-border bg-sidebar px-4 text-sidebar-foreground lg:hidden">
          <div className="flex items-center gap-2.5">
            <PlatformLogo compact />
  
            <div>
              <p className="text-[13px] font-bold leading-tight">
                Church Management
              </p>
  
              <p className="mt-0.5 text-[10px] text-sidebar-muted">
                Platform Administration
              </p>
            </div>
          </div>
  
          <motion.button
            type="button"
            whileTap={
              reduceMotion ? undefined : { scale: 0.92 }
            }
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            aria-controls={
              mobileOpen
                ? "platform-mobile-sidebar"
                : undefined
            }
            className="grid size-9 place-items-center rounded-lg border border-white/10 text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
          >
            <Menu size={20} strokeWidth={1.8} />
          </motion.button>
        </header>
  
        {/* Animated mobile navigation drawer */}
  
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              key="platform-mobile-navigation"
              initial="closed"
              animate="open"
              exit="closed"
              variants={{
                open: {
                  opacity: 1,
                  transition: {
                    duration: reduceMotion ? 0 : 0.2,
                  },
                },
                closed: {
                  opacity: 0,
                  transition: {
                    duration: reduceMotion ? 0 : 0.3,
                  },
                },
              }}
              className="fixed inset-0 z-50 lg:hidden"
            >
              {/* Mobile drawer backdrop */}
  
              <motion.button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="absolute inset-0 h-full w-full bg-black/35 backdrop-blur-[2px]"
              />
  
              {/* Mobile sidebar panel */}
  
              <motion.aside
                id="platform-mobile-sidebar"
                variants={{
                  open: {
                    x: 0,
                  },
                  closed: {
                    x: reduceMotion ? 0 : "-100%",
                  },
                }}
                transition={transition}
                className="relative flex h-full w-[280px] max-w-[85vw] flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-2xl"
              >
                {renderSidebarContent(true)}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }
  
  // Reusable platform branding icon
  
  function PlatformLogo({ compact = false }) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 ${
          compact ? "size-8" : "size-10"
        }`}
      >
        <Church
          size={compact ? 17 : 21}
          strokeWidth={1.7}
          className="text-[#D9C39A]"
          aria-hidden="true"
        />
      </div>
    );
  }