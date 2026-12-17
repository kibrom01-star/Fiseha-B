import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useData } from "../../context/DataContext";
import { formatCurrency, formatDate, toGdnDocumentNumber } from "../../lib/format";

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

interface SearchHit {
  id: string;
  category: "Page" | "Customer" | "Order" | "Sale / GDN" | "Proforma" | "Letter" | "Agreement";
  title: string;
  subtitle: string;
  meta?: string;
  route: string;
  state?: Record<string, unknown>;
}

const SCREEN_PAGES: Array<{ title: string; subtitle: string; route: string; keywords: string }> = [
  { title: "Dashboard", subtitle: "Overview, daily production, cash & revenue KPIs", route: "/dashboard", keywords: "home summary kpi today" },
  { title: "Orders & Dispatch", subtitle: "Customer orders, trip dispatches & stock queue", route: "/orders", keywords: "orders dispatch trips contract" },
  { title: "Dispatches", subtitle: "Truck dispatches & delivery notes", route: "/dispatches", keywords: "gdn dispatch truck delivery" },
  { title: "Sales & Direct Invoices", subtitle: "Direct sales, cash & credit invoices", route: "/sales", keywords: "sales invoice fs receipt payment" },
  { title: "Production Logs", subtitle: "Daily panels, good blocks & cement consumption", route: "/production", keywords: "production m1 m2 panels blocks" },
  { title: "Proforma Invoices", subtitle: "Quotations & 15% VAT offers", route: "/proforma", keywords: "proforma quote offer vat" },
  { title: "Official Letters & Agreements", subtitle: "Formal Amharic/English letters & supply agreements", route: "/letters", keywords: "letters agreement contract" },
  { title: "Customer Ledger", subtitle: "Customer balances, credit & payments", route: "/customers", keywords: "customers credit balance ledger" },
  { title: "Material Purchase", subtitle: "Cement, aggregate & raw material purchases", route: "/material-purchase", keywords: "cement aggregate supplier purchase" },
  { title: "Pumice Purchase", subtitle: "Pumice trips & vendor ledger", route: "/pumice-purchase", keywords: "pumice vendor trips truck" },
  { title: "Material Stock", subtitle: "Cement & pumice warehouse stock ledger", route: "/material-stock", keywords: "stock cement pumice inventory bags trucks" },
  { title: "Expenses", subtitle: "Operating & factory expense records", route: "/expenses", keywords: "expenses fuel maintenance rent" },
  { title: "Tax & VAT Ledger", subtitle: "Output VAT, input VAT, WHT & settlements", route: "/tax-ledger", keywords: "tax vat wht erca payroll" },
  { title: "Labour Payment", subtitle: "Piece-rate wages & crew payroll", route: "/labour-payment", keywords: "labour wages payroll operator crew" },
  { title: "Bank Statement & Cash Book", subtitle: "Bank accounts, cash on hand & internal transfers", route: "/bank-statement", keywords: "bank statement cash book transfer deposit" },
  { title: "Financial Reports", subtitle: "P&L, receivables, payables & stock valuation", route: "/reports", keywords: "reports analytics profit loss" },
  { title: "Price Calculator", subtitle: "Cost breakdown & margin pricing calculator", route: "/price-calculator", keywords: "price cost margin calculator" },
  { title: "Settings", subtitle: "Company info, banks, thresholds, PIN & backups", route: "/settings", keywords: "settings backup restore pin security thresholds" },
];

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    customers = [],
    orders = [],
    sales = [],
    proformaInvoices = [],
    officialLetters = [],
    supplyAgreements = [],
  } = useData();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 15);
    }
  }, [open]);

  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const hits: SearchHit[] = [];

    // 1. Navigation screens
    SCREEN_PAGES.forEach((p) => {
      if (!q || `${p.title} ${p.subtitle} ${p.keywords}`.toLowerCase().includes(q)) {
        hits.push({
          id: `page-${p.route}`,
          category: "Page",
          title: p.title,
          subtitle: p.subtitle,
          route: p.route,
        });
      }
    });

    if (q) {
      // 2. Customers
      customers.forEach((c) => {
        const hay = `${c.name} ${c.phone || ""} ${c.tin || ""} ${c.address || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            id: `cust-${c.id}`,
            category: "Customer",
            title: c.name,
            subtitle: [c.phone, c.tin ? `TIN: ${c.tin}` : "", c.address].filter(Boolean).join(" · ") || "Customer profile",
            route: "/customers",
          });
        }
      });

      // 3. Orders
      orders.forEach((o) => {
        const hay = `${o.order_number} ${o.customer_name} ${o.customer_phone || ""} ${o.delivery_location || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            id: `ord-${o.id}`,
            category: "Order",
            title: `${o.order_number} — ${o.customer_name}`,
            subtitle: `${o.quantity.toLocaleString()} blocks · ${o.status.replace(/_/g, " ")}${o.delivery_location ? ` · ${o.delivery_location}` : ""}`,
            meta: o.created_at ? formatDate(o.created_at.slice(0, 10)) : undefined,
            route: "/orders",
          });
        }
      });

      // 4. Sales / GDN
      sales.forEach((s) => {
        const gdn = toGdnDocumentNumber(s.invoice_no);
        const hay = `${gdn} ${s.invoice_no} ${s.fs_no || ""} ${s.customer_name} ${s.delivery_location || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            id: `sale-${s.id}`,
            category: "Sale / GDN",
            title: `${gdn || s.invoice_no} — ${s.customer_name}`,
            subtitle: [
              s.fs_no ? `FS: ${s.fs_no}` : "",
              `${s.quantity.toLocaleString()} blocks`,
              formatCurrency(s.total_price),
            ]
              .filter(Boolean)
              .join(" · "),
            meta: formatDate(s.date),
            route: "/sales",
          });
        }
      });

      // 5. Proforma Invoices
      proformaInvoices.forEach((pro) => {
        const hay = `${pro.proforma_no} ${pro.customer_name} ${pro.customer_phone || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            id: `pro-${pro.id}`,
            category: "Proforma",
            title: `${pro.proforma_no} — ${pro.customer_name}`,
            subtitle: `${pro.items.length} item(s) · ${formatCurrency(pro.grand_total_inc_vat)}`,
            meta: formatDate(pro.date),
            route: "/proforma",
          });
        }
      });

      // 6. Official Letters
      officialLetters.forEach((ltr) => {
        const hay = `${ltr.ref_no} ${ltr.subject} ${ltr.recipient_name || ""} ${ltr.recipient_organization || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            id: `ltr-${ltr.id}`,
            category: "Letter",
            title: `${ltr.ref_no} — ${ltr.subject}`,
            subtitle: ltr.recipient_organization || ltr.recipient_name || "Official Letter",
            meta: formatDate(ltr.date),
            route: "/letters",
          });
        }
      });

      // 7. Supply Agreements
      supplyAgreements.forEach((ag) => {
        const hay = `${ag.contract_no} ${ag.customer_name || ""} ${ag.delivery_location || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            id: `ag-${ag.id}`,
            category: "Agreement",
            title: `${ag.contract_no} — ${ag.customer_name || "Agreement"}`,
            subtitle: ag.delivery_location || "HCB Supply Agreement",
            meta: formatDate(ag.date),
            route: "/letters",
            state: { openTab: "agreement" },
          });
        }
      });
    }

    return hits.slice(0, 30);
  }, [query, customers, orders, sales, proformaInvoices, officialLetters, supplyAgreements]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleSelect = (hit: SearchHit) => {
    onClose();
    navigate(hit.route, hit.state ? { state: hit.state } : undefined);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev - 1 + results.length) % results.length : 0));
      return;
    }
    if (e.key === "Enter" && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  const badgeTone = (cat: SearchHit["category"]) => {
    switch (cat) {
      case "Page":
        return "bg-slate-100 text-slate-800 border-slate-300";
      case "Customer":
        return "bg-indigo-50 text-indigo-800 border-indigo-200";
      case "Order":
        return "bg-amber-50 text-amber-800 border-amber-200";
      case "Sale / GDN":
        return "bg-emerald-50 text-emerald-800 border-emerald-200";
      case "Proforma":
        return "bg-sky-50 text-sky-800 border-sky-200";
      case "Letter":
      case "Agreement":
        return "bg-purple-50 text-purple-800 border-purple-200";
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center p-4 sm:pt-16 bg-black/60 print:hidden"
      onClick={onClose}
    >
      <div
        className="glass-popup w-full max-w-2xl bg-white rounded border border-slate-400 overflow-hidden text-foreground shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        role="dialog"
        aria-modal="true"
        aria-label="Global quick search"
      >
        <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page or search Customer, Order #, GDN #, FS #, Proforma, Letter..."
            className="fiseha-input flex-1 h-9 text-xs font-semibold bg-white"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Esc
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
          {results.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No matching pages, customers, orders, sales, or documents found for "{query}".
            </div>
          ) : (
            results.map((hit, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={hit.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(hit)}
                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                    isActive ? "bg-slate-100" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-black uppercase tracking-wider shrink-0 ${badgeTone(
                        hit.category
                      )}`}
                    >
                      {hit.category}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{hit.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{hit.subtitle}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {hit.meta && (
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        {hit.meta}
                      </span>
                    )}
                    <span className="text-[10px] font-bold text-slate-700">Open &gt;</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground font-semibold">
          <span>Use ↑ ↓ arrows and Enter to open · Press / inside any page for table search</span>
          <span className="font-mono">{results.length} result{results.length === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
  );
}
