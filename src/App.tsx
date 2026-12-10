import React, { Suspense } from "react";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { DataProvider, useData } from "./context/DataContext";
import { LanguageProvider } from "./context/LanguageContext";
import { Layout } from "./components/layout/Layout";
import { ToastContainer } from "./components/common/ToastContainer";
import { ErrorBoundary } from "./components/common/ErrorBoundary";

// Eagerly load core dashboard view
import { Dashboard } from "./components/dashboard/Dashboard";

// Resilient lazy-load helper that retries dynamic imports if network or server restarted
function lazyWithRetry<P = Record<string, never>>(
  factory: () => Promise<any>,
  exportName?: string
): React.LazyExoticComponent<React.ComponentType<P>> {
  return React.lazy<React.ComponentType<P>>(async () => {
    try {
      const module = await factory();
      const comp = (exportName ? module[exportName] : module.default || module) as React.ComponentType<P>;
      return { default: comp };
    } catch (err: any) {
      console.warn("Retrying dynamic module load...", err);
      // Wait 350ms and retry once
      try {
        await new Promise((res) => setTimeout(res, 350));
        const module = await factory();
        const comp = exportName ? module[exportName] : module.default || module;
        return { default: comp };
      } catch (retryErr) {
        // If still failing, check if page needs a fresh reload to get updated chunks
        const key = "fiseha_chunk_reload";
        const lastReload = sessionStorage.getItem(key);
        if (!lastReload || Date.now() - Number(lastReload) > 10000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
        throw retryErr;
      }
    }
  });
}

// Lazy-load internal business modules with resilient retry
const ProductionView = lazyWithRetry(() => import("./components/operations/ProductionView"), "ProductionView");
const MachinesView = lazyWithRetry(() => import("./components/operations/MachinesView"), "MachinesView");
const HcbStockView = lazyWithRetry(() => import("./components/operations/HcbStockView"), "HcbStockView");
const SalesView = lazyWithRetry(() => import("./components/operations/SalesView"), "SalesView");
const ProformaInvoicesView = lazyWithRetry(() => import("./components/operations/ProformaInvoicesView"), "ProformaInvoicesView");
const OfficialLettersView = lazyWithRetry(() => import("./components/operations/OfficialLettersView"), "OfficialLettersView");
const OrdersManagementView = lazyWithRetry(() => import("./components/operations/OrdersManagementView"), "OrdersManagementView");
const DispatchesView = lazyWithRetry(() => import("./components/operations/DispatchesView"), "DispatchesView");
const CustomersView = lazyWithRetry(() => import("./components/operations/CustomersView"), "CustomersView");
const MaterialPurchaseView = lazyWithRetry(() => import("./components/materials/MaterialPurchaseView"), "MaterialPurchaseView");
const PumicePurchaseView = lazyWithRetry(() => import("./components/materials/PumicePurchaseView"), "PumicePurchaseView");
const MaterialStockView = lazyWithRetry(() => import("./components/materials/MaterialStockView"), "MaterialStockView");
const ExpensesView = lazyWithRetry(() => import("./components/finance/ExpensesView"), "ExpensesView");
const LabourPayrollView = lazyWithRetry(() => import("./components/finance/LabourPayrollView"), "LabourPayrollView");
const CementOtherUseView = lazyWithRetry(() => import("./components/finance/CementOtherUseView"), "CementOtherUseView");
const FinancialSummaryView = lazyWithRetry(() => import("./components/finance/FinancialSummaryView"), "FinancialSummaryView");
const PriceCalculatorView = lazyWithRetry(() => import("./components/finance/PriceCalculatorView"), "PriceCalculatorView");
const SettingsView = lazyWithRetry(() => import("./components/settings/SettingsView"), "SettingsView");

function StartupLoadingScreen() {
  const { company } = useData();
  const displayName = (company?.company_name || "Fiseha Birhane").trim() || "Fiseha Birhane";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
      <div className="flex flex-col items-center gap-3.5 bg-white border border-slate-300 rounded px-9 py-7 text-center min-w-[260px]">
        <div className="flex h-11 w-11 items-center justify-center rounded bg-slate-900 text-white font-black text-xl">
          {initial}
        </div>
        <div className="text-base font-black tracking-tight text-slate-900">
          {displayName}
        </div>
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <span className="startup-spinner inline-block h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-900" />
          <span>Loading workspace...</span>
        </div>
      </div>
    </div>
  );
}

function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center gap-2 min-h-[40vh]">
      <span className="startup-spinner inline-block h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-900" />
      <span className="text-xs font-semibold text-muted-foreground">Loading module...</span>
    </div>
  );
}

function AppContent() {
  const { isDataLoaded } = useData();

  if (!isDataLoaded) {
    return <StartupLoadingScreen />;
  }

  return (
    <HashRouter>
      <Routes>
        <Route
          path="/*"
          element={
            <Layout>
              <ErrorBoundary fallbackTitle="Module Error">
                <Suspense fallback={<RouteLoadingFallback />}>
                  <Routes>
                    <Route path="/" element={<Navigate to="/dashboard" replace />} />
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/orders" element={<OrdersManagementView />} />
                    <Route path="/orders-manage" element={<OrdersManagementView />} />
                    <Route path="/dispatches" element={<DispatchesView />} />
                    <Route path="/production" element={<ProductionView />} />
                    <Route path="/machines" element={<MachinesView />} />
                    <Route path="/hcb-stock" element={<HcbStockView />} />
                    <Route path="/sales" element={<SalesView />} />
                    <Route path="/proforma" element={<ProformaInvoicesView />} />
                    <Route path="/letters" element={<OfficialLettersView />} />
                    <Route path="/customers" element={<CustomersView />} />
                    <Route path="/customer-ledger" element={<CustomersView />} />
                    <Route path="/material-purchase" element={<MaterialPurchaseView />} />
                    <Route path="/pumice-purchase" element={<PumicePurchaseView />} />
                    <Route path="/material-stock" element={<MaterialStockView />} />
                    <Route path="/expenses" element={<ExpensesView />} />
                    <Route path="/cement-other-use" element={<CementOtherUseView />} />
                    <Route path="/labour-rates" element={<LabourPayrollView />} />
                    <Route path="/labour-payment" element={<LabourPayrollView />} />
                    <Route path="/reports" element={<FinancialSummaryView />} />
                    <Route path="/weekly-report" element={<Navigate to="/reports?period=weekly" replace />} />
                    <Route path="/monthly-report" element={<Navigate to="/reports?period=monthly" replace />} />
                    <Route path="/term-report" element={<Navigate to="/reports?period=term" replace />} />
                    <Route path="/yearly-report" element={<Navigate to="/reports?period=yearly" replace />} />
                    <Route path="/price-calculator" element={<PriceCalculatorView />} />
                    <Route path="/settings" element={<SettingsView />} />
                    <Route path="*" element={<Navigate to="/dashboard" replace />} />
                  </Routes>
                </Suspense>
              </ErrorBoundary>
            </Layout>
          }
        />
      </Routes>
      <ToastContainer />
    </HashRouter>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <DataProvider>
        <AppContent />
      </DataProvider>
    </LanguageProvider>
  );
}
