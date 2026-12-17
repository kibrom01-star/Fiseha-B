import React, { useState, useEffect, useRef } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Brand } from "../common/Brand";
import { PWAInstallButton, OfflineIndicator } from "../common/PWAInstallButton";
import { KeyboardShortcutsModal } from "../common/KeyboardShortcutsModal";
import { FloatingCalculator } from "../common/FloatingCalculator";
import { GlobalSearchModal } from "../common/GlobalSearchModal";
import { useData } from "../../context/DataContext";
import { cn, formatDateWithDay, todayISO } from "../../lib/format";
import { getCompanyPrintDetails } from "../../lib/constants";
import {
  DIGIT_NAV_ALIASES,
  FISEHA_SHORTCUT_CALCULATOR_EVENT,
  FISEHA_SHORTCUT_NEW_EVENT,
  markPendingNewShortcut,
  matchesShortcutCombo,
  useShortcutsConfig,
} from "../../lib/shortcuts";
import {
  clearDraft,
  FISEHA_DRAFTS_CHANGED_EVENT,
  getRecoverableModalDrafts,
  type DraftEnvelope,
} from "../../lib/draftStorage";
import { APP_VERSION_LABEL } from "../../lib/version";
import {
  FISEHA_BACKUP_STATUS_CHANGED_EVENT,
  getBackupReminderStatus,
  recordBackupCompleted,
  snoozeBackupReminder,
} from "../../lib/backupExtras";
import { notifySuccess } from "../../lib/notify";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/dashboard": "Dashboard",
  "/orders": "Orders & Dispatch",
  "/dispatches": "Dispatches",
  "/production": "Production",
  "/machines": "Machines",
  "/hcb-stock": "HCB Stock",
  "/sales": "Sales",
  "/proforma": "Proforma Invoice",
  "/letters": "Official Letters",
  "/customers": "Customer Ledger",
  "/customer-ledger": "Customer Ledger",
  "/material-purchase": "Material Purchase",
  "/pumice-purchase": "Pumice Purchase",
  "/material-stock": "Material Stock",
  "/expenses": "Expenses",
  "/receipts-payments": "Rec & Pay",
  "/tax-ledger": "Tax & VAT Ledger",
  "/cement-other-use": "Cement Other Use",
  "/labour-payment": "Labour Payment",
  "/labour-rates": "Labour & Wages",
  "/reports": "Reports",
  "/bank-statement": "Bank Statement",
  "/price-calculator": "Price Calculator",
  "/settings": "Settings",
};

interface LayoutProps {
  children: React.ReactNode;
}

interface NavSection {
  group: string;
  items: Array<{
    label: string;
    to: string;
    end?: boolean;
    badge?: string | number;
    versionText?: string;
  }>;
}

export function Layout({ children }: LayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [alertFilter, setAlertFilter] = useState<"all" | "stock" | "credit">("all");
  const mainSwipeStartRef = useRef<{ x: number; y: number; insideScroller: boolean } | null>(null);
  const drawerSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const {
    company,
    cementStockBags,
    cementStatus,
    systemAlerts,
    orders,
    productions,
    sales,
    materialPurchases,
    pumicePurchases,
    backupData,
  } = useData();
  const location = useLocation();
  const navigate = useNavigate();

  const [recoverableDrafts, setRecoverableDrafts] = useState<DraftEnvelope[]>(() =>
    getRecoverableModalDrafts()
  );

  const hasFactoryData =
    productions.length +
      sales.length +
      orders.length +
      materialPurchases.length +
      pumicePurchases.length >
    0;

  const [backupReminder, setBackupReminder] = useState(() =>
    getBackupReminderStatus({ hasData: hasFactoryData })
  );

  useEffect(() => {
    const refreshBackup = () => setBackupReminder(getBackupReminderStatus({ hasData: hasFactoryData }));
    refreshBackup();
    window.addEventListener(FISEHA_BACKUP_STATUS_CHANGED_EVENT, refreshBackup);
    window.addEventListener("storage", refreshBackup);
    return () => {
      window.removeEventListener(FISEHA_BACKUP_STATUS_CHANGED_EVENT, refreshBackup);
      window.removeEventListener("storage", refreshBackup);
    };
  }, [hasFactoryData]);

  const handleQuickBackupDownload = () => {
    const jsonStr = backupData();
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Fiseha_Birhane_Backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordBackupCompleted();
    notifySuccess("Complete backup downloaded.");
  };

  useEffect(() => {
    const refreshDrafts = () => setRecoverableDrafts(getRecoverableModalDrafts());
    refreshDrafts();
    window.addEventListener(FISEHA_DRAFTS_CHANGED_EVENT, refreshDrafts);
    window.addEventListener("storage", refreshDrafts);
    return () => {
      window.removeEventListener(FISEHA_DRAFTS_CHANGED_EVENT, refreshDrafts);
      window.removeEventListener("storage", refreshDrafts);
    };
  }, [location.pathname]);

  const offRouteDrafts = recoverableDrafts.filter((d) => d.route !== location.pathname);

  const companyDisplayName = (company?.company_name || "Fiseha Birhane").trim() || "Fiseha Birhane";
  const companyInitial = companyDisplayName.charAt(0).toUpperCase();
  const {
    name: printCompanyName,
    phone: printCompanyPhone,
    address: printCompanyAddress,
    tin: printCompanyTin,
  } = getCompanyPrintDetails(company);

  useEffect(() => {
    document.title = companyDisplayName;
  }, [companyDisplayName]);
  const {
    bindings: shortcutBindings,
    getById: getShortcutById,
    getHintForRoute,
    getHintForAction,
  } = useShortcutsConfig();

  // Global customizable keyboard shortcuts
  useEffect(() => {
    const isEditableElement = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      return Boolean(target.isContentEditable);
    };

    const focusPageSearch = () => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLInputElement>(
          'main input[type="search"], main input[placeholder*="Search" i], main input[placeholder*="Filter" i]'
        )
      );
      const visible = candidates.find((el) => el.offsetParent !== null && !el.disabled);
      if (visible) {
        visible.focus();
        visible.select();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (document.querySelector('[data-shortcut-capturing="true"]')) return;
      const editable = isEditableElement(e.target);

      // Escape -> Close topmost dialog/panel (unless autocomplete dropdown is open)
      if (e.key === "Escape") {
        if (document.querySelector('[role="listbox"]')) return;
        if (globalSearchOpen) {
          e.preventDefault();
          setGlobalSearchOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (alertsOpen) {
          e.preventDefault();
          setAlertsOpen(false);
          return;
        }
        if (drawerOpen) {
          e.preventDefault();
          setDrawerOpen(false);
          return;
        }
        const popups = Array.from(document.querySelectorAll<HTMLElement>(".glass-popup"));
        const topPopup = popups[popups.length - 1];
        if (topPopup) {
          const buttons = Array.from(topPopup.querySelectorAll<HTMLButtonElement>("button"));
          const closeBtn = buttons.find((b) => {
            const label = (b.getAttribute("aria-label") || b.textContent || "").trim();
            return /^(close|cancel)$/i.test(label);
          });
          if (closeBtn) {
            e.preventDefault();
            closeBtn.click();
          }
        }
        return;
      }

      const helpBinding = getShortcutById("action.help");
      if (
        (helpBinding && matchesShortcutCombo(e, helpBinding.combo, editable)) ||
        (!editable && !e.altKey && !e.ctrlKey && !e.metaKey && e.key === "?")
      ) {
        e.preventDefault();
        setGlobalSearchOpen(false);
        setAlertsOpen(false);
        setDrawerOpen(false);
        setShortcutsOpen((prev) => !prev);
        return;
      }

      const searchBinding = getShortcutById("action.search");
      if (
        (searchBinding && matchesShortcutCombo(e, searchBinding.combo, editable)) ||
        ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === "KeyK" || e.key.toLowerCase() === "k"))
      ) {
        e.preventDefault();
        setShortcutsOpen(false);
        setAlertsOpen(false);
        setDrawerOpen(false);
        setGlobalSearchOpen((prev) => !prev);
        return;
      }

      if (!editable && !e.altKey && !e.ctrlKey && !e.metaKey && e.key === "/") {
        e.preventDefault();
        focusPageSearch();
        return;
      }

      const newBinding = getShortcutById("action.new");
      if (newBinding && matchesShortcutCombo(e, newBinding.combo, editable)) {
        e.preventDefault();
        if (shortcutsOpen || document.querySelector(".glass-popup")) return;
        setAlertsOpen(false);
        setDrawerOpen(false);
        const ev = new CustomEvent(FISEHA_SHORTCUT_NEW_EVENT, { cancelable: true });
        const notHandled = window.dispatchEvent(ev);
        if (notHandled) {
          markPendingNewShortcut();
          navigate("/sales");
        }
        return;
      }

      const alertsBinding = getShortcutById("action.alerts");
      if (alertsBinding && matchesShortcutCombo(e, alertsBinding.combo, editable)) {
        e.preventDefault();
        setShortcutsOpen(false);
        setAlertsOpen((prev) => !prev);
        return;
      }

      const calcBinding = getShortcutById("action.calculator");
      if (calcBinding && matchesShortcutCombo(e, calcBinding.combo, editable)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(FISEHA_SHORTCUT_CALCULATOR_EVENT, { cancelable: true }));
        return;
      }

      const printBinding = getShortcutById("action.print");
      if (printBinding && matchesShortcutCombo(e, printBinding.combo, editable)) {
        e.preventDefault();
        const printRoot = document.querySelector(".print-modal-content") || document.querySelector(".glass-popup");
        if (printRoot) {
          const btns = Array.from(printRoot.querySelectorAll<HTMLButtonElement>("button"));
          const printBtn = btns.find((b) => /print/i.test(b.textContent || ""));
          if (printBtn) {
            printBtn.click();
            return;
          }
        }
        window.print();
        return;
      }

      // Check customized navigation bindings first
      const navMatch = shortcutBindings.find(
        (b) => b.route && matchesShortcutCombo(e, b.combo, editable)
      );
      if (navMatch && navMatch.route) {
        e.preventDefault();
        setShortcutsOpen(false);
        setAlertsOpen(false);
        setDrawerOpen(false);
        navigate(navMatch.route);
        return;
      }

      // Secondary Alt+Digit aliases (Alt+1..9) unless overridden by a custom shortcut
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const digitRoute = DIGIT_NAV_ALIASES[e.code];
        if (digitRoute) {
          e.preventDefault();
          setShortcutsOpen(false);
          setAlertsOpen(false);
          setDrawerOpen(false);
          navigate(digitRoute);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate, globalSearchOpen, shortcutsOpen, alertsOpen, drawerOpen, shortcutBindings, getShortcutById]);

  const filteredAlerts = systemAlerts.filter((a) => {
    if (alertFilter === "stock") return a.category === "cement" || a.category === "hcb" || a.category === "pumice";
    if (alertFilter === "credit") return a.category === "customer_credit" || a.category === "supplier_credit";
    return true;
  });

  const currentScreenTitle = ROUTE_TITLES[location.pathname] || companyDisplayName;
  const pendingOrdersCount = orders ? orders.filter((o) => o.status === "pending_quote").length : 0;

  const navSections: NavSection[] = [
    {
      group: "Overview",
      items: [{ label: "Dashboard", to: "/dashboard", end: true }],
    },
    {
      group: "Operations",
      items: [
        {
          label: "Orders",
          to: "/orders",
          badge: pendingOrdersCount > 0 ? `${pendingOrdersCount} new` : undefined,
        },
        { label: "Dispatches", to: "/dispatches" },
        { label: "Production", to: "/production" },
        { label: "Machines", to: "/machines" },
        { label: "HCB Stock", to: "/hcb-stock" },
        { label: "Sales", to: "/sales" },
        { label: "Proforma Invoice", to: "/proforma" },
        { label: "Official Letters", to: "/letters" },
        { label: "Customers", to: "/customers" },
      ],
    },
    {
      group: "Materials",
      items: [
        { label: "Material Purchase", to: "/material-purchase" },
        { label: "Pumice Purchase", to: "/pumice-purchase" },
        {
          label: "Material Stock",
          to: "/material-stock",
          badge: `${cementStockBags} bags`,
        },
      ],
    },
    {
      group: "Finance",
      items: [
        { label: "Rec & Pay", to: "/receipts-payments" },
        { label: "Expenses", to: "/expenses" },
        { label: "Tax & VAT Ledger", to: "/tax-ledger" },
        { label: "Cement Other Use", to: "/cement-other-use" },
        { label: "Labour Payment", to: "/labour-payment" },
        { label: "Price Calculator", to: "/price-calculator" },
      ],
    },
    {
      group: "Insights",
      items: [
        { label: "Reports", to: "/reports", end: true },
        { label: "Bank Statement", to: "/bank-statement" },
      ],
    },
    {
      group: "System",
      items: [
        { label: "Settings", to: "/settings", versionText: APP_VERSION_LABEL },
      ],
    },
  ];

  const renderNavContent = (onItemClick?: () => void) => (
    <div className="flex flex-col h-full justify-between overflow-x-hidden">
      <div className="space-y-3 px-2.5 py-3 overflow-y-auto overflow-x-hidden">
        {navSections.map((section) => (
          <div key={section.group} className="space-y-0.5">
            <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {section.group}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const hint = getHintForRoute(item.to);
                return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onItemClick}
                  title={hint ? `${item.label} (${hint})` : item.label}
                  className={({ isActive }) =>
                    cn(
                      "nav-link flex items-center rounded px-2.5 py-1.5",
                      isActive ? "nav-link-active" : "nav-link-idle"
                    )
                  }
                >
                  <span className="flex items-center gap-1.5 truncate text-xs font-semibold whitespace-nowrap">
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={cn(
                        "ml-auto text-[10px] px-1.5 py-0.5 rounded font-bold whitespace-nowrap",
                        cementStatus === "out"
                          ? "bg-red-100 text-red-700"
                          : cementStatus === "critical"
                          ? "bg-orange-100 text-orange-700"
                          : cementStatus === "low"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-emerald-100 text-emerald-700"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                  {item.versionText && (
                    <span className="ml-auto text-[10px] font-mono font-semibold text-slate-400 whitespace-nowrap">
                      {item.versionText}
                    </span>
                  )}
                </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="p-2.5 border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            onItemClick?.();
            setShortcutsOpen(true);
          }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer transition"
        >
          <span>Shortcuts</span>
          <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px] text-slate-900">
            {getHintForAction("action.new") || "Alt+N"}
          </kbd>
        </button>
      </div>
    </div>
  );

  const handleMainTouchStart = (e: React.TouchEvent) => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) return;
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const targetEl = e.target instanceof HTMLElement ? e.target : null;
    const scroller = targetEl?.closest(".overflow-x-auto") as HTMLElement | null;
    const insideScroller = Boolean(scroller && scroller.scrollWidth > scroller.clientWidth + 4);
    mainSwipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      insideScroller,
    };
  };

  const handleMainTouchEnd = (e: React.TouchEvent) => {
    if (!mainSwipeStartRef.current) return;
    const start = mainSwipeStartRef.current;
    mainSwipeStartRef.current = null;
    if (e.changedTouches.length !== 1) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const fromEdge = start.x <= 56 && dx > 40 && Math.abs(dy) < 90;
    const generalSwipe = !start.insideScroller && dx > 85 && Math.abs(dx) > Math.abs(dy) * 1.6;
    if (fromEdge || generalSwipe) {
      setDrawerOpen(true);
    }
  };

  const handleDrawerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    drawerSwipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent) => {
    if (!drawerSwipeStartRef.current) return;
    const start = drawerSwipeStartRef.current;
    drawerSwipeStartRef.current = null;
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (dx < -45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      setDrawerOpen(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col sm:flex-row text-foreground overflow-x-hidden w-full bg-slate-100 print:block print:min-h-0 print:h-auto print:overflow-visible print:bg-white">
      {/* Hover-to-Open Hiding Desktop Sidebar (Wide-screen workspace by default) */}
      <aside
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => setSidebarHovered(false)}
        aria-label="Sidebar navigation"
        className={cn(
          "glass-sidebar hidden sm:flex flex-col h-screen fixed inset-y-0 left-0 z-50 overflow-hidden print:hidden bg-white border-r border-slate-300",
          sidebarHovered ? "w-56 border-r-slate-400" : "w-3.5 cursor-pointer bg-slate-200/80 hover:bg-slate-300"
        )}
      >
        {sidebarHovered ? (
          <>
            {/* Brand header */}
            <div className="h-14 flex items-center justify-between px-3 border-b border-slate-300 shrink-0 overflow-hidden">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-slate-900 text-white font-black text-xs">
                  {companyInitial}
                </div>
                <div className="min-w-0 truncate">
                  <h1 className="text-sm font-extrabold tracking-tight truncate leading-none text-foreground">
                    {companyDisplayName}
                  </h1>
                </div>
              </div>
            </div>

            {/* Navigation list */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden">
              {renderNavContent(() => setSidebarHovered(false))}
            </div>
          </>
        ) : (
          <div
            className="h-full w-full flex flex-col items-center justify-center select-none"
            title="Hover to open navigation menu"
          >
            <span className="text-[10px] font-black text-slate-600 leading-none">›</span>
          </div>
        )}
      </aside>

      {/* Mobile left-edge swipe rail */}
      {!drawerOpen && (
        <div
          aria-hidden="true"
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
          className="sm:hidden fixed inset-y-0 left-0 w-2.5 z-30 print:hidden"
        />
      )}

      {/* Slide-out Sidebar Drawer on mobile */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex print:hidden"
          onTouchStart={handleDrawerTouchStart}
          onTouchEnd={handleDrawerTouchEnd}
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative glass-sidebar w-56 max-w-[85vw] h-full z-10 flex flex-col">
            <div className="h-14 flex items-center justify-between px-3 border-b border-slate-300 shrink-0">
              <Brand />
              <button
                onClick={() => setDrawerOpen(false)}
                className="px-2 py-1 rounded border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                aria-label="Close menu"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNavContent(() => setDrawerOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        onTouchStart={handleMainTouchStart}
        onTouchEnd={handleMainTouchEnd}
        className="flex-1 sm:pl-3.5 print:pl-0 print:m-0 print:p-0 flex flex-col min-w-0 w-full overflow-x-hidden print:block print:flex-none print:overflow-visible"
      >
        {/* Static Header */}
        <header className="relative z-20 w-full bg-white border-b border-slate-300 px-3 py-2 sm:px-5 flex flex-wrap items-center justify-between gap-2 print:hidden">
          {/* Left: Mobile menu button, Desktop hover-menu trigger + Current Screen Name */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setDrawerOpen(true)}
              className="sm:hidden px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-foreground cursor-pointer"
              aria-label="Open menu"
            >
              Menu
            </button>

            <button
              type="button"
              onMouseEnter={() => setSidebarHovered(true)}
              onClick={() => setSidebarHovered((v) => !v)}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
              title="Hover left edge or here to open navigation sidebar"
              aria-label="Toggle navigation menu"
            >
              <span>Menu</span>
              <span className="text-[10px]">▸</span>
            </button>

            <div>
              <h1 className="text-sm sm:text-base font-black tracking-tight text-foreground flex items-center gap-2">
                {currentScreenTitle}
              </h1>
            </div>
          </div>

          {/* Right: Quick Search, Install Offline App, Keyboard Shortcuts & Alert Notifications Center */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              title="Global Quick Search (Ctrl+K)"
              aria-label="Global Quick Search"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-50 hover:bg-slate-100 text-xs font-bold text-foreground cursor-pointer border border-slate-300"
            >
              <span>Search</span>
              <kbd className="hidden sm:inline-block px-1 py-0 rounded bg-white border border-slate-300 font-mono text-[10px] text-slate-700">
                Ctrl+K
              </kbd>
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard Shortcuts (? or Alt+H)"
              aria-label="Keyboard Shortcuts"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white hover:bg-slate-100 text-xs font-bold text-foreground cursor-pointer border border-slate-300"
            >
              <span>Shortcuts</span>
              <kbd className="px-1 py-0 rounded bg-slate-100 border border-slate-300 font-mono text-[10px] text-slate-700">
                ?
              </kbd>
            </button>

            {/* Low Stock & Unpaid Credit Alert Notifications Center */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((v) => !v)}
                title="Stock & Credit Alert Notifications"
                aria-label="Notifications"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white hover:bg-slate-100 text-xs font-bold text-foreground cursor-pointer border border-slate-300"
              >
                <span>Alerts</span>
                {systemAlerts.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-black text-white bg-slate-900">
                    {systemAlerts.length}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setAlertsOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-80 sm:w-96 rounded bg-white border border-slate-400 z-50 overflow-hidden">
                    <div className="p-3 border-b border-slate-300 flex items-center justify-between bg-slate-100">
                      <div>
                        <h3 className="text-xs font-black text-foreground uppercase">
                          Stock &amp; Credit Alert Center
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          {systemAlerts.length} active alert{systemAlerts.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAlertsOpen(false)}
                        className="px-2 py-0.5 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>

                    {/* Filter Tabs */}
                    <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-100 border-b border-slate-300">
                      {[
                        { id: "all", label: `All (${systemAlerts.length})` },
                        {
                          id: "stock",
                          label: `Stock (${systemAlerts.filter((a) => a.category === "cement" || a.category === "hcb" || a.category === "pumice").length})`,
                        },
                        {
                          id: "credit",
                          label: `Credit (${systemAlerts.filter((a) => a.category === "customer_credit" || a.category === "supplier_credit").length})`,
                        },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setAlertFilter(tab.id as "all" | "stock" | "credit")}
                          className={`py-1 px-2 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap border ${
                            alertFilter === tab.id
                              ? "bg-white text-foreground border-slate-400"
                              : "text-muted-foreground border-transparent hover:text-foreground"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-200">
                      {filteredAlerts.length === 0 ? (
                        <div className="p-5 text-center space-y-1">
                          <p className="text-xs font-bold text-foreground">All Clear</p>
                          <p className="text-[11px] text-muted-foreground">
                            No low stock or unpaid credit alerts in this category.
                          </p>
                        </div>
                      ) : (
                        filteredAlerts.map((alert) => (
                          <div
                            key={alert.id}
                            className="p-3 hover:bg-slate-50 flex items-start justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <span className="inline-block text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border border-slate-300 bg-slate-100 text-slate-800 mb-1">
                                {alert.category === "customer_credit" || alert.category === "supplier_credit"
                                  ? "Credit"
                                  : "Stock"}
                              </span>
                              <p className="text-xs font-bold text-foreground leading-snug">
                                {alert.title}
                              </p>
                              <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                                {alert.description}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAlertsOpen(false);
                                navigate(alert.route);
                              }}
                              className="shrink-0 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-foreground text-[10px] font-bold cursor-pointer whitespace-nowrap border border-slate-300"
                            >
                              {alert.actionLabel} &gt;
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="flex-1 p-3 pb-20 sm:p-5 sm:pb-8 lg:p-6 w-full print:block print:flex-none print:p-0">
          {/* Print-only Company Header for Printable Tables */}
          <div className="hidden print:block border-b-2 border-slate-900 pb-2.5 mb-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-black uppercase tracking-tight text-slate-950 font-serif">
                  {printCompanyName}
                </h2>
                <p className="text-xs font-bold text-slate-800">
                  Tel: {printCompanyPhone}
                  {printCompanyAddress ? ` · ${printCompanyAddress}` : ""}
                </p>
                {printCompanyTin && (
                  <p className="text-xs font-mono font-bold text-slate-900">
                    TIN: {printCompanyTin}
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className="text-sm font-black uppercase text-slate-950">{currentScreenTitle}</p>
                <p className="text-xs font-semibold text-slate-700">
                  Date: {formatDateWithDay(todayISO())}
                </p>
              </div>
            </div>
          </div>

          {offRouteDrafts.length > 0 && (
            <div className="mb-4 rounded border border-amber-400 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block px-1.5 py-0.5 rounded bg-amber-600 text-white font-black uppercase text-[10px]">
                  Draft Saved
                </span>
                <span className="font-bold text-amber-950">
                  Unsaved work recovered from previous session:
                </span>
                <span className="font-semibold text-amber-900">
                  {offRouteDrafts
                    .map((d) => (d.summary ? `${d.label} (${d.summary})` : d.label))
                    .join(", ")}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate(offRouteDrafts[0].route)}
                  className="px-2.5 py-1 rounded bg-slate-900 hover:bg-black text-white font-bold cursor-pointer"
                >
                  Resume {offRouteDrafts[0].label}
                </button>
                <button
                  type="button"
                  onClick={() => clearDraft(offRouteDrafts[0].key)}
                  className="px-2 py-1 rounded border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 font-bold cursor-pointer"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {backupReminder.shouldRemind && (
            <div className="mb-4 rounded border border-sky-300 bg-sky-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block px-1.5 py-0.5 rounded bg-sky-700 text-white font-black uppercase text-[10px]">
                  Backup Reminder
                </span>
                <span className="font-semibold text-sky-950">
                  {backupReminder.neverBackedUp
                    ? "No backup has been downloaded yet. Export a JSON backup to protect your factory data."
                    : `No backup has been downloaded in the last ${backupReminder.daysSinceBackup} days.`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleQuickBackupDownload}
                  className="px-2.5 py-1 rounded bg-slate-900 hover:bg-black text-white font-bold cursor-pointer"
                >
                  Download Backup
                </button>
                <button
                  type="button"
                  onClick={() => snoozeBackupReminder(24)}
                  className="px-2 py-1 rounded border border-sky-300 bg-white hover:bg-sky-100 text-sky-900 font-bold cursor-pointer"
                >
                  Remind Later
                </button>
              </div>
            </div>
          )}

          {children}

          {/* Print-only Company Footer for Printable Tables */}
          <div className="hidden print:flex items-center justify-between border-t border-slate-400 pt-2 mt-6 text-[10px] font-semibold text-slate-700">
            <span className="font-bold uppercase text-slate-900">{printCompanyName}</span>
            <span>
              Tel: {printCompanyPhone}
              {printCompanyAddress ? ` · ${printCompanyAddress}` : ""}
            </span>
          </div>
        </div>
      </main>
      {/* Mobile Bottom Dock */}
      <nav
        aria-label="Mobile quick dock"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 glass-dock border-t border-slate-300 bg-white print:hidden"
      >
        <div className="grid grid-cols-5 h-14 items-stretch">
          <NavLink
            to="/dashboard"
            end
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-bold whitespace-nowrap px-1",
                isActive ? "text-slate-950 bg-slate-100" : "text-slate-600 hover:text-slate-900"
              )
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            <span>Home</span>
          </NavLink>
          <NavLink
            to="/sales"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-bold whitespace-nowrap px-1",
                isActive ? "text-slate-950 bg-slate-100" : "text-slate-600 hover:text-slate-900"
              )
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="12" y1="1" x2="12" y2="23" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
            <span>Sales</span>
          </NavLink>
          <NavLink
            to="/production"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-bold whitespace-nowrap px-1",
                isActive ? "text-slate-950 bg-slate-100" : "text-slate-600 hover:text-slate-900"
              )
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
              <line x1="12" y1="22.08" x2="12" y2="12" />
            </svg>
            <span>Prod</span>
          </NavLink>
          <NavLink
            to="/bank-statement"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-bold whitespace-nowrap px-1",
                isActive ? "text-slate-950 bg-slate-100" : "text-slate-600 hover:text-slate-900"
              )
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="22" x2="21" y2="22" />
              <line x1="6" y1="18" x2="6" y2="11" />
              <line x1="10" y1="18" x2="10" y2="11" />
              <line x1="14" y1="18" x2="14" y2="11" />
              <line x1="18" y1="18" x2="18" y2="11" />
              <polygon points="12 2 20 7 4 7" />
            </svg>
            <span>Bank</span>
          </NavLink>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open full navigation menu"
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-bold whitespace-nowrap px-1 cursor-pointer",
              drawerOpen ? "text-slate-950 bg-slate-100" : "text-slate-600 hover:text-slate-900"
            )}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
            <span>Menu</span>
          </button>
        </div>
      </nav>

      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
      />
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        onNavigate={(path) => navigate(path)}
      />
      <FloatingCalculator />
      <OfflineIndicator />
    </div>
  );
}
