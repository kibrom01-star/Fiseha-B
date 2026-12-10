import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from "react";
import type {
  CompanySettings,
  Machine,
  HcbType,
  ProductionRecord,
  Customer,
  OwnerUser,
  SaleItem,
  SaleRecord,
  CustomerPayment,
  MaterialPurchase,
  CementTransaction,
  HcbStockTransaction,
  ExpenseRecord,
  CementOtherUse,
  LabourRate,
  LabourPayment,
  AuditLogEntry,
  CustomerOrder,
  CustomerOrderItem,
  OrderDispatch,
  OrderDispatchItem,
  OrderStatus,
  SupplierPayment,
  MachineEfficiencyStats,
  SystemAlert,
  CustomerLedgerStats,
  CustomerLedgerEntry,
  PumicePurchase,
} from "../types";
import {
  COMPANY_DEFAULTS,
  DEFAULT_MACHINES,
  DEFAULT_HCB_TYPES,
  DEFAULT_LABOUR_RATES,
  quintalToBags,
  normalizeLegacyHcbDescription,
} from "../lib/constants";
import {
  todayISO,
  isoDate,
  getSaleNetRevenue,
  getNextSequentialCode,
  getNextCustomerInvoiceNumber,
  normalizeEntityName,
  normalizeEntityKey,
  chooseBetterDisplayCase,
  canonicalizeEntityName,
} from "../lib/format";
import { notifySuccess, notifyError } from "../lib/notify";
import { desktopBridge } from "../lib/desktopBridge";
import { hydrateDraftsAndKvFromDesktop } from "../lib/draftStorage";
import { recordLoadedByInput } from "../lib/loadedByHistory";
import { computeUpdatedOrderTotals } from "../lib/orderEdit";
import { getNextTripNumber, sortDispatchesAsc } from "../lib/tripOrder";
import { getNextReceiptCode } from "../lib/receiptOrder";
import { collectBackupExtras, restoreBackupExtras } from "../lib/backupExtras";

interface DataContextType {
  // Config & Theme
  isDataLoaded: boolean;
  company: CompanySettings;
  updateCompany: (settings: Partial<CompanySettings>) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;

  // Master Data
  machines: Machine[];
  addMachine: (m: Omit<Machine, "id">) => void;
  updateMachine: (id: string, m: Partial<Machine>) => void;
  deleteMachine: (id: string) => boolean;
  hcbTypes: HcbType[];
  addHcbType: (t: Omit<HcbType, "id">) => void;
  updateHcbType: (id: string, t: Partial<HcbType>) => void;
  deleteHcbType: (id: string) => void;
  customers: Customer[];
  addCustomer: (c: Omit<Customer, "id" | "created_at">) => Customer;
  updateCustomer: (id: string, c: Partial<Customer>) => void;
  deleteCustomer: (id: string) => void;

  // Operations
  productions: ProductionRecord[];
  createProduction: (p: Omit<ProductionRecord, "id" | "created_at" | "total_panels" | "total_blocks" | "good_blocks">) => boolean;
  updateProduction: (id: string, p: Partial<ProductionRecord>) => boolean;
  deleteProduction: (id: string) => boolean;

  sales: SaleRecord[];
  payments: CustomerPayment[];
  createSale: (s: Omit<SaleRecord, "id" | "created_at" | "total_price">, initialPayment?: number, paymentMethod?: "Cash" | "Transfer") => boolean;
  updateSale: (
    id: string,
    s: Partial<Omit<SaleRecord, "id" | "created_at">>,
    paymentConfig?: { payment_status?: "full" | "partial" | "unpaid"; paid_amount?: number; payment_method?: "Cash" | "Transfer" }
  ) => boolean;
  addPaymentToSale: (saleId: string, amount: number, method: "Cash" | "Transfer", refNo?: string, date?: string, note?: string) => boolean;
  recordCustomerAccountPayment: (customerId: string, amount: number, method: "Cash" | "Transfer", date: string, note?: string, refNo?: string) => boolean;
  deleteSale: (id: string) => boolean;

  // Customer Orders, Price Setting & Quotations
  orders: CustomerOrder[];
  createCustomerOrder: (
    order: Omit<CustomerOrder, "id" | "order_number" | "created_at" | "status"> & {
      unit_price?: number;
      with_vat?: boolean;
      owner_notes?: string;
      paid_amount?: number;
      payment_method?: "Cash" | "Transfer";
      items?: Array<{ hcb_type_id: string; quantity: number; unit_price?: number }>;
    }
  ) => CustomerOrder;
  setOrderPrice: (
    orderId: string,
    unitPrice: number,
    deliveryFee?: number,
    ownerNotes?: string,
    withVat?: boolean,
    withWht?: boolean,
    itemPrices?: Record<string, number>
  ) => boolean;
  confirmCustomerOrder: (orderId: string, customerNotes?: string) => boolean;
  dispatchOrderLoad: (
    orderId: string,
    dispatchData: {
      date: string;
      machine_id: string;
      hcb_type_id?: string;
      quantity: number;
      items?: Array<{ hcb_type_id: string; quantity: number; machine_id?: string; unit_price?: number }>;
      truck_plate?: string;
      driver_name?: string;
      dispatcher_name?: string;
      loading_status: "Loaded by Labour" | "Not Loaded by Labour";
      loaded_by?: string;
      delivery_location?: string;
      fs_no?: string;
      paid_amount?: number;
      payment_method?: "Cash" | "Transfer";
      notes?: string;
    }
  ) => boolean;
  updateOrderDispatch: (
    orderId: string,
    dispatchId: string,
    dispatchData: {
      date: string;
      machine_id: string;
      hcb_type_id?: string;
      quantity: number;
      items?: Array<{ hcb_type_id: string; quantity: number; machine_id?: string; unit_price?: number }>;
      unit_price?: number;
      with_vat?: boolean;
      sale_invoice_no?: string;
      fs_no?: string;
      truck_plate?: string;
      driver_name?: string;
      dispatcher_name?: string;
      loading_status: "Loaded by Labour" | "Not Loaded by Labour";
      loaded_by?: string;
      delivery_location?: string;
      notes?: string;
      paymentConfig?: {
        payment_status?: "full" | "partial" | "unpaid";
        paid_amount?: number;
        payment_method?: "Cash" | "Transfer";
      };
    }
  ) => boolean;
  deleteOrderDispatch: (orderId: string, dispatchId: string) => boolean;
  updateCustomerOrder: (orderId: string, updates: Partial<CustomerOrder>) => boolean;
  deleteCustomerOrder: (orderId: string) => boolean;

  // Customer Account Session & Auth
  currentCustomerUser: Customer | null;
  loginCustomer: (identifier: string, pin: string) => { success: boolean; customer?: Customer; error?: string };
  signupCustomer: (customerData: Omit<Customer, "id" | "created_at">) => { success: boolean; customer?: Customer; error?: string };
  logoutCustomer: () => void;

  // Owner & Factory Admin Session & Auth
  currentOwnerUser: OwnerUser | null;
  loginOwner: (identifier: string, pin: string) => { success: boolean; error?: string };
  loginOwnerWithGoogle: (user: { uid: string; displayName: string | null; email: string | null; photoURL?: string | null }) => void;
  logoutOwner: () => void;

  // Materials
  materialPurchases: MaterialPurchase[];
  pumicePurchases: PumicePurchase[];
  supplierPayments: SupplierPayment[];
  addMaterialPurchase: (mp: Omit<MaterialPurchase, "id" | "created_at">) => boolean;
  updateMaterialPurchase: (id: string, mp: Omit<MaterialPurchase, "id" | "created_at">) => boolean;
  addPumicePurchase: (pp: Omit<PumicePurchase, "id" | "created_at">) => boolean;
  addPumicePurchasesBatch: (items: Omit<PumicePurchase, "id" | "created_at">[]) => boolean;
  updatePumicePurchase: (id: string, pp: Omit<PumicePurchase, "id" | "created_at">) => boolean;
  updatePumiceVendor: (
    oldVendorName: string,
    updates: {
      owner_name: string;
      supplier_driver_name?: string;
      truck_plate_number?: string;
      material_place?: string;
      old_driver_name?: string;
      old_plate?: string;
      old_place?: string;
    }
  ) => boolean;
  updateMaterialSupplier: (oldSupplierName: string, updates: { supplier_name: string }) => boolean;
  payMaterialPurchase: (purchaseId: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string) => boolean;
  paySupplierBalance: (supplierName: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string) => boolean;
  payPumicePurchase: (purchaseId: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string) => boolean;
  payPumiceVendorBalance: (vendorName: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string) => boolean;
  deleteMaterialPurchase: (id: string) => boolean;
  deletePumicePurchase: (id: string) => boolean;
  cementTransactions: CementTransaction[];
  hcbTransactions: HcbStockTransaction[];
  cementOtherUses: CementOtherUse[];
  addCementOtherUse: (cou: Omit<CementOtherUse, "id" | "created_at">) => boolean;
  deleteCementOtherUse: (id: string) => boolean;

  // Finance
  expenses: ExpenseRecord[];
  addExpense: (e: Omit<ExpenseRecord, "id" | "created_at">) => boolean;
  deleteExpense: (id: string) => boolean;
  labourRates: LabourRate[];
  updateLabourRate: (id: string, rate: Partial<LabourRate>) => void;
  addLabourRate: (rate: Omit<LabourRate, "id">) => void;
  deleteLabourRate: (id: string) => void;
  resetLabourRatesToDefault: () => void;
  labourPayments: LabourPayment[];
  addLabourPayment: (lp: Omit<LabourPayment, "id" | "created_at"> & { total_amount?: number }) => boolean;
  deleteLabourPayment: (id: string) => boolean;

  // Audit Log
  auditLogs: AuditLogEntry[];
  addAuditLog: (action: string, module: string, details: string) => void;

  // Derived Values
  cementStockBags: number;
  cementStockByLocation: { m1: number; m2: number; other: number; total: number };
  getCementStock: (locationId?: string) => number;
  cementStatus: "normal" | "low" | "critical" | "out";
  getHcbStock: (machineId?: string, hcbTypeId?: string) => number;
  hcbStockMatrix: Record<string, number>; // key: `${machine_id}|${hcb_type_id}` -> quantity
  getSalePaymentSummary: (saleId: string) => { paid: number; balance: number; status: "Paid" | "Partial" | "Unpaid" };
  getCustomerStats: (customerId: string) => CustomerLedgerStats;
  getCustomerLedgerEntries: (customerId: string) => CustomerLedgerEntry[];
  machineAnalytics: Record<string, MachineEfficiencyStats>;
  systemAlerts: SystemAlert[];

  // Pre-Stock & Opening Inventory Leftover
  addHcbPreStock: (params: {
    machine_id: string;
    hcb_type_id: string;
    quantity: number;
    date?: string;
    notes?: string;
  }) => boolean;
  deleteHcbPreStock: (id: string) => boolean;
  addCementPreStock: (params: {
    machine_id?: string;
    quantity_bags: number;
    date?: string;
    notes?: string;
  }) => boolean;

  // Stock Valuation in Br
  hcbValuationRates: Record<string, number>;
  setHcbValuationRate: (typeId: string, rate: number) => void;
  totalHcbStockValue: number;

  // Dashboard Metrics
  revenueToday: number;
  cashToday: number;
  transferToday: number;
  expenseToday: number;
  purchaseCostToday: number;
  labourToday: number;
  profitToday: number;
  outstandingTotal: number;
  goodBlocksToday: number;
  sevenDayTrend: Array<{
    date: string;
    label: string;
    blocks: number;
    revenue: number;
    expenses: number;
  }>;

  // Backup & Reset
  backupData: () => string;
  restoreData: (jsonStr: string) => boolean;
  resetToDemo: () => void;
  resetDashboardNumbers: () => void;
  clearAllData: () => void;
}

const STORAGE_KEY = "fiseha_mfg_store_v1";

const DataContext = createContext<DataContextType | null>(null);

export function mergeLabourRates(saved: LabourRate[]): LabourRate[] {
  const map = new Map<string, LabourRate>();
  DEFAULT_LABOUR_RATES.forEach((def) => {
    map.set(def.rate_type.toLowerCase().trim(), { ...def });
  });
  if (Array.isArray(saved)) {
    saved.forEach((item) => {
      if (!item || !item.rate_type) return;
      const key = item.rate_type.toLowerCase().trim();
      if (map.has(key)) {
        map.set(key, { ...map.get(key)!, ...item });
      } else {
        map.set(key, item);
      }
    });
  }
  return Array.from(map.values());
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  // Always light mode as requested across the entire application
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark");
    document.body.classList.remove("dark");
    localStorage.removeItem("fiseha_theme");
  }, []);

  const toggleTheme = useCallback(() => {
    // Light mode only - keep no-op for backward compatibility
    setTheme("light");
    const root = document.documentElement;
    root.classList.remove("dark");
    document.body.classList.remove("dark");
  }, []);

  // State slices
  const [company, setCompany] = useState<CompanySettings>(COMPANY_DEFAULTS);
  const [machines, setMachines] = useState<Machine[]>(DEFAULT_MACHINES);
  const [hcbTypes, setHcbTypes] = useState<HcbType[]>(DEFAULT_HCB_TYPES);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [currentCustomerUser, setCurrentCustomerUser] = useState<Customer | null>(() => {
    try {
      const saved = localStorage.getItem("fiseha_active_customer_session");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [currentOwnerUser, setCurrentOwnerUser] = useState<OwnerUser | null>(() => {
    try {
      const saved = localStorage.getItem("fiseha_active_owner_session_v2");
      if (saved) return JSON.parse(saved);
      return null;
    } catch {
      return null;
    }
  });
  const [productions, setProductions] = useState<ProductionRecord[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [payments, setPayments] = useState<CustomerPayment[]>([]);
  const [materialPurchases, setMaterialPurchases] = useState<MaterialPurchase[]>([]);
  const [pumicePurchases, setPumicePurchases] = useState<PumicePurchase[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [cementTransactions, setCementTransactions] = useState<CementTransaction[]>([]);
  const [cementOtherUses, setCementOtherUses] = useState<CementOtherUse[]>([]);
  const [hcbTransactions, setHcbTransactions] = useState<HcbStockTransaction[]>([]);
  const [hcbValuationRates, setHcbValuationRates] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem("fiseha_hcb_valuation_rates");
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      "hcb-20": 34,
      "hcb-15": 30,
      "hcb-10": 26,
      "hcb-hourdis-20": 42,
    };
  });
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [labourRates, setLabourRates] = useState<LabourRate[]>(DEFAULT_LABOUR_RATES);
  const [labourPayments, setLabourPayments] = useState<LabourPayment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Audit log helper (declared first before consumers)
  const addAuditLog = useCallback((action: string, module: string, details: string) => {
    const entry: AuditLogEntry = {
      id: "log-" + Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
      action,
      module,
      details,
      user: "Admin (Fisha B.)",
    };
    setAuditLogs((prev) => [entry, ...prev.slice(0, 199)]);
  }, []);

  // Seed demo data
  const seedDemoData = useCallback(() => {
    const today = todayISO();
    const d = new Date();
    const yesterday = isoDate(new Date(d.getTime() - 86400000));
    const twoDaysAgo = isoDate(new Date(d.getTime() - 86400000 * 2));
    const threeDaysAgo = isoDate(new Date(d.getTime() - 86400000 * 3));

    const initialCustomers: Customer[] = [
      { id: "cust-1", name: "AfroTsion Real Estate", phone: "0922446688", address: "Bole Medhanialem Site 3", account_type: "Corporate", credit_limit: 200000, created_at: threeDaysAgo },
      { id: "cust-2", name: "Teklehaimanot Contractors", phone: "0911223344", address: "Goro Industrial Village", account_type: "Corporate", credit_limit: 150000, created_at: threeDaysAgo },
      { id: "cust-3", name: "Midroc Construction Site 4", phone: "0933557799", address: "Lemikura Ring Road", account_type: "Corporate", credit_limit: 250000, created_at: twoDaysAgo },
      { id: "cust-4", name: "Lemikura Residential Project", phone: "0944668800", address: "Around Goro Silasie", account_type: "Individual", credit_limit: 100000, created_at: yesterday },
    ];

    const initialPurchases: MaterialPurchase[] = [
      {
        id: "mp-1",
        date: threeDaysAgo,
        material_name: "Cement",
        supplier_name: "Dangote Cement Factory",
        quantity: 100,
        unit: "Quintals",
        unit_price: 1150,
        total_price: 115000,
        payment_method: "Transfer",
        unloaded_by_labour: true,
        reference_no: "PUR-001",
        notes: "Direct depot supply (200 bags)",
        created_at: threeDaysAgo,
      },
      {
        id: "mp-2",
        date: twoDaysAgo,
        material_name: "Pumice",
        supplier_name: "Debre Zeit Pumice Quarries",
        quantity: 3,
        unit: "Truck",
        unit_price: 9500,
        total_price: 28500,
        payment_method: "Cash",
        reference_no: "PUR-002",
        notes: "Grade A coarse pumice aggregate",
        created_at: twoDaysAgo,
      },
      {
        id: "mp-3",
        date: yesterday,
        material_name: "Aggregate",
        supplier_name: "Akaki Stone Crusher",
        quantity: 2,
        unit: "Truck",
        unit_price: 12000,
        total_price: 24000,
        payment_method: "Transfer",
        reference_no: "PUR-003",
        notes: "0-1 crushed fine stone",
        created_at: yesterday,
      },
    ];

    const initialCementTx: CementTransaction[] = [
      { id: "ctx-open", date: threeDaysAgo, type: "Opening Stock", quantity_bags: 120, notes: "Inventory carry forward", created_at: threeDaysAgo },
      { id: "ctx-p1", date: threeDaysAgo, type: "Purchase", quantity_bags: 200, ref_id: "mp-1", notes: "100 Quintals purchase", created_at: threeDaysAgo },
    ];

    const initialProd: ProductionRecord[] = [
      {
        id: "prod-1",
        date: twoDaysAgo,
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        cement_bags_used: 25,
        panels_per_cement_bag: 15,
        total_panels: 375,
        blocks_per_panel: 4,
        total_blocks: 1500,
        broken_blocks: 22,
        good_blocks: 1478,
        notes: "Regular run - good compaction",
        created_at: twoDaysAgo,
      },
      {
        id: "prod-2",
        date: yesterday,
        machine_id: "m-1",
        hcb_type_id: "hcb-15",
        cement_bags_used: 20,
        panels_per_cement_bag: 16,
        total_panels: 320,
        blocks_per_panel: 5,
        total_blocks: 1600,
        broken_blocks: 18,
        good_blocks: 1582,
        notes: "Regular mix",
        created_at: yesterday,
      },
      {
        id: "prod-3",
        date: today,
        machine_id: "m-2",
        hcb_type_id: "hcb-20",
        cement_bags_used: 30,
        panels_per_cement_bag: 15,
        total_panels: 450,
        blocks_per_panel: 4,
        total_blocks: 1800,
        broken_blocks: 25,
        good_blocks: 1775,
        notes: "High efficiency batch today",
        created_at: today,
      },
    ];

    // Cement usage for productions
    initialCementTx.push(
      { id: "ctx-prod1", date: twoDaysAgo, type: "Production Usage", quantity_bags: -25, ref_id: "prod-1", notes: "Used for HCB 20", created_at: twoDaysAgo },
      { id: "ctx-prod2", date: yesterday, type: "Production Usage", quantity_bags: -20, ref_id: "prod-2", notes: "Used for HCB 15", created_at: yesterday },
      { id: "ctx-prod3", date: today, type: "Production Usage", quantity_bags: -30, ref_id: "prod-3", notes: "Used for HCB 20", created_at: today }
    );

    // Initial other cement use
    const initialOtherUse: CementOtherUse[] = [
      {
        id: "cou-1",
        date: yesterday,
        quantity_bags: 5,
        purpose: "Maintenance / Foundation",
        responsible_person: "Mekonnen W.",
        notes: "Machine base anchoring and curing pad repair",
        created_at: yesterday,
      },
    ];
    initialCementTx.push({
      id: "ctx-other1",
      date: yesterday,
      type: "Other Usage",
      quantity_bags: -5,
      ref_id: "cou-1",
      notes: "Machine base anchoring",
      created_at: yesterday,
    });

    // Initial HCB stock transactions
    const initialHcbTx: HcbStockTransaction[] = [
      // Opening stocks
      { id: "htx-o1", date: threeDaysAgo, machine_id: "m-1", hcb_type_id: "hcb-20", type: "Opening Stock", quantity: 800, notes: "Yard count", created_at: threeDaysAgo },
      { id: "htx-o2", date: threeDaysAgo, machine_id: "m-1", hcb_type_id: "hcb-15", type: "Opening Stock", quantity: 600, notes: "Yard count", created_at: threeDaysAgo },
      { id: "htx-o3", date: threeDaysAgo, machine_id: "m-2", hcb_type_id: "hcb-20", type: "Opening Stock", quantity: 500, notes: "Yard count", created_at: threeDaysAgo },
      { id: "htx-o4", date: threeDaysAgo, machine_id: "m-2", hcb_type_id: "hcb-10", type: "Opening Stock", quantity: 900, notes: "Yard count", created_at: threeDaysAgo },
      { id: "htx-o5", date: threeDaysAgo, machine_id: "m-1", hcb_type_id: "hcb-24", type: "Opening Stock", quantity: 450, notes: "Yard count", created_at: threeDaysAgo },
      { id: "htx-o6", date: threeDaysAgo, machine_id: "m-2", hcb_type_id: "hcb-24", type: "Opening Stock", quantity: 350, notes: "Yard count", created_at: threeDaysAgo },

      // Production additions
      { id: "htx-p1", date: twoDaysAgo, machine_id: "m-1", hcb_type_id: "hcb-20", type: "Production", quantity: 1478, ref_id: "prod-1", created_at: twoDaysAgo },
      { id: "htx-p2", date: yesterday, machine_id: "m-1", hcb_type_id: "hcb-15", type: "Production", quantity: 1582, ref_id: "prod-2", created_at: yesterday },
      { id: "htx-p3", date: today, machine_id: "m-2", hcb_type_id: "hcb-20", type: "Production", quantity: 1775, ref_id: "prod-3", created_at: today },
    ];

    // Initial Sales
    const initialSales: SaleRecord[] = [
      {
        id: "sale-1",
        invoice_no: "INV-001",
        date: yesterday,
        customer_id: "cust-1",
        customer_name: "AfroTsion Real Estate",
        customer_phone: "0922446688",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        quantity: 1200,
        unit_price: 34,
        total_price: 40800,
        loading_status: "Loaded by Labour",
        site_delivery: true,
        delivery_location: "Bole Medhanialem Site 3",
        notes: "Direct site shipment",
        created_at: yesterday,
      },
      {
        id: "sale-2",
        invoice_no: "INV-002",
        date: today,
        customer_id: "cust-2",
        customer_name: "Teklehaimanot Contractors",
        customer_phone: "0911223344",
        machine_id: "m-1",
        hcb_type_id: "hcb-15",
        quantity: 900,
        unit_price: 28,
        total_price: 25200,
        loading_status: "Loaded by Labour",
        site_delivery: false,
        delivery_location: "Factory Yard Pickup",
        notes: "Cash on delivery",
        created_at: today,
      },
      {
        id: "sale-3",
        invoice_no: "INV-003",
        date: today,
        customer_id: "cust-3",
        customer_name: "Midroc Construction Site 4",
        customer_phone: "0933557799",
        machine_id: "m-2",
        hcb_type_id: "hcb-20",
        quantity: 800,
        unit_price: 34,
        total_price: 27200,
        loading_status: "Not Loaded by Labour",
        site_delivery: false,
        notes: "Partial payment agreed",
        created_at: today,
      },
    ];

    // Deduct stock for sales
    initialHcbTx.push(
      { id: "htx-s1", date: yesterday, machine_id: "m-1", hcb_type_id: "hcb-20", type: "Sale", quantity: -1200, ref_id: "sale-1", created_at: yesterday },
      { id: "htx-s2", date: today, machine_id: "m-1", hcb_type_id: "hcb-15", type: "Sale", quantity: -900, ref_id: "sale-2", created_at: today },
      { id: "htx-s3", date: today, machine_id: "m-2", hcb_type_id: "hcb-20", type: "Sale", quantity: -800, ref_id: "sale-3", created_at: today }
    );

    // Initial payments for sales
    const initialPayments: CustomerPayment[] = [
      { id: "pay-1", sale_id: "sale-1", amount: 30000, method: "Transfer", reference_number: "REC-001", date: yesterday, note: "Initial advance transfer", created_at: yesterday },
      { id: "pay-2", sale_id: "sale-2", amount: 25200, method: "Cash", reference_number: "REC-002", date: today, note: "Fully settled on yard pickup", created_at: today },
      { id: "pay-3", sale_id: "sale-3", amount: 15000, method: "Transfer", reference_number: "REC-003", date: today, note: "55% advance transfer", created_at: today },
    ];

    // Initial expenses
    const initialExpenses: ExpenseRecord[] = [
      {
        id: "exp-1",
        date: yesterday,
        expense_type: "Fuel",
        title: "Diesel for CAT 65kVA Generator",
        price: 4500,
        paid_to: "TotalEnergies Lemikura",
        payment_method: "Cash",
        receipt_no: "TOT-8761",
        notes: "Power outage operation backup",
        created_at: yesterday,
      },
      {
        id: "exp-2",
        date: today,
        expense_type: "Machine Maintenance",
        title: "Hydraulic oil replacement & filter check (M1)",
        price: 3200,
        paid_to: "Mesfin Engineering Services",
        payment_method: "Transfer",
        receipt_no: "MES-0091",
        notes: "Preventative valve inspection",
        created_at: today,
      },
      {
        id: "exp-3",
        date: today,
        expense_type: "Electricity",
        title: "Ethiopian Electric Utility monthly prepaid token",
        price: 5800,
        paid_to: "EEU Lemikura District",
        payment_method: "Transfer",
        receipt_no: "EEU-332991",
        notes: "Factory line 3-phase meter",
        created_at: today,
      },
    ];

    // Initial Labour Payments
    const initialLabour: LabourPayment[] = [
      {
        id: "lp-1",
        date: yesterday,
        worker_name: "Yared & Team (Loading Crew)",
        labour_rate_id: "lr-2",
        labour_rate_type: "HCB Loading (Per Block)",
        quantity_or_units: 1200,
        unit_rate: 1.2,
        total_amount: 1440,
        payment_method: "Cash",
        voucher_no: "VCH-089",
        notes: "Loaded 1200 blocks for AfroTsion truck",
        created_at: yesterday,
      },
      {
        id: "lp-2",
        date: today,
        worker_name: "Alemayehu T. (M1 Operator)",
        labour_rate_id: "lr-4",
        labour_rate_type: "Machine Operator (Weekly)",
        quantity_or_units: 1,
        unit_rate: 2800,
        total_amount: 2800,
        payment_method: "Transfer",
        voucher_no: "VCH-090",
        notes: "Weekly technician payroll",
        created_at: today,
      },
    ];

    const initialLogs: AuditLogEntry[] = [
      { id: "l-1", timestamp: today + "T08:30:00.000Z", action: "Record Production", module: "Production", details: "M2 produced 1,775 good blocks (HCB 20)", user: "Admin (Fisha B.)" },
      { id: "l-2", timestamp: today + "T09:15:00.000Z", action: "Create Sale", module: "Sales", details: "INV-003 to Midroc Construction: 800 blocks", user: "Admin (Fisha B.)" },
      { id: "l-3", timestamp: today + "T10:00:00.000Z", action: "Record Payment", module: "Sales", details: "Received ETB 15,000 for INV-003 via Transfer", user: "Admin (Fisha B.)" },
    ];

    const initialOrders: CustomerOrder[] = [
      {
        id: "ord-101",
        order_number: "ORD-001",
        customer_id: "cust-3",
        customer_name: "Midroc Construction Site 4",
        customer_phone: "0933557799",
        customer_account_type: "Corporate",
        hcb_type_id: "hcb-20",
        quantity: 2500,
        delivery_location: "Lemikura Ring Road Project Site",
        loading_status: "Loaded by Labour",
        customer_notes: "Require 2,500 HCB 20 standard blocks. Needs morning delivery.",
        status: "pending_quote",
        created_at: today,
      },
      {
        id: "ord-102",
        order_number: "ORD-002",
        customer_id: "cust-2",
        customer_name: "Teklehaimanot Contractors",
        customer_phone: "0911223344",
        customer_account_type: "Corporate",
        hcb_type_id: "hcb-15",
        quantity: 1200,
        delivery_location: "Goro Industrial Village Site B",
        loading_status: "Loaded by Labour",
        customer_notes: "Partition wall construction blocks.",
        unit_price: 28,
        delivery_fee: 1800,
        total_price: 1200 * 28 + 1800,
        price_set_by: "Owner (Fiseha Birhane)",
        price_set_at: today,
        owner_notes: "Discounted corporate rate applied @ 28 ETB/block. Site delivery arranged.",
        status: "price_set",
        created_at: yesterday,
      },
      {
        id: "ord-103",
        order_number: "ORD-003",
        customer_id: "cust-1",
        customer_name: "AfroTsion Real Estate",
        customer_phone: "0922446688",
        customer_account_type: "Corporate",
        hcb_type_id: "hcb-20",
        quantity: 1500,
        delivery_location: "Factory Yard Collection",
        loading_status: "Loaded by Labour",
        customer_notes: "Customer dispatching own Sino truck to plant yard.",
        unit_price: 34,
        delivery_fee: 0,
        total_price: 1500 * 34,
        price_set_by: "Owner (Fiseha Birhane)",
        price_set_at: yesterday,
        owner_notes: "Standard HCB 20 rate. Labour loading ready at yard.",
        status: "confirmed",
        confirmed_at: today,
        sale_invoice_no: "INV-001",
        created_at: twoDaysAgo,
      },
      {
        id: "ord-104",
        order_number: "ORD-004",
        customer_id: "cust-3",
        customer_name: "Midroc Mega Commercial Complex",
        customer_phone: "0933557799",
        customer_account_type: "Corporate",
        hcb_type_id: "hcb-20",
        quantity: 10000,
        dispatched_quantity: 2400,
        dispatches: [
          {
            id: "disp-104-1",
            order_id: "ord-104",
            order_number: "ORD-004",
            trip_number: 1,
            date: twoDaysAgo,
            machine_id: "m-1",
            quantity: 1200,
            truck_plate: "AA 3-84729",
            driver_name: "Tadesse M.",
            loading_status: "Loaded by Labour",
            site_delivery: true,
            delivery_location: "Bole Medhanialem Project Site",
            sale_invoice_no: "DSP-004-1",
            notes: "Trip #1 - Morning load",
            created_at: twoDaysAgo,
          },
          {
            id: "disp-104-2",
            order_id: "ord-104",
            order_number: "ORD-004",
            trip_number: 2,
            date: yesterday,
            machine_id: "m-2",
            quantity: 1200,
            truck_plate: "AA 3-92144",
            driver_name: "Bekele K.",
            loading_status: "Loaded by Labour",
            site_delivery: true,
            delivery_location: "Bole Medhanialem Project Site",
            sale_invoice_no: "DSP-004-2",
            notes: "Trip #2 - Afternoon load",
            created_at: yesterday,
          },
        ],
        delivery_location: "Bole Medhanialem Project Site",
        loading_status: "Loaded by Labour",
        customer_notes: "Contract for 10,000 blocks (HCB 20). Partial dispatches over 2 weeks.",
        unit_price: 34,
        delivery_fee: 15000,
        total_price: 10000 * 34 + 15000,
        price_set_by: "Owner (Fiseha Birhane)",
        price_set_at: threeDaysAgo,
        owner_notes: "Quoted wholesale rate @ 34 ETB/block. Multi-day haulage agreed.",
        status: "partially_dispatched",
        confirmed_at: twoDaysAgo,
        created_at: threeDaysAgo,
      },
    ];

    setCompany(COMPANY_DEFAULTS);
    setMachines(DEFAULT_MACHINES);
    setHcbTypes(DEFAULT_HCB_TYPES);
    setCustomers(initialCustomers);
    setOrders(initialOrders);
    setMaterialPurchases(initialPurchases);
    setCementTransactions(initialCementTx);
    setProductions(initialProd);
    setCementOtherUses(initialOtherUse);
    setHcbTransactions(initialHcbTx);
    setSales(initialSales);
    setPayments(initialPayments);
    setExpenses(initialExpenses);
    setLabourRates(DEFAULT_LABOUR_RATES);
    setLabourPayments(initialLabour);
    setAuditLogs(initialLogs);

    notifySuccess("Demo database initialized with authentic manufacturing records.");
  }, []);

  // Track whether initial database load has completed
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const isLoadedRef = useRef(false);
  const latestDataRef = useRef<any>(null);

  const applyLoadedPayload = useCallback((parsed: any) => {
    if (!parsed || typeof parsed !== "object") return;
    if (parsed.company) {
      const comp = parsed.company;
      const lower = (comp.company_name || "").toLowerCase();
      if (!comp.company_name || lower.includes("fiseha") || lower.includes("fiseha hcb") || lower.includes("fiseha block")) {
        comp.company_name = "Fiseha Birhane";
        comp.app_name = "FISEHA BIRHANE";
        comp.subtitle = "";
      }
      if (comp.company_name_am === undefined) {
        comp.company_name_am = COMPANY_DEFAULTS.company_name_am;
      }
      if (comp.tin === undefined) {
        comp.tin = "";
      }
      setCompany(comp);
    }
    if (Array.isArray(parsed.machines) && parsed.machines.length > 0) setMachines(parsed.machines);
    if (Array.isArray(parsed.hcbTypes) && parsed.hcbTypes.length > 0) {
      const defaultMap = new Map(DEFAULT_HCB_TYPES.map((d) => [d.id, d]));
      const filtered: HcbType[] = (parsed.hcbTypes as HcbType[])
        .filter((t) => t.id !== "hcb-hourdis-24")
        .map((t) => {
          const def = defaultMap.get(t.id);
          const normalizedDesc = normalizeLegacyHcbDescription(t.code, t.description);
          const finalDesc = normalizedDesc || def?.description || t.description;
          const panelsPerBag = t.panels_per_cement_bag ?? def?.panels_per_cement_bag ?? 15;
          return {
            ...t,
            description: finalDesc,
            panels_per_cement_bag: panelsPerBag,
          };
        });
      const ids = new Set(filtered.map((t) => t.id));
      DEFAULT_HCB_TYPES.forEach((def) => {
        if (!ids.has(def.id)) {
          filtered.push(def);
        }
      });
      setHcbTypes(filtered);
    }
    // Deduplicate & canonicalize case-variant customers, suppliers, and pumice vendors on load
    const rawCustomers: Customer[] = Array.isArray(parsed.customers) ? parsed.customers : [];
    const rawOrders: CustomerOrder[] = Array.isArray(parsed.orders) ? parsed.orders : [];
    const rawSales: SaleRecord[] = Array.isArray(parsed.sales) ? parsed.sales : [];
    const rawMatPurchases: MaterialPurchase[] = Array.isArray(parsed.materialPurchases) ? parsed.materialPurchases : [];
    const rawPumicePurchases: PumicePurchase[] = Array.isArray(parsed.pumicePurchases) ? parsed.pumicePurchases : [];
    const rawSupPayments: SupplierPayment[] = Array.isArray(parsed.supplierPayments) ? parsed.supplierPayments : [];

    // 1. Merge case-duplicate Customers (e.g. "abebe" + "ABEBE")
    const custMap = new Map<string, Customer>();
    const custIdRemap = new Map<string, string>();
    for (const c of rawCustomers) {
      const cleanName = normalizeEntityName(c?.name);
      const key = cleanName.toLowerCase();
      if (!key) continue;
      const existing = custMap.get(key);
      if (!existing) {
        custMap.set(key, { ...c, name: cleanName });
        custIdRemap.set(c.id, c.id);
      } else {
        custIdRemap.set(c.id, existing.id);
        existing.name = chooseBetterDisplayCase(existing.name, cleanName);
        if (!existing.phone && c.phone?.trim()) existing.phone = c.phone.trim();
        if (!existing.tin && c.tin?.trim()) existing.tin = c.tin.trim();
        if (!existing.address && c.address?.trim()) existing.address = c.address.trim();
        if (!existing.truck_plate && c.truck_plate?.trim()) existing.truck_plate = c.truck_plate.trim().toUpperCase();
        if (!existing.driver_name && c.driver_name?.trim()) existing.driver_name = normalizeEntityName(c.driver_name);
        if (!existing.credit_limit && c.credit_limit) existing.credit_limit = c.credit_limit;
      }
    }
    const dedupedCustomers = Array.from(custMap.values());
    const custByKey = new Map<string, Customer>(dedupedCustomers.map((c) => [normalizeEntityKey(c.name), c]));
    const custById = new Map<string, Customer>(dedupedCustomers.map((c) => [c.id, c]));

    const parseItemsArray = <T,>(val: unknown): T[] | undefined => {
      if (Array.isArray(val)) return val as T[];
      if (typeof val === "string" && val.trim().startsWith("[")) {
        try {
          const arr = JSON.parse(val);
          return Array.isArray(arr) ? (arr as T[]) : undefined;
        } catch {
          return undefined;
        }
      }
      return undefined;
    };

    const normalizedOrders = rawOrders.map((o) => {
      const remappedId = o.customer_id ? custIdRemap.get(o.customer_id) || o.customer_id : undefined;
      const matchedCust =
        (remappedId ? custById.get(remappedId) : undefined) ||
        custByKey.get(normalizeEntityKey(o.customer_name));
      const parsedItems = parseItemsArray<CustomerOrderItem>((o as any).items ?? (o as any).items_json);
      const parsedDispatches = Array.isArray(o.dispatches)
        ? sortDispatchesAsc(
            o.dispatches.map((d) => {
              const dItems = parseItemsArray<OrderDispatchItem>((d as any).items ?? (d as any).items_json);
              return dItems ? { ...d, items: dItems } : d;
            })
          )
        : o.dispatches;
      return {
        ...o,
        items: parsedItems && parsedItems.length > 0 ? parsedItems : undefined,
        dispatches: parsedDispatches,
        customer_id: matchedCust ? matchedCust.id : o.customer_id,
        customer_name: matchedCust ? matchedCust.name : normalizeEntityName(o.customer_name),
      };
    });

    const normalizedSales = rawSales.map((s) => {
      const remappedId = s.customer_id ? custIdRemap.get(s.customer_id) || s.customer_id : undefined;
      const matchedCust =
        (remappedId ? custById.get(remappedId) : undefined) ||
        custByKey.get(normalizeEntityKey(s.customer_name));
      const parsedItems = parseItemsArray<SaleItem>((s as any).items ?? (s as any).items_json);
      return {
        ...s,
        items: parsedItems && parsedItems.length > 0 ? parsedItems : undefined,
        customer_id: matchedCust ? matchedCust.id : s.customer_id,
        customer_name: matchedCust ? matchedCust.name : normalizeEntityName(s.customer_name),
      };
    });

    // 2. Canonicalize Material Suppliers across purchases & supplierPayments
    const supplierDisplayMap = new Map<string, string>();
    for (const mp of rawMatPurchases) {
      const clean = normalizeEntityName(mp.supplier_name);
      const key = clean.toLowerCase();
      if (!key) continue;
      supplierDisplayMap.set(key, chooseBetterDisplayCase(supplierDisplayMap.get(key), clean));
    }
    const normalizedMatPurchases = rawMatPurchases.map((mp) => {
      const key = normalizeEntityKey(mp.supplier_name);
      const canon = key ? supplierDisplayMap.get(key) || normalizeEntityName(mp.supplier_name) : mp.supplier_name;
      return canon !== mp.supplier_name ? { ...mp, supplier_name: canon } : mp;
    });

    // 3. Canonicalize Pumice Owners / Drivers / Places
    const pumiceOwnerMap = new Map<string, string>();
    const pumiceDriverMap = new Map<string, string>();
    const pumicePlaceMap = new Map<string, string>();
    for (const pp of rawPumicePurchases) {
      const ow = normalizeEntityName(pp.owner_name);
      if (ow) pumiceOwnerMap.set(ow.toLowerCase(), chooseBetterDisplayCase(pumiceOwnerMap.get(ow.toLowerCase()), ow));
      const dr = normalizeEntityName(pp.supplier_driver_name);
      if (dr) pumiceDriverMap.set(dr.toLowerCase(), chooseBetterDisplayCase(pumiceDriverMap.get(dr.toLowerCase()), dr));
      const pl = normalizeEntityName(pp.material_place);
      if (pl) pumicePlaceMap.set(pl.toLowerCase(), chooseBetterDisplayCase(pumicePlaceMap.get(pl.toLowerCase()), pl));
    }
    const normalizedPumicePurchases = rawPumicePurchases.map((pp) => ({
      ...pp,
      owner_name: pp.owner_name ? pumiceOwnerMap.get(normalizeEntityKey(pp.owner_name)) || normalizeEntityName(pp.owner_name) : "",
      supplier_driver_name: pp.supplier_driver_name
        ? pumiceDriverMap.get(normalizeEntityKey(pp.supplier_driver_name)) || normalizeEntityName(pp.supplier_driver_name)
        : "",
      material_place: pp.material_place
        ? pumicePlaceMap.get(normalizeEntityKey(pp.material_place)) || normalizeEntityName(pp.material_place)
        : "",
    }));

    const normalizedSupPayments = rawSupPayments.map((sp) => {
      const key = normalizeEntityKey(sp.supplier_name);
      const canon =
        supplierDisplayMap.get(key) ||
        pumiceOwnerMap.get(key) ||
        pumiceDriverMap.get(key) ||
        normalizeEntityName(sp.supplier_name);
      return canon && canon !== sp.supplier_name ? { ...sp, supplier_name: canon } : sp;
    });

    if (Array.isArray(parsed.customers)) setCustomers(dedupedCustomers);
    if (Array.isArray(parsed.orders)) setOrders(normalizedOrders);
    if (Array.isArray(parsed.productions)) setProductions(parsed.productions);
    if (Array.isArray(parsed.sales)) setSales(normalizedSales);
    if (Array.isArray(parsed.payments)) setPayments(parsed.payments);
    if (Array.isArray(parsed.materialPurchases)) setMaterialPurchases(normalizedMatPurchases);
    if (Array.isArray(parsed.pumicePurchases)) setPumicePurchases(normalizedPumicePurchases);
    if (Array.isArray(parsed.supplierPayments)) setSupplierPayments(normalizedSupPayments);
    if (Array.isArray(parsed.cementTransactions)) setCementTransactions(parsed.cementTransactions);
    if (Array.isArray(parsed.cementOtherUses)) setCementOtherUses(parsed.cementOtherUses);
    if (Array.isArray(parsed.hcbTransactions)) setHcbTransactions(parsed.hcbTransactions);
    if (parsed.hcbValuationRates) setHcbValuationRates(parsed.hcbValuationRates);
    if (Array.isArray(parsed.expenses)) setExpenses(parsed.expenses);
    if (Array.isArray(parsed.labourRates)) setLabourRates(mergeLabourRates(parsed.labourRates));
    if (Array.isArray(parsed.labourPayments)) setLabourPayments(parsed.labourPayments);
    if (Array.isArray(parsed.auditLogs)) setAuditLogs(parsed.auditLogs);
  }, []);

  // Load from SQLite (WebView2 desktop host) or browser localStorage on mount
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      try {
        let loadedFromDesktop = false;

        if (desktopBridge.isDesktop()) {
          const res = await desktopBridge.getAllData();
          if (res.success && res.data) {
            const dbData = res.data;
            hydrateDraftsAndKvFromDesktop(dbData);
            const hasSqliteRecords =
              Boolean(dbData.company) ||
              (Array.isArray(dbData.sales) && dbData.sales.length > 0) ||
              (Array.isArray(dbData.orders) && dbData.orders.length > 0) ||
              (Array.isArray(dbData.productions) && dbData.productions.length > 0) ||
              (Array.isArray(dbData.customers) && dbData.customers.length > 0) ||
              (Array.isArray(dbData.machines) && dbData.machines.length > 0);

            if (hasSqliteRecords) {
              // Recover multi-item line arrays from localStorage cache if an older desktop SQLite schema dropped them
              try {
                const rawLocal = localStorage.getItem(STORAGE_KEY);
                if (rawLocal) {
                  const localParsed = JSON.parse(rawLocal);
                  if (Array.isArray(dbData.orders) && Array.isArray(localParsed?.orders)) {
                    const localOrderMap = new Map<string, any>(localParsed.orders.map((lo: any) => [lo.id, lo]));
                    dbData.orders = dbData.orders.map((ord: any) => {
                      if ((!Array.isArray(ord.items) || ord.items.length === 0) && localOrderMap.has(ord.id)) {
                        const localOrd = localOrderMap.get(ord.id);
                        if (Array.isArray(localOrd?.items) && localOrd.items.length > 0) {
                          const localQtySum = localOrd.items.reduce((sum: number, it: any) => sum + (Number(it.quantity) || 0), 0);
                          if (localQtySum === Number(ord.quantity)) {
                            return { ...ord, items: localOrd.items };
                          }
                        }
                      }
                      return ord;
                    });
                  }
                  if (Array.isArray(dbData.sales) && Array.isArray(localParsed?.sales)) {
                    const localSaleMap = new Map<string, any>(localParsed.sales.map((ls: any) => [ls.id, ls]));
                    dbData.sales = dbData.sales.map((s: any) => {
                      if ((!Array.isArray(s.items) || s.items.length === 0) && localSaleMap.has(s.id)) {
                        const localSale = localSaleMap.get(s.id);
                        if (Array.isArray(localSale?.items) && localSale.items.length > 0) {
                          const localQtySum = localSale.items.reduce((sum: number, it: any) => sum + (Number(it.quantity) || 0), 0);
                          if (localQtySum === Number(s.quantity)) {
                            return { ...s, items: localSale.items };
                          }
                        }
                      }
                      return s;
                    });
                  }
                }
              } catch {
                // Ignore localStorage recovery parse error
              }
              if (isMounted) applyLoadedPayload(dbData);
              loadedFromDesktop = true;
            }
          }
        }

        if (!loadedFromDesktop) {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (isMounted) applyLoadedPayload(parsed);

            // If running on Windows desktop with an empty SQLite DB, auto-migrate existing browser snapshot
            if (desktopBridge.isDesktop()) {
              desktopBridge.saveAllData(parsed).catch(() => {});
            }
          }
        }
      } catch (err) {
        console.error("Failed to load factory database:", err);
      } finally {
        if (isMounted) {
          isLoadedRef.current = true;
          setIsDataLoaded(true);
        }
      }
    }

    loadData();

    return () => {
      isMounted = false;
    };
  }, [applyLoadedPayload]);

  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Debounced auto-save to SQLite (Desktop) & LocalStorage (Fallback/Cache)
  useEffect(() => {
    // CRITICAL: NEVER persist until initial database loading has completed!
    if (!isDataLoaded || !isLoadedRef.current) {
      return;
    }

    const dataToSave = {
      company,
      machines,
      hcbTypes,
      customers,
      orders,
      productions,
      sales,
      payments,
      materialPurchases,
      pumicePurchases,
      supplierPayments,
      cementTransactions,
      cementOtherUses,
      hcbTransactions,
      hcbValuationRates,
      expenses,
      labourRates,
      labourPayments,
      auditLogs,
    };

    latestDataRef.current = dataToSave;

    // Clear previous pending debounced save
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    // Short debounce (200ms) for fast crash-safe persistence without freezing UI during typing
    saveTimeoutRef.current = setTimeout(() => {
      saveTimeoutRef.current = null;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
      } catch (e) {
        console.error("Failed to save to localStorage", e);
      }
      if (desktopBridge.isDesktop()) {
        desktopBridge.saveAllData(dataToSave).catch((err) => {
          console.error("Failed to save to SQLite via desktopBridge:", err);
        });
      }
    }, 200);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [
    isDataLoaded,
    company,
    machines,
    hcbTypes,
    customers,
    orders,
    productions,
    sales,
    payments,
    materialPurchases,
    pumicePurchases,
    supplierPayments,
    cementTransactions,
    cementOtherUses,
    hcbTransactions,
    hcbValuationRates,
    expenses,
    labourRates,
    labourPayments,
    auditLogs,
  ]);

  // Flush latest changes before window unloads, hides, or enters background
  useEffect(() => {
    const flushLatest = () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
        if (isLoadedRef.current && latestDataRef.current) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(latestDataRef.current));
          } catch (e) {
            console.error("Failed to flush to localStorage on unload", e);
          }
          if (desktopBridge.isDesktop()) {
            desktopBridge.saveAllData(latestDataRef.current).catch(() => {});
          }
        }
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushLatest();
      }
    };
    window.addEventListener("beforeunload", flushLatest);
    window.addEventListener("pagehide", flushLatest);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", flushLatest);
      window.removeEventListener("pagehide", flushLatest);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const persistItem = useCallback((collectionName: string, _id: string, data: object) => {
    if (desktopBridge.isDesktop()) {
      desktopBridge.saveEntity(collectionName, data as Record<string, unknown>).catch(() => {});
    }
  }, []);
  const removeItem = useCallback((collectionName: string, id: string) => {
    if (desktopBridge.isDesktop()) {
      desktopBridge.deleteEntity(collectionName, id).catch(() => {});
    }
  }, []);

  // FAST INDEXED LOOKUP MAPS FOR O(1) LOOKUPS (Major performance boost on large datasets)
  const paymentsBySaleMap = useMemo(() => {
    const map = new Map<string, CustomerPayment[]>();
    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      if (!p.sale_id) continue;
      const list = map.get(p.sale_id);
      if (list) {
        list.push(p);
      } else {
        map.set(p.sale_id, [p]);
      }
    }
    return map;
  }, [payments]);

  const salesByCustomerMap = useMemo(() => {
    const byId = new Map<string, SaleRecord[]>();
    const byName = new Map<string, SaleRecord[]>();
    for (let i = 0; i < sales.length; i++) {
      const s = sales[i];
      if (s.customer_id) {
        const list = byId.get(s.customer_id);
        if (list) list.push(s);
        else byId.set(s.customer_id, [s]);
      }
      if (s.customer_name) {
        const key = normalizeEntityKey(s.customer_name);
        const list = byName.get(key);
        if (list) list.push(s);
        else byName.set(key, [s]);
      }
    }
    return { byId, byName };
  }, [sales]);

  // DERIVED VALUES:
  // 1. Cement stock separated dynamically per machine (M1, M2, M3, etc. - no "Other")
  const cementStockByMachine = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    machines.forEach((m) => {
      map[m.id] = 0;
    });
    const fallbackMachineId = machines[0]?.id || "m-1";
    cementTransactions.forEach((t) => {
      const qty = Number(t.quantity_bags) || 0;
      const targetId = t.machine_id && map[t.machine_id] !== undefined ? t.machine_id : fallbackMachineId;
      map[targetId] = (map[targetId] || 0) + qty;
    });
    return map;
  }, [cementTransactions, machines]);

  const cementStockByLocation = useMemo(() => {
    const m1 = cementStockByMachine["m-1"] || 0;
    const m2 = cementStockByMachine["m-2"] || 0;
    const total = Object.values(cementStockByMachine).reduce((acc, v) => acc + v, 0);
    return { m1, m2, other: 0, total };
  }, [cementStockByMachine]);

  const cementStockBags = cementStockByLocation.total;

  const getCementStock = useCallback(
    (locationId?: string): number => {
      if (!locationId || locationId === "all") return cementStockByLocation.total;
      return cementStockByMachine[locationId] || 0;
    },
    [cementStockByLocation.total, cementStockByMachine]
  );

  const cementStatus = useMemo<"normal" | "low" | "critical" | "out">(() => {
    const low = company.cement_low_threshold || 50;
    const crit = company.cement_critical_threshold || 8;
    if (cementStockBags <= 0) return "out";
    if (cementStockBags <= crit) return "critical";
    if (cementStockBags <= low) return "low";
    return "normal";
  }, [cementStockBags, company.cement_low_threshold, company.cement_critical_threshold]);

  // 2. HCB Stock Matrix: key = `${machine_id}|${hcb_type_id}`
  const hcbStockMatrix = useMemo<Record<string, number>>(() => {
    const matrix: Record<string, number> = {};
    hcbTransactions.forEach((tx) => {
      const key = `${tx.machine_id}|${tx.hcb_type_id}`;
      matrix[key] = (matrix[key] || 0) + (Number(tx.quantity) || 0);
    });
    return matrix;
  }, [hcbTransactions]);

  const getHcbStock = useCallback(
    (machineId?: string, hcbTypeId?: string): number => {
      if (machineId && hcbTypeId) {
        return hcbStockMatrix[`${machineId}|${hcbTypeId}`] || 0;
      }
      if (hcbTypeId && !machineId) {
        let total = 0;
        machines.forEach((m) => {
          total += hcbStockMatrix[`${m.id}|${hcbTypeId}`] || 0;
        });
        return total;
      }
      if (machineId && !hcbTypeId) {
        let total = 0;
        hcbTypes.forEach((t) => {
          total += hcbStockMatrix[`${machineId}|${t.id}`] || 0;
        });
        return total;
      }
      // Total all HCB
      return Object.values(hcbStockMatrix).reduce((acc, val) => acc + val, 0);
    },
    [hcbStockMatrix, machines, hcbTypes]
  );

  // 3. Sale Payment status & balances (Optimized with O(1) payments map lookup)
  const getSalePaymentSummary = useCallback(
    (saleId: string) => {
      const sale = sales.find((s) => s.id === saleId);
      const total = sale?.total_price || 0;
      const salePayments = paymentsBySaleMap.get(saleId) || [];
      const paid = salePayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
      const balance = Math.max(0, total - paid);
      let status: "Paid" | "Partial" | "Unpaid" = "Unpaid";
      if (balance <= 0.01 && total > 0) {
        status = "Paid";
      } else if (paid > 0.01) {
        status = "Partial";
      }
      return { paid, balance, status };
    },
    [sales, paymentsBySaleMap]
  );

  // 4. Customer aggregates & Full Ledger Entries (Optimized with indexed lookups)
  const getCustomerStats = useCallback(
    (customerId: string): CustomerLedgerStats => {
      const cust = customers.find((c) => c.id === customerId);
      const byIdSales = salesByCustomerMap.byId.get(customerId) || [];
      const byNameSales = cust?.name ? (salesByCustomerMap.byName.get(normalizeEntityKey(cust.name)) || []) : [];

      let customerSales: SaleRecord[];
      if (byIdSales.length > 0 && byNameSales.length > 0) {
        const seen = new Set<string>();
        customerSales = [];
        for (let i = 0; i < byIdSales.length; i++) {
          seen.add(byIdSales[i].id);
          customerSales.push(byIdSales[i]);
        }
        for (let i = 0; i < byNameSales.length; i++) {
          if (!seen.has(byNameSales[i].id)) customerSales.push(byNameSales[i]);
        }
      } else {
        customerSales = byIdSales.length > 0 ? byIdSales : byNameSales;
      }

      const totalPurchases = customerSales.reduce((acc, s) => acc + (Number(s.total_price) || 0), 0);
      const totalBlocksPurchased = customerSales.reduce((acc, s) => acc + (Number(s.quantity) || 0), 0);
      let totalPaid = 0;
      let paymentsCount = 0;
      let lastTransactionDate: string | undefined;

      customerSales.forEach((s) => {
        if (!lastTransactionDate || s.date > lastTransactionDate) {
          lastTransactionDate = s.date;
        }
        const salePayments = paymentsBySaleMap.get(s.id) || [];
        paymentsCount += salePayments.length;
        salePayments.forEach((p) => {
          totalPaid += Number(p.amount) || 0;
          if (!lastTransactionDate || p.date > lastTransactionDate) {
            lastTransactionDate = p.date;
          }
        });
      });

      const balance = Math.max(0, totalPurchases - totalPaid);
      const creditLimit = Number(cust?.credit_limit) || 0;
      const availableCredit = creditLimit > 0 ? Math.max(0, creditLimit - balance) : 0;
      const creditUtilizationPct =
        creditLimit > 0 ? Math.min(999, Number(((balance / creditLimit) * 100).toFixed(1))) : 0;
      const isOverCreditLimit = creditLimit > 0 && balance > creditLimit;

      return {
        totalPurchases,
        totalPaid,
        balance,
        salesCount: customerSales.length,
        paymentsCount,
        totalBlocksPurchased,
        creditLimit,
        availableCredit,
        creditUtilizationPct,
        isOverCreditLimit,
        lastTransactionDate,
      };
    },
    [salesByCustomerMap, paymentsBySaleMap, customers]
  );

  const getCustomerLedgerEntries = useCallback(
    (customerId: string): CustomerLedgerEntry[] => {
      const cust = customers.find((c) => c.id === customerId);
      const byIdSales = salesByCustomerMap.byId.get(customerId) || [];
      const byNameSales = cust?.name ? (salesByCustomerMap.byName.get(normalizeEntityKey(cust.name)) || []) : [];

      let customerSales: SaleRecord[];
      if (byIdSales.length > 0 && byNameSales.length > 0) {
        const seen = new Set<string>();
        customerSales = [];
        for (let i = 0; i < byIdSales.length; i++) {
          seen.add(byIdSales[i].id);
          customerSales.push(byIdSales[i]);
        }
        for (let i = 0; i < byNameSales.length; i++) {
          if (!seen.has(byNameSales[i].id)) customerSales.push(byNameSales[i]);
        }
      } else {
        customerSales = byIdSales.length > 0 ? byIdSales : byNameSales;
      }

      const rawEvents: Omit<CustomerLedgerEntry, "runningBalance">[] = [];

      customerSales.forEach((s) => {
        const hcb = hcbTypes.find((t) => t.id === s.hcb_type_id);
        const machine = machines.find((m) => m.id === s.machine_id);
        const isDepositOnly = s.quantity === 0 && s.total_price === 0;

        if (!isDepositOnly) {
          const itemSummary =
            s.items && s.items.length > 1
              ? s.items
                  .map((it) => {
                    const itHcb = hcbTypes.find((t) => t.id === it.hcb_type_id);
                    return `${it.quantity.toLocaleString()}×${itHcb?.code || "HCB"} @ ${it.unit_price}`;
                  })
                  .join(" + ")
              : `${s.quantity.toLocaleString()} pcs × ${hcb?.code || "HCB"} @ ${s.unit_price} ETB`;

          rawEvents.push({
            id: `inv-${s.id}`,
            date: s.date,
            created_at: s.created_at || s.date,
            type: "invoice",
            reference: s.invoice_no,
            description: `${itemSummary} (${machine?.code || s.machine_id})`,
            debit: Number(s.total_price) || 0,
            credit: 0,
            sale_id: s.id,
            invoice_no: s.invoice_no,
          });
        }

        const salePayments = paymentsBySaleMap.get(s.id) || [];
        salePayments.forEach((p) => {
          rawEvents.push({
            id: `pay-${p.id}`,
            date: p.date,
            created_at: p.created_at || p.date,
            type: "payment",
            reference: p.reference_number || `RCPT-${p.id.slice(-4).toUpperCase()}`,
            description: `${p.note || `Payment against Invoice ${s.invoice_no}`} (${p.method})`,
            debit: 0,
            credit: Number(p.amount) || 0,
            method: p.method,
            sale_id: s.id,
            invoice_no: s.invoice_no,
          });
        });
      });

      // Sort chronologically by date, then created_at (invoices before payments on same timestamp)
      rawEvents.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.created_at !== b.created_at) return a.created_at.localeCompare(b.created_at);
        if (a.type !== b.type) return a.type === "invoice" ? -1 : 1;
        return 0;
      });

      let running = 0;
      return rawEvents.map((ev) => {
        running = running + ev.debit - ev.credit;
        return {
          ...ev,
          runningBalance: Math.max(0, running),
        };
      });
    },
    [customers, salesByCustomerMap, paymentsBySaleMap, hcbTypes, machines]
  );

  // 4b. Machine Efficiency & Cost-Per-Block Analytics
  const machineAnalytics = useMemo<Record<string, MachineEfficiencyStats>>(() => {
    // Derive average cement cost per bag from recorded Cement purchases (fallback 1,100 ETB/bag)
    const cementPurchases = materialPurchases.filter((m) => m.material_name === "Cement");
    let totalCementSpend = 0;
    let totalCementBagsBought = 0;
    cementPurchases.forEach((cp) => {
      const bags = cp.unit === "Quintals" ? quintalToBags(Number(cp.quantity) || 0) : (Number(cp.quantity) || 0);
      totalCementBagsBought += bags;
      totalCementSpend += Number(cp.total_price) || 0;
    });
    const cementCostPerBag = totalCementBagsBought > 0 ? totalCementSpend / totalCementBagsBought : 1100;

    // Panel production piece rate
    const panelRateObj = labourRates.find((r) => r.rate_type === "Produce Panel (Per Panel)");
    const panelRate = panelRateObj ? Number(panelRateObj.rate_amount) || 8 : 8;

    const avgSellingPrice =
      sales.length > 0
        ? sales.reduce((acc, s) => acc + (Number(s.unit_price) || 34), 0) / sales.length
        : hcbTypes[0]?.default_price || 34;

    const result: Record<string, MachineEfficiencyStats> = {};
    machines.forEach((m) => {
      const mProds = productions.filter((p) => p.machine_id === m.id);
      const totalRuns = mProds.length;
      const totalPanels = mProds.reduce((acc, p) => acc + (Number(p.total_panels) || 0), 0);
      const totalPressedBlocks = mProds.reduce((acc, p) => acc + (Number(p.total_blocks) || 0), 0);
      const totalGoodBlocks = mProds.reduce((acc, p) => acc + (Number(p.good_blocks) || 0), 0);
      const totalBrokenBlocks = mProds.reduce((acc, p) => acc + (Number(p.broken_blocks) || 0), 0);
      const cementBagsUsed = mProds.reduce((acc, p) => acc + (Number(p.cement_bags_used) || 0), 0);

      const breakageRatePct =
        totalPressedBlocks > 0 ? Number(((totalBrokenBlocks / totalPressedBlocks) * 100).toFixed(1)) : 0;
      const avgBlocksPerBag =
        cementBagsUsed > 0 ? Number((totalGoodBlocks / cementBagsUsed).toFixed(1)) : 36;

      const cementCostPerBlock =
        avgBlocksPerBag > 0 ? Number((cementCostPerBag / avgBlocksPerBag).toFixed(2)) : Number((cementCostPerBag / 36).toFixed(2));

      // Labour cost per block: panel pressing rate / 4 blocks per panel + operator & mixer weekly allocation
      const weeklyOpCost = (Number(m.machine_operator_rate) || 2800) + (Number(m.mixer_operator_rate) || 2500);
      const operatorPerBlock = totalGoodBlocks > 0 ? weeklyOpCost / Math.max(totalGoodBlocks, 2500) : weeklyOpCost / 5000;
      const labourCostPerBlock = Number(((panelRate / 4) + operatorPerBlock).toFixed(2));
      const totalCostPerBlock = Number((cementCostPerBlock + labourCostPerBlock).toFixed(2));
      const estimatedMarginPerBlock = Number((avgSellingPrice - totalCostPerBlock).toFixed(2));

      result[m.id] = {
        machine_id: m.id,
        machine_code: m.code,
        machine_name: m.name,
        totalRuns,
        totalPanels,
        totalPressedBlocks,
        totalGoodBlocks,
        totalBrokenBlocks,
        breakageRatePct,
        cementBagsUsed,
        avgBlocksPerBag,
        cementCostPerBag: Number(cementCostPerBag.toFixed(0)),
        cementCostPerBlock,
        labourCostPerBlock,
        totalCostPerBlock,
        avgSellingPrice: Number(avgSellingPrice.toFixed(1)),
        estimatedMarginPerBlock,
      };
    });
    return result;
  }, [machines, productions, materialPurchases, labourRates, sales, hcbTypes]);

  // 4c. Real-Time Low Stock & Unpaid Credit Alert Notifications
  const systemAlerts = useMemo<SystemAlert[]>(() => {
    const alerts: SystemAlert[] = [];

    // 1. Overall & Per-Machine Cement Stock Alerts
    if (cementStatus === "out" || cementStatus === "critical") {
      alerts.push({
        id: "alert-cement-total-crit",
        category: "cement",
        severity: "critical",
        title: cementStatus === "out" ? "Warehouse Cement Depleted (0 Bags)" : `Critical Cement Stock (${cementStockBags} Bags)`,
        description: `Total yard cement is below the critical threshold (${company.cement_critical_threshold} bags). Restock immediately.`,
        actionLabel: "Restock Cement",
        route: "/material-purchase",
      });
    } else if (cementStatus === "low") {
      alerts.push({
        id: "alert-cement-total-low",
        category: "cement",
        severity: "warning",
        title: `Low Warehouse Cement (${cementStockBags} Bags)`,
        description: `Total yard cement is below the low stock threshold (${company.cement_low_threshold} bags).`,
        actionLabel: "View Cement Stock",
        route: "/material-stock",
      });
    }

    machines.forEach((m) => {
      const mBags = getCementStock(m.id);
      if (mBags <= 10) {
        alerts.push({
          id: `alert-cement-${m.id}`,
          category: "cement",
          severity: mBags <= 0 ? "critical" : "warning",
          title: `${m.code} Cement Stock Low (${mBags} Bags)`,
          description: `${m.name} (${m.code}) has ${mBags} cement bags remaining in stock.`,
          actionLabel: `Purchase for ${m.code}`,
          route: "/material-purchase",
        });
      }
    });

    // 2. Low HCB Block Stock Alerts
    hcbTypes.forEach((t) => {
      const stock = getHcbStock(undefined, t.id);
      if (stock < 500) {
        alerts.push({
          id: `alert-hcb-${t.id}`,
          category: "hcb",
          severity: stock <= 0 ? "critical" : "warning",
          title: `Low Block Stock: ${t.code} (${stock.toLocaleString()} pcs)`,
          description: `${t.name} yard balance is below 500 blocks.`,
          actionLabel: "Record Production",
          route: "/production",
        });
      }
    });

    // 3. Unpaid Supplier Credit Alerts (case-insensitive & whitespace-normalized)
    const supplierBalances = new Map<string, { displayName: string; balance: number }>();
    materialPurchases.forEach((mp) => {
      const status = mp.payment_status || "Paid";
      const paid =
        mp.paid_amount !== undefined
          ? Number(mp.paid_amount)
          : status === "Credit"
          ? 0
          : mp.total_price;
      const bal = Math.max(0, mp.total_price - paid);
      if (bal > 0) {
        const name = normalizeEntityName(mp.supplier_name) || "Supplier";
        const key = name.toLowerCase();
        const existing = supplierBalances.get(key);
        if (!existing) {
          supplierBalances.set(key, { displayName: name, balance: bal });
        } else {
          existing.displayName = chooseBetterDisplayCase(existing.displayName, name);
          existing.balance += bal;
        }
      }
    });
    supplierBalances.forEach(({ displayName: supplierName, balance: bal }, supKey) => {
      alerts.push({
        id: `alert-sup-${supKey}`,
        category: "supplier_credit",
        severity: bal >= 50000 ? "critical" : "warning",
        title: `Supplier Credit Due: ${supplierName}`,
        description: `Unpaid purchase balance of ${bal.toLocaleString()} ETB payable to ${supplierName}.`,
        actionLabel: "Pay Supplier",
        route: "/material-purchase",
      });
    });

    // 3b. Unpaid Pumice Vendor Credit Alerts (case-insensitive & whitespace-normalized)
    const pumiceVendorBalances = new Map<string, { displayName: string; balance: number }>();
    pumicePurchases.forEach((pp) => {
      const paid =
        pp.paid_amount !== undefined
          ? Number(pp.paid_amount)
          : pp.payment_status === "Credit"
          ? 0
          : pp.total_price;
      const bal = Math.max(0, pp.total_price - paid);
      if (bal > 0) {
        const vendor = normalizeEntityName(pp.owner_name) || normalizeEntityName(pp.supplier_driver_name) || "Pumice Vendor";
        const key = vendor.toLowerCase();
        const existing = pumiceVendorBalances.get(key);
        if (!existing) {
          pumiceVendorBalances.set(key, { displayName: vendor, balance: bal });
        } else {
          existing.displayName = chooseBetterDisplayCase(existing.displayName, vendor);
          existing.balance += bal;
        }
      }
    });
    pumiceVendorBalances.forEach(({ displayName: vendorName, balance: bal }, vendorKey) => {
      alerts.push({
        id: `alert-pumice-${vendorKey}`,
        category: "supplier_credit",
        severity: bal >= 50000 ? "critical" : "warning",
        title: `Pumice Vendor Credit Due: ${vendorName}`,
        description: `Unpaid pumice balance of ${bal.toLocaleString()} ETB payable to ${vendorName}.`,
        actionLabel: "Open Vendor Ledger",
        route: "/pumice-purchase",
      });
    });

    // 4. Unpaid Customer Credit & Credit Limit Alerts
    customers.forEach((c) => {
      const stats = getCustomerStats(c.id);
      if (stats.balance > 0) {
        const overLimit = stats.isOverCreditLimit;
        alerts.push({
          id: `alert-cust-${c.id}`,
          category: "customer_credit",
          severity: overLimit || stats.balance >= 50000 ? "critical" : "warning",
          title: overLimit
            ? `Credit Limit Exceeded: ${c.name}`
            : `Customer Balance Due: ${c.name}`,
          description: overLimit
            ? `Balance of ${stats.balance.toLocaleString()} ETB exceeds credit limit of ${stats.creditLimit.toLocaleString()} ETB (${stats.creditUtilizationPct}%).`
            : `Outstanding receivable of ${stats.balance.toLocaleString()} ETB across ${stats.salesCount} sale(s).`,
          actionLabel: "Open Ledger",
          route: `/customers?customerId=${c.id}`,
        });
      }
    });

    return alerts;
  }, [
    cementStatus,
    cementStockBags,
    company.cement_critical_threshold,
    company.cement_low_threshold,
    machines,
    getCementStock,
    hcbTypes,
    getHcbStock,
    materialPurchases,
    pumicePurchases,
    customers,
    getCustomerStats,
  ]);

  // 5. Dashboard real-time metrics
  const today = todayISO();

  const revenueToday = useMemo(() => {
    return sales
      .filter((s) => s.date === today)
      .reduce((acc, s) => acc + getSaleNetRevenue(s), 0);
  }, [sales, today]);

  const cashToday = useMemo(() => {
    return payments
      .filter((p) => p.date === today && p.method === "Cash")
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  }, [payments, today]);

  const transferToday = useMemo(() => {
    return payments
      .filter((p) => p.date === today && p.method === "Transfer")
      .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  }, [payments, today]);

  const expenseToday = useMemo(() => {
    return expenses
      .filter((e) => e.date === today)
      .reduce((acc, e) => acc + (Number(e.price) || 0), 0);
  }, [expenses, today]);

  const purchaseCostToday = useMemo(() => {
    const matCost = materialPurchases
      .filter((mp) => mp.date === today)
      .reduce((acc, mp) => acc + (Number(mp.total_price) || 0), 0);
    const pumCost = pumicePurchases
      .filter((pp) => pp.date === today)
      .reduce((acc, pp) => acc + (Number(pp.total_price) || 0), 0);
    return matCost + pumCost;
  }, [materialPurchases, pumicePurchases, today]);

  const labourToday = useMemo(() => {
    return labourPayments
      .filter((lp) => lp.date === today)
      .reduce((acc, lp) => acc + (Number(lp.total_amount) || 0), 0);
  }, [labourPayments, today]);

  const profitToday = useMemo(() => {
    return revenueToday - purchaseCostToday - labourToday - expenseToday;
  }, [revenueToday, purchaseCostToday, labourToday, expenseToday]);

  const outstandingTotal = useMemo(() => {
    const totalSales = sales.reduce((acc, s) => acc + (Number(s.total_price) || 0), 0);
    const totalPaid = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    return Math.max(0, totalSales - totalPaid);
  }, [sales, payments]);

  const goodBlocksToday = useMemo(() => {
    return productions
      .filter((p) => p.date === today)
      .reduce((acc, p) => acc + (Number(p.good_blocks) || 0), 0);
  }, [productions, today]);

  // 7-day trend (Optimized into a single-pass O(N) aggregation)
  const sevenDayTrend = useMemo(() => {
    const dates: string[] = [];
    const dateMap = new Map<string, { label: string; blocks: number; revenue: number; expenses: number }>();

    for (let i = 6; i >= 0; i--) {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() - i);
      const iso = isoDate(targetDate);
      dates.push(iso);
      dateMap.set(iso, {
        label: targetDate.toLocaleDateString("en-US", { weekday: "short" }),
        blocks: 0,
        revenue: 0,
        expenses: 0,
      });
    }

    for (let i = 0; i < productions.length; i++) {
      const p = productions[i];
      const entry = dateMap.get(p.date);
      if (entry) entry.blocks += Number(p.good_blocks) || 0;
    }

    for (let i = 0; i < sales.length; i++) {
      const s = sales[i];
      const entry = dateMap.get(s.date);
      if (entry) entry.revenue += getSaleNetRevenue(s);
    }

    for (let i = 0; i < expenses.length; i++) {
      const e = expenses[i];
      const entry = dateMap.get(e.date);
      if (entry) entry.expenses += Number(e.price) || 0;
    }

    for (let i = 0; i < materialPurchases.length; i++) {
      const m = materialPurchases[i];
      const entry = dateMap.get(m.date);
      if (entry) entry.expenses += Number(m.total_price) || 0;
    }

    for (let i = 0; i < pumicePurchases.length; i++) {
      const p = pumicePurchases[i];
      const entry = dateMap.get(p.date);
      if (entry) entry.expenses += Number(p.total_price) || 0;
    }

    return dates.map((iso) => {
      const d = dateMap.get(iso)!;
      return {
        date: iso,
        label: d.label,
        blocks: d.blocks,
        revenue: d.revenue,
        expenses: d.expenses,
      };
    });
  }, [productions, sales, expenses, materialPurchases, pumicePurchases]);

  // CRUD ACTIONS WITH LEDGER REVERSALS

  // PRODUCTION:
  // Formula:
  // total_panels = cement_bags_used * panels_per_cement_bag
  // total_blocks = total_panels * blocks_per_panel
  // good_blocks = max(0, total_blocks - broken_blocks)
  const createProduction = useCallback(
    (input: Omit<ProductionRecord, "id" | "created_at" | "total_panels" | "total_blocks" | "good_blocks">): boolean => {
      const cementUsed = Number(input.cement_bags_used) || 0;
      if (cementUsed < 0) {
        notifyError("Cement bags used cannot be negative.");
        return false;
      }
      if (cementUsed > 0) {
        const machineCementAvail = getCementStock(input.machine_id);
        if (cementUsed > machineCementAvail && cementUsed > cementStockBags) {
          notifyError(
            `Insufficient cement stock! Available on ${input.machine_id === "m-2" ? "M2" : "M1"}: ${machineCementAvail} bags (Total Yard: ${cementStockBags} bags).`
          );
          return false;
        }
      }

      const totalPanels = cementUsed > 0 ? Math.round(cementUsed * (Number(input.panels_per_cement_bag) || 0)) : 0;
      const blocksPerPanel = Number(input.blocks_per_panel) || 4;
      const totalBlocks = cementUsed > 0 ? totalPanels * blocksPerPanel : (Number(input.broken_blocks) || 0);
      const broken = Number(input.broken_blocks) || 0;
      if (cementUsed === 0 && broken <= 0) {
        notifyError("Please enter valid broken blocks quantity.");
        return false;
      }
      if (cementUsed > 0 && broken > totalBlocks) {
        notifyError(`Broken blocks (${broken}) cannot exceed total blocks produced (${totalBlocks}).`);
        return false;
      }
      const goodBlocks = Math.max(0, totalBlocks - broken);

      const id = "prod-" + Math.random().toString(36).substring(2, 9);
      const newRecord: ProductionRecord = {
        ...input,
        id,
        total_panels: totalPanels,
        total_blocks: totalBlocks,
        broken_blocks: broken,
        good_blocks: goodBlocks,
        created_at: new Date().toISOString(),
      };

      // 1. Add Cement deduction transaction if cement was used
      const cementTx: CementTransaction | null = cementUsed > 0 ? {
        id: "ctx-" + Math.random().toString(36).substring(2, 9),
        date: input.date,
        machine_id: input.machine_id || "m-1",
        type: "Production Usage",
        quantity_bags: -cementUsed,
        ref_id: id,
        notes: `Production of ${goodBlocks} blocks (${input.machine_id === "m-2" ? "M2" : "M1"})`,
        created_at: new Date().toISOString(),
      } : null;

      // 2. Add HCB stock addition transaction if good blocks produced
      const hcbTx: HcbStockTransaction | null = goodBlocks > 0 ? {
        id: "htx-" + Math.random().toString(36).substring(2, 9),
        date: input.date,
        machine_id: input.machine_id,
        hcb_type_id: input.hcb_type_id,
        type: "Production",
        quantity: goodBlocks,
        ref_id: id,
        notes: `Produced ${goodBlocks} good blocks`,
        created_at: new Date().toISOString(),
      } : null;

      setProductions((prev) => [newRecord, ...prev]);
      if (cementTx) {
        setCementTransactions((prev) => [cementTx, ...prev]);
      }
      if (hcbTx) {
        setHcbTransactions((prev) => [hcbTx, ...prev]);
      }

      addAuditLog(
        "Create Production",
        "Production",
        cementUsed > 0 ? `Produced ${goodBlocks} blocks on machine ${input.machine_id} using ${cementUsed} cement bags` : `Logged ${broken} broken blocks for HCB type ${input.hcb_type_id}`
      );
      notifySuccess(cementUsed > 0 ? `Production recorded! Added ${goodBlocks.toLocaleString()} blocks to stock.` : `Logged ${broken.toLocaleString()} broken blocks.`);
      return true;
    },
    [cementStockBags, getCementStock, addAuditLog]
  );

  const updateProduction = useCallback(
    (id: string, input: Partial<ProductionRecord>): boolean => {
      const old = productions.find((p) => p.id === id);
      if (!old) return false;

      const newCement = input.cement_bags_used !== undefined ? Number(input.cement_bags_used) : old.cement_bags_used;
      const newPanelsPerBag = input.panels_per_cement_bag !== undefined ? Number(input.panels_per_cement_bag) : old.panels_per_cement_bag;
      const newBlocksPerPanel = input.blocks_per_panel !== undefined ? Number(input.blocks_per_panel) : old.blocks_per_panel;
      const newBroken = input.broken_blocks !== undefined ? Number(input.broken_blocks) : old.broken_blocks;

      // Net cement change check
      const netCementDifference = newCement - old.cement_bags_used;
      if (netCementDifference > cementStockBags) {
        notifyError(`Not enough cement! Additional required: ${netCementDifference} bags, available: ${cementStockBags}`);
        return false;
      }

      const totalPanels = Math.round(newCement * newPanelsPerBag);
      const totalBlocks = totalPanels * newBlocksPerPanel;
      if (newBroken > totalBlocks) {
        notifyError("Broken blocks cannot exceed total blocks.");
        return false;
      }
      const goodBlocks = Math.max(0, totalBlocks - newBroken);

      const updatedRecord: ProductionRecord = {
        ...old,
        ...input,
        total_panels: totalPanels,
        total_blocks: totalBlocks,
        broken_blocks: newBroken,
        good_blocks: goodBlocks,
      };

      // Ledger Reversal Pattern:
      // Remove old txs for this production
      setCementTransactions((prev) => {
        const filtered = prev.filter((tx) => tx.ref_id !== id);
        const newTx: CementTransaction = {
          id: "ctx-" + Math.random().toString(36).substring(2, 9),
          date: updatedRecord.date,
          machine_id: updatedRecord.machine_id || "m-1",
          type: "Production Usage",
          quantity_bags: -newCement,
          ref_id: id,
          notes: `Updated production (${goodBlocks} blocks)`,
          created_at: new Date().toISOString(),
        };
        return [newTx, ...filtered];
      });

      setHcbTransactions((prev) => {
        const filtered = prev.filter((tx) => tx.ref_id !== id);
        const newTx: HcbStockTransaction = {
          id: "htx-" + Math.random().toString(36).substring(2, 9),
          date: updatedRecord.date,
          machine_id: updatedRecord.machine_id,
          hcb_type_id: updatedRecord.hcb_type_id,
          type: "Production",
          quantity: goodBlocks,
          ref_id: id,
          notes: `Updated production (${goodBlocks} good blocks)`,
          created_at: new Date().toISOString(),
        };
        return [newTx, ...filtered];
      });

      setProductions((prev) => prev.map((p) => (p.id === id ? updatedRecord : p)));
      addAuditLog("Edit Production", "Production", `Updated production ${id} -> ${goodBlocks} blocks`);
      notifySuccess("Production record and stock ledgers updated.");
      return true;
    },
    [productions, cementStockBags, addAuditLog]
  );

  const deleteProduction = useCallback(
    (id: string): boolean => {
      const prod = productions.find((p) => p.id === id);
      if (!prod) return false;

      // Reversal: remove cement deduction (adds back cement), remove HCB addition
      setCementTransactions((prev) => prev.filter((tx) => tx.ref_id !== id));
      setHcbTransactions((prev) => prev.filter((tx) => tx.ref_id !== id));
      setProductions((prev) => prev.filter((p) => p.id !== id));

      addAuditLog("Delete Production", "Production", `Deleted production ${id} (${prod.good_blocks} blocks) and reversed stock ledgers`);
      notifySuccess("Production deleted. Cement restored & HCB stock adjusted.");
      return true;
    },
    [productions, addAuditLog]
  );

  // PRE-STOCK & OPENING INVENTORY LEFTOVER:
  const addHcbPreStock = useCallback(
    (params: {
      machine_id: string;
      hcb_type_id: string;
      quantity: number;
      date?: string;
      notes?: string;
    }): boolean => {
      const qty = Number(params.quantity) || 0;
      if (qty <= 0) {
        notifyError("Please enter a valid leftover stock quantity greater than 0.");
        return false;
      }
      const hcbTx: HcbStockTransaction = {
        id: "htx-pre-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        date: params.date || todayISO(),
        machine_id: params.machine_id,
        hcb_type_id: params.hcb_type_id,
        type: "Opening Stock",
        quantity: qty,
        notes: params.notes || "Previous stock left over / Opening inventory balance",
        created_at: new Date().toISOString(),
      };
      setHcbTransactions((prev) => [hcbTx, ...prev]);
      addAuditLog(
        "Add Pre-Stock",
        "HCB Stock",
        `Input previous leftover stock: ${qty.toLocaleString()} blocks (${params.hcb_type_id}) on machine ${params.machine_id}`
      );
      notifySuccess(`Pre-stock recorded! +${qty.toLocaleString()} leftover blocks added to inventory.`);
      return true;
    },
    [addAuditLog]
  );

  const deleteHcbPreStock = useCallback(
    (id: string): boolean => {
      const target = hcbTransactions.find((tx) => tx.id === id);
      if (!target) return false;
      setHcbTransactions((prev) => prev.filter((tx) => tx.id !== id));
      addAuditLog("Delete Pre-Stock", "HCB Stock", `Deleted pre-stock entry ${id} (${target.quantity} blocks)`);
      notifySuccess("Pre-stock record removed from inventory.");
      return true;
    },
    [hcbTransactions, addAuditLog]
  );

  const addCementPreStock = useCallback(
    (params: {
      machine_id?: string;
      quantity_bags: number;
      date?: string;
      notes?: string;
    }): boolean => {
      const qty = Number(params.quantity_bags) || 0;
      if (qty <= 0) {
        notifyError("Please enter a valid leftover cement quantity in bags.");
        return false;
      }
      const ctx: CementTransaction = {
        id: "ctx-pre-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        date: params.date || todayISO(),
        machine_id: params.machine_id || "m-1",
        type: "Opening Stock",
        quantity_bags: qty,
        notes: params.notes || "Previous cement stock left over",
        created_at: new Date().toISOString(),
      };
      setCementTransactions((prev) => [ctx, ...prev]);
      addAuditLog("Add Cement Pre-Stock", "Materials", `Input previous cement leftover: ${qty} bags`);
      notifySuccess(`Cement pre-stock recorded! +${qty} bags added to inventory.`);
      return true;
    },
    [addAuditLog]
  );

  // STOCK VALUATION:
  const setHcbValuationRate = useCallback((typeId: string, rate: number) => {
    const cleanRate = Math.max(0, Number(rate) || 0);
    setHcbValuationRates((prev) => {
      const updated = { ...prev, [typeId]: cleanRate };
      try {
        localStorage.setItem("fiseha_hcb_valuation_rates", JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setHcbTypes((prev) =>
      prev.map((t) => (t.id === typeId ? { ...t, default_price: cleanRate } : t))
    );
  }, []);

  const totalHcbStockValue = useMemo(() => {
    let totalVal = 0;
    hcbTypes.forEach((t) => {
      const qty = getHcbStock(undefined, t.id);
      const rate = hcbValuationRates[t.id] ?? t.default_price ?? 30;
      totalVal += qty * rate;
    });
    return totalVal;
  }, [hcbTypes, getHcbStock, hcbValuationRates]);

  // SALES:
  const createSale = useCallback(
    (
      input: Omit<SaleRecord, "id" | "created_at" | "total_price">,
      initialPayment = 0,
      paymentMethod: "Cash" | "Transfer" = "Cash"
    ): boolean => {
      const rawItems =
        input.items && input.items.length > 0
          ? input.items
          : [
              {
                hcb_type_id: input.hcb_type_id,
                quantity: Number(input.quantity) || 0,
                unit_price: Number(input.unit_price) || 0,
                machine_id: input.machine_id,
              },
            ];

      if (rawItems.length > 4) {
        notifyError("A sales invoice supports up to 4 block types maximum.");
        return false;
      }

      const resolvedItems = rawItems.map((it) => ({
        hcb_type_id: it.hcb_type_id,
        quantity: Number(it.quantity) || 0,
        unit_price: Number(it.unit_price) || 0,
        machine_id: it.machine_id || input.machine_id,
      }));

      if (resolvedItems.length === 0 || resolvedItems.some((it) => !it.hcb_type_id || it.quantity <= 0)) {
        notifyError("Every item on the sales invoice must have a block type and quantity greater than 0.");
        return false;
      }

      // Aggregate requested quantity per (machine_id, hcb_type_id) and validate stock
      const requestedByKey = new Map<string, number>();
      resolvedItems.forEach((it) => {
        const mId = it.machine_id || input.machine_id;
        const key = `${mId}|${it.hcb_type_id}`;
        requestedByKey.set(key, (requestedByKey.get(key) || 0) + it.quantity);
      });

      for (const [key, reqQty] of requestedByKey.entries()) {
        const [mId, hcbId] = key.split("|");
        const available = getHcbStock(mId, hcbId);
        if (available < reqQty) {
          const hcbCode = hcbTypes.find((t) => t.id === hcbId)?.code || hcbId;
          notifyError(
            `Insufficient stock for ${hcbCode}! Available on selected machine: ${available.toLocaleString()} blocks.`
          );
          return false;
        }
      }

      const qty = resolvedItems.reduce((sum, it) => sum + it.quantity, 0);
      const totalPrice = resolvedItems.reduce((sum, it) => sum + it.quantity * it.unit_price, 0);
      const primaryHcbTypeId = resolvedItems[0].hcb_type_id;
      const unitPrice =
        resolvedItems.length === 1
          ? resolvedItems[0].unit_price
          : qty > 0
          ? Math.round((totalPrice / qty) * 100) / 100
          : resolvedItems[0].unit_price;
      const id = "sale-" + Math.random().toString(36).substring(2, 9);

      // Auto-register or enrich customer (case-insensitive & space-normalized)
      let finalCustomerId = input.customer_id;
      const cleanName = normalizeEntityName(input.customer_name);
      const cleanNameKey = normalizeEntityKey(cleanName);
      let canonicalCustomerName = cleanName || input.customer_name;
      if (cleanName) {
        const existingCust =
          customers.find((c) => normalizeEntityKey(c.name) === cleanNameKey) ||
          customers.find((c) => c.id === input.customer_id);
        if (!existingCust) {
          const newCustId = "cust-" + Math.random().toString(36).substring(2, 9);
          const newCust: Customer = {
            id: newCustId,
            name: cleanName,
            phone: input.customer_phone?.trim() || "",
            tin: input.customer_tin?.trim() || undefined,
            address: input.delivery_location?.trim() || undefined,
            truck_plate: input.truck_plate?.trim().toUpperCase() || undefined,
            driver_name: normalizeEntityName(input.driver_name) || undefined,
            created_at: new Date().toISOString(),
          };
          setCustomers((prev) => [newCust, ...prev]);
          finalCustomerId = newCustId;
          canonicalCustomerName = newCust.name;
          addAuditLog("Add Customer", "Customers", `Auto-registered customer ${cleanName} from sale`);
        } else {
          finalCustomerId = existingCust.id;
          canonicalCustomerName = existingCust.name;
          const patch: Partial<Customer> = {};
          if (!existingCust.phone && input.customer_phone?.trim()) patch.phone = input.customer_phone.trim();
          if (!existingCust.tin && input.customer_tin?.trim()) patch.tin = input.customer_tin.trim();
          if (!existingCust.address && input.delivery_location?.trim()) patch.address = input.delivery_location.trim();
          if (!existingCust.truck_plate && input.truck_plate?.trim()) patch.truck_plate = input.truck_plate.trim().toUpperCase();
          if (!existingCust.driver_name && normalizeEntityName(input.driver_name)) {
            patch.driver_name = normalizeEntityName(input.driver_name);
          }
          if (Object.keys(patch).length > 0) {
            setCustomers((prev) => prev.map((c) => (c.id === existingCust.id ? { ...c, ...patch } : c)));
          }
        }
      }

      const resolvedInvoiceNo =
        (input.invoice_no || "").trim() ||
        getNextCustomerInvoiceNumber(
          sales.map((s) => s.invoice_no),
          canonicalCustomerName || input.customer_name,
          3
        );

      const newSale: SaleRecord = {
        ...input,
        invoice_no: resolvedInvoiceNo,
        fs_no: input.fs_no?.trim() || undefined,
        customer_id: finalCustomerId,
        customer_name: canonicalCustomerName,
        driver_name: normalizeEntityName(input.driver_name) || undefined,
        hcb_type_id: primaryHcbTypeId,
        quantity: qty,
        unit_price: unitPrice,
        items: resolvedItems,
        id,
        total_price: totalPrice,
        with_vat: Boolean(input.with_vat),
        with_wht: false,
        wht_amount: 0,
        created_at: new Date().toISOString(),
      };

      // 1. Stock reduction transactions (one per line item, all linked via ref_id: id)
      const nowIso = new Date().toISOString();
      const hcbTxs: HcbStockTransaction[] = resolvedItems.map((it, idx) => {
        const hcbCode = hcbTypes.find((t) => t.id === it.hcb_type_id)?.code || it.hcb_type_id;
        return {
          id: `htx-${Math.random().toString(36).substring(2, 9)}-${idx}`,
          date: input.date,
          machine_id: it.machine_id || input.machine_id,
          hcb_type_id: it.hcb_type_id,
          type: "Sale",
          quantity: -it.quantity,
          ref_id: id,
          notes: `Sale ${resolvedInvoiceNo} (${hcbCode}) to ${canonicalCustomerName}`,
          created_at: nowIso,
        };
      });

      // 2. Initial payment record if provided
      const initPay = Number(initialPayment) || 0;
      if (initPay > 0) {
        const payRecord: CustomerPayment = {
          id: "pay-" + Math.random().toString(36).substring(2, 9),
          sale_id: id,
          amount: Math.min(initPay, totalPrice),
          method: paymentMethod,
          reference_number: resolvedInvoiceNo + "-PAY1",
          date: input.date,
          note: "Initial payment on sale confirmation",
          created_at: nowIso,
        };
        setPayments((prev) => [payRecord, ...prev]);
      }

      setSales((prev) => [newSale, ...prev]);
      setHcbTransactions((prev) => [...hcbTxs, ...prev]);
      if (newSale.loading_status === "Loaded by Labour" && newSale.loaded_by?.trim()) {
        recordLoadedByInput(newSale.loaded_by);
      }

      addAuditLog(
        "Create Sale",
        "Sales",
        `Created invoice ${resolvedInvoiceNo}: ${qty} blocks (${resolvedItems.length} type${resolvedItems.length > 1 ? "s" : ""}) = ${totalPrice} ETB for ${canonicalCustomerName}`
      );
      notifySuccess(`Sale saved! Stock reduced by ${qty.toLocaleString()} blocks & invoice generated.`);
      return true;
    },
    [sales, getHcbStock, hcbTypes, customers, addAuditLog]
  );

  const addPaymentToSale = useCallback(
    (saleId: string, amount: number, method: "Cash" | "Transfer", refNo?: string, date?: string, note?: string): boolean => {
      const sale = sales.find((s) => s.id === saleId);
      if (!sale) return false;
      const numAmount = Number(amount) || 0;
      if (numAmount <= 0) {
        notifyError("Payment amount must be greater than 0.");
        return false;
      }

      const summary = getSalePaymentSummary(saleId);
      if (numAmount > summary.balance + 0.01) {
        notifyError(`Payment amount (${numAmount} ETB) exceeds outstanding balance (${summary.balance} ETB).`);
        return false;
      }

      const nextReceiptNo = (refNo || "").trim() || getNextReceiptCode(payments);
      const payment: CustomerPayment = {
        id: "pay-" + Math.random().toString(36).substring(2, 9),
        sale_id: saleId,
        amount: numAmount,
        method,
        reference_number: nextReceiptNo,
        date: date || todayISO(),
        note: (note || "").trim() || `Payment for ${sale.invoice_no}`,
        created_at: new Date().toISOString(),
      };

      setPayments((prev) => [payment, ...prev]);
      addAuditLog("Record Payment", "Sales", `Received ${numAmount} ETB (${method}) [${nextReceiptNo}] for invoice ${sale.invoice_no}`);
      notifySuccess(`Payment of ETB ${numAmount.toLocaleString()} (${nextReceiptNo}) recorded successfully.`);
      return true;
    },
    [sales, payments, getSalePaymentSummary, addAuditLog]
  );

  const recordCustomerAccountPayment = useCallback(
    (customerId: string, amount: number, method: "Cash" | "Transfer", date: string, note?: string, refNo?: string): boolean => {
      const numAmount = Number(amount) || 0;
      if (numAmount <= 0) {
        notifyError("Payment amount must be greater than zero.");
        return false;
      }
      const cust = customers.find((c) => c.id === customerId);
      const customerSales = sales
        .filter(
          (s) =>
            s.customer_id === customerId ||
            (cust && normalizeEntityKey(s.customer_name) === normalizeEntityKey(cust.name))
        )
        .sort((a, b) => a.date.localeCompare(b.date));

      const paymentDate = date || todayISO();
      const baseRef = (refNo || "").trim() || getNextReceiptCode(payments);

      if (customerSales.length === 0) {
        const dummySaleId = "sale-adv-" + Math.random().toString(36).substring(2, 9);
        const dummySale: SaleRecord = {
          id: dummySaleId,
          invoice_no: getNextSequentialCode(sales.map((s) => s.invoice_no), "DEP", 3),
          date: paymentDate,
          customer_id: customerId,
          customer_name: cust?.name || "Customer",
          customer_phone: cust?.phone,
          machine_id: machines[0]?.id || "m-1",
          hcb_type_id: hcbTypes[0]?.id || "hcb-20",
          quantity: 0,
          unit_price: 0,
          total_price: 0,
          loading_status: "Not Loaded by Labour",
          site_delivery: false,
          notes: "Customer Account Advance Deposit",
          created_at: new Date().toISOString(),
        };
        const payment: CustomerPayment = {
          id: "pay-cust-" + Math.random().toString(36).substring(2, 9),
          sale_id: dummySaleId,
          amount: numAmount,
          method,
          reference_number: baseRef,
          date: paymentDate,
          note: note || `Account payment received`,
          created_at: new Date().toISOString(),
        };
        setSales((prev) => [dummySale, ...prev]);
        setPayments((prev) => [payment, ...prev]);
      } else {
        let remainingToAllocate = numAmount;
        const newPayments: CustomerPayment[] = [];

        for (const s of customerSales) {
          if (remainingToAllocate <= 0) break;
          const alreadyPaid = payments
            .filter((p) => p.sale_id === s.id)
            .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
          const saleBalance = Math.max(0, (Number(s.total_price) || 0) - alreadyPaid);
          if (saleBalance > 0) {
            const alloc = Math.min(remainingToAllocate, saleBalance);
            newPayments.push({
              id: "pay-cust-" + Math.random().toString(36).substring(2, 9),
              sale_id: s.id,
              amount: alloc,
              method,
              reference_number: baseRef,
              date: paymentDate,
              note: note || `Customer account payment (${cust?.name || s.customer_name})`,
              created_at: new Date().toISOString(),
            });
            remainingToAllocate -= alloc;
          }
        }

        if (remainingToAllocate > 0) {
          const fallbackSaleId = customerSales[customerSales.length - 1].id;
          newPayments.push({
            id: "pay-cust-" + Math.random().toString(36).substring(2, 9),
            sale_id: fallbackSaleId,
            amount: remainingToAllocate,
            method,
            reference_number: baseRef,
            date: paymentDate,
            note: note || `Customer account payment (${cust?.name || "Advance"})`,
            created_at: new Date().toISOString(),
          });
        }

        setPayments((prev) => [...newPayments, ...prev]);
      }

      addAuditLog(
        "Customer Payment",
        "Finance",
        `Received ${numAmount.toLocaleString()} ETB (${method}) on ${paymentDate} from ${cust?.name || customerId}`
      );
      notifySuccess(`Payment of ${numAmount.toLocaleString()} ETB recorded successfully!`);
      return true;
    },
    [sales, payments, customers, machines, hcbTypes, addAuditLog]
  );

  const deleteSale = useCallback(
    (id: string): boolean => {
      const sale = sales.find((s) => s.id === id);
      if (!sale) return false;

      // Reversal: remove HCB deduction (adds back stock) & remove payments
      setHcbTransactions((prev) => prev.filter((tx) => tx.ref_id !== id));
      setPayments((prev) => prev.filter((p) => p.sale_id !== id));
      setSales((prev) => prev.filter((s) => s.id !== id));

      // Reversal for linked order dispatches (supports multi-item dispatches)
      setOrders((prev) =>
        prev.map((ord) => {
          const matchingDisp = ord.dispatches?.find(
            (d) =>
              d.created_sale_id === id ||
              Boolean(sale.invoice_no && d.sale_invoice_no && d.sale_invoice_no === sale.invoice_no)
          );
          if (matchingDisp) {
            const newDispatches = sortDispatchesAsc((ord.dispatches || []).filter((d) => d.id !== matchingDisp.id));
            const sumTypeDispatched = (hcbId: string) =>
              newDispatches.reduce((sum, d) => {
                const lines =
                  d.items && d.items.length > 0
                    ? d.items
                    : [{ hcb_type_id: d.hcb_type_id || ord.hcb_type_id, quantity: d.quantity }];
                return (
                  sum +
                  lines
                    .filter((li) => li.hcb_type_id === hcbId)
                    .reduce((s2, li) => s2 + (Number(li.quantity) || 0), 0)
                );
              }, 0);

            const updatedItems = ord.items?.map((item) => ({
              ...item,
              dispatched_quantity: sumTypeDispatched(item.hcb_type_id),
            }));
            const newDispatchedQty = updatedItems
              ? updatedItems.reduce((sum, it) => sum + (it.dispatched_quantity || 0), 0)
              : newDispatches.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);

            const isFullyDelivered = updatedItems
              ? updatedItems.every((it) => (it.dispatched_quantity || 0) >= it.quantity)
              : newDispatchedQty >= ord.quantity;
            const nextStatus: OrderStatus =
              ord.status === "cancelled"
                ? "cancelled"
                : isFullyDelivered
                ? "delivered"
                : newDispatchedQty > 0
                ? "partially_dispatched"
                : "confirmed";

            const lastRemainingInvoice =
              newDispatches.length > 0
                ? newDispatches[newDispatches.length - 1].sale_invoice_no
                : undefined;

            return {
              ...ord,
              items: updatedItems,
              dispatched_quantity: newDispatchedQty,
              dispatches: newDispatches,
              status: nextStatus,
              sale_invoice_no:
                ord.sale_invoice_no === sale.invoice_no ? lastRemainingInvoice : ord.sale_invoice_no,
              created_sale_id: ord.created_sale_id === id ? undefined : ord.created_sale_id,
            };
          }
          if (ord.created_sale_id === id || (sale.invoice_no && ord.sale_invoice_no === sale.invoice_no)) {
            return {
              ...ord,
              created_sale_id: undefined,
              sale_invoice_no: undefined,
            };
          }
          return ord;
        })
      );

      addAuditLog("Delete Sale", "Sales", `Deleted invoice ${sale.invoice_no} and restored ${sale.quantity} blocks to stock`);
      notifySuccess(`Invoice ${sale.invoice_no} deleted. Stock restored.`);
      return true;
    },
    [sales, addAuditLog]
  );

  const updateSale = useCallback(
    (
      id: string,
      input: Partial<Omit<SaleRecord, "id" | "created_at">>,
      paymentConfig?: { payment_status?: "full" | "partial" | "unpaid"; paid_amount?: number; payment_method?: "Cash" | "Transfer" }
    ): boolean => {
      const existing = sales.find((s) => s.id === id);
      if (!existing) {
        notifyError("Sales invoice not found.");
        return false;
      }

      const nextMachineId = input.machine_id ?? existing.machine_id;
      const rawNextItems =
        input.items && input.items.length > 0
          ? input.items
          : input.hcb_type_id !== undefined || input.quantity !== undefined || input.unit_price !== undefined
          ? [
              {
                hcb_type_id: input.hcb_type_id ?? existing.hcb_type_id,
                quantity: Number(input.quantity ?? existing.quantity) || 0,
                unit_price: Number(input.unit_price ?? existing.unit_price) || 0,
                machine_id: nextMachineId,
              },
            ]
          : existing.items && existing.items.length > 0
          ? existing.items.map((it) => ({ ...it, machine_id: it.machine_id || nextMachineId }))
          : [
              {
                hcb_type_id: existing.hcb_type_id,
                quantity: Number(existing.quantity) || 0,
                unit_price: Number(existing.unit_price) || 0,
                machine_id: nextMachineId,
              },
            ];

      if (rawNextItems.length > 4) {
        notifyError("A sales invoice supports up to 4 block types maximum.");
        return false;
      }

      const nextItems = rawNextItems.map((it) => ({
        hcb_type_id: it.hcb_type_id,
        quantity: Number(it.quantity) || 0,
        unit_price: Number(it.unit_price) || 0,
        machine_id: it.machine_id || nextMachineId,
      }));

      if (nextItems.length === 0 || nextItems.some((it) => !it.hcb_type_id || it.quantity <= 0)) {
        notifyError("Every item on the sales invoice must have a block type and quantity greater than 0.");
        return false;
      }

      // Compute restored quantities from existing sale per (machine_id, hcb_type_id)
      const existingItems =
        existing.items && existing.items.length > 0
          ? existing.items
          : [
              {
                hcb_type_id: existing.hcb_type_id,
                quantity: Number(existing.quantity) || 0,
                unit_price: Number(existing.unit_price) || 0,
                machine_id: existing.machine_id,
              },
            ];

      const restoredByKey = new Map<string, number>();
      existingItems.forEach((it) => {
        const key = `${it.machine_id || existing.machine_id}|${it.hcb_type_id}`;
        restoredByKey.set(key, (restoredByKey.get(key) || 0) + (Number(it.quantity) || 0));
      });

      const requestedByKey = new Map<string, number>();
      nextItems.forEach((it) => {
        const key = `${it.machine_id || nextMachineId}|${it.hcb_type_id}`;
        requestedByKey.set(key, (requestedByKey.get(key) || 0) + it.quantity);
      });

      for (const [key, reqQty] of requestedByKey.entries()) {
        const [mId, hcbId] = key.split("|");
        const currentAvailable = getHcbStock(mId, hcbId);
        const restoredQty = restoredByKey.get(key) || 0;
        if (currentAvailable + restoredQty < reqQty) {
          const hcbCode = hcbTypes.find((t) => t.id === hcbId)?.code || hcbId;
          notifyError(
            `Insufficient stock for ${hcbCode}! Available on selected machine (with restored invoice qty): ${(
              currentAvailable + restoredQty
            ).toLocaleString()} blocks.`
          );
          return false;
        }
      }

      const nextQty = nextItems.reduce((sum, it) => sum + it.quantity, 0);
      const nextTotalPrice = nextItems.reduce((sum, it) => sum + it.quantity * it.unit_price, 0);
      const nextHcbTypeId = nextItems[0].hcb_type_id;
      const nextUnitPrice =
        nextItems.length === 1
          ? nextItems[0].unit_price
          : nextQty > 0
          ? Math.round((nextTotalPrice / nextQty) * 100) / 100
          : nextItems[0].unit_price;
      const nextDate = input.date ?? existing.date;
      const nextInvoiceNo = (input.invoice_no ?? existing.invoice_no).trim() || existing.invoice_no;

      // Auto-register or enrich customer if newly entered (case-insensitive & space-normalized)
      let finalCustomerId = input.customer_id ?? existing.customer_id;
      const cleanName = normalizeEntityName(input.customer_name ?? existing.customer_name);
      const cleanNameKey = normalizeEntityKey(cleanName);
      let canonicalCustomerName = cleanName || existing.customer_name;
      if (cleanName) {
        const existingCust =
          customers.find((c) => normalizeEntityKey(c.name) === cleanNameKey) ||
          customers.find((c) => c.id === finalCustomerId);
        if (!existingCust) {
          const newCustId = "cust-" + Math.random().toString(36).substring(2, 9);
          const newCust: Customer = {
            id: newCustId,
            name: cleanName,
            phone: (input.customer_phone ?? existing.customer_phone)?.trim() || "",
            tin: (input.customer_tin ?? existing.customer_tin)?.trim() || undefined,
            address: (input.delivery_location ?? existing.delivery_location)?.trim() || undefined,
            truck_plate: (input.truck_plate ?? existing.truck_plate)?.trim().toUpperCase() || undefined,
            driver_name: normalizeEntityName(input.driver_name ?? existing.driver_name) || undefined,
            created_at: new Date().toISOString(),
          };
          setCustomers((prev) => [newCust, ...prev]);
          finalCustomerId = newCustId;
          canonicalCustomerName = newCust.name;
          addAuditLog("Add Customer", "Customers", `Auto-registered customer ${cleanName} from edited sale`);
        } else {
          finalCustomerId = existingCust.id;
          canonicalCustomerName = existingCust.name;
          const patch: Partial<Customer> = {};
          const nextPhone = (input.customer_phone ?? existing.customer_phone)?.trim();
          const nextTin = (input.customer_tin ?? existing.customer_tin)?.trim();
          const nextAddr = (input.delivery_location ?? existing.delivery_location)?.trim();
          const nextPlate = (input.truck_plate ?? existing.truck_plate)?.trim().toUpperCase();
          const nextDriver = normalizeEntityName(input.driver_name ?? existing.driver_name);
          if (!existingCust.phone && nextPhone) patch.phone = nextPhone;
          if (!existingCust.tin && nextTin) patch.tin = nextTin;
          if (!existingCust.address && nextAddr) patch.address = nextAddr;
          if (!existingCust.truck_plate && nextPlate) patch.truck_plate = nextPlate;
          if (!existingCust.driver_name && nextDriver) patch.driver_name = nextDriver;
          if (Object.keys(patch).length > 0) {
            setCustomers((prev) => prev.map((c) => (c.id === existingCust.id ? { ...c, ...patch } : c)));
          }
        }
      }

      const nextFsNo =
        input.fs_no !== undefined ? input.fs_no.trim() || undefined : existing.fs_no;

      const updatedSale: SaleRecord = {
        ...existing,
        ...input,
        invoice_no: nextInvoiceNo,
        fs_no: nextFsNo,
        date: nextDate,
        customer_id: finalCustomerId,
        customer_name: canonicalCustomerName,
        driver_name: normalizeEntityName(input.driver_name ?? existing.driver_name) || undefined,
        machine_id: nextMachineId,
        hcb_type_id: nextHcbTypeId,
        quantity: nextQty,
        unit_price: nextUnitPrice,
        items: nextItems,
        total_price: nextTotalPrice,
        with_vat: input.with_vat !== undefined ? Boolean(input.with_vat) : Boolean(existing.with_vat),
      };

      setSales((prev) => prev.map((s) => (s.id === id ? updatedSale : s)));
      if (updatedSale.loading_status === "Loaded by Labour" && updatedSale.loaded_by?.trim()) {
        recordLoadedByInput(updatedSale.loaded_by);
      }

      // Update HCB stock transactions for all line items on this sale
      const nowIso = new Date().toISOString();
      setHcbTransactions((prev) => {
        const remaining = prev.filter((tx) => tx.ref_id !== id);
        const updatedTxs: HcbStockTransaction[] = nextItems.map((it, idx) => {
          const hcbCode = hcbTypes.find((t) => t.id === it.hcb_type_id)?.code || it.hcb_type_id;
          return {
            id: `htx-${Math.random().toString(36).substring(2, 9)}-${idx}`,
            date: updatedSale.date,
            machine_id: it.machine_id || updatedSale.machine_id,
            hcb_type_id: it.hcb_type_id,
            type: "Sale",
            quantity: -it.quantity,
            ref_id: id,
            notes: `Sale ${updatedSale.invoice_no} (${hcbCode}) to ${updatedSale.customer_name}`,
            created_at: nowIso,
          };
        });
        return [...updatedTxs, ...remaining];
      });

      // Reconcile customer payments if paymentConfig provided
      if (paymentConfig) {
        const targetPaid =
          paymentConfig.payment_status === "full"
            ? nextTotalPrice
            : paymentConfig.payment_status === "unpaid"
            ? 0
            : Math.min(nextTotalPrice, Math.max(0, Number(paymentConfig.paid_amount) || 0));

        setPayments((prev) => {
          const withoutSale = prev.filter((p) => p.sale_id !== id);
          if (targetPaid <= 0) return withoutSale;
          const payRecord: CustomerPayment = {
            id: "pay-" + Math.random().toString(36).substring(2, 9),
            sale_id: id,
            amount: targetPaid,
            method: paymentConfig.payment_method || "Cash",
            reference_number: updatedSale.invoice_no + "-PAY1",
            date: updatedSale.date,
            note: "Updated payment on sale edit",
            created_at: nowIso,
          };
          return [payRecord, ...withoutSale];
        });
      }

      // If linked to an OrderDispatch, keep the dispatch & order totals aligned (including multi-item lines)
      setOrders((prev) =>
        prev.map((ord) => {
          const hasDisp = ord.dispatches?.some((d) => d.created_sale_id === id);
          if (!hasDisp) return ord;
          const updatedDispatches = sortDispatchesAsc(
            (ord.dispatches || []).map((d) =>
              d.created_sale_id === id
                ? {
                    ...d,
                    date: updatedSale.date,
                    machine_id: updatedSale.machine_id,
                    hcb_type_id: updatedSale.hcb_type_id,
                    quantity: nextQty,
                    items: nextItems.map((it) => ({
                      hcb_type_id: it.hcb_type_id,
                      quantity: it.quantity,
                      machine_id: it.machine_id || updatedSale.machine_id,
                      unit_price: it.unit_price,
                    })),
                    unit_price: nextUnitPrice,
                    with_vat: Boolean(updatedSale.with_vat),
                    truck_plate: updatedSale.truck_plate,
                    driver_name: updatedSale.driver_name,
                    dispatcher_name: updatedSale.dispatcher_name,
                    loading_status: updatedSale.loading_status,
                    loaded_by: updatedSale.loaded_by,
                    delivery_location: updatedSale.delivery_location,
                    sale_invoice_no: updatedSale.invoice_no,
                    fs_no: updatedSale.fs_no,
                  }
                : d
            )
          );
          const updatedItems = ord.items?.map((it) => {
            const dispSum = updatedDispatches.reduce((acc, d) => {
              const lines =
                d.items && d.items.length > 0
                  ? d.items
                  : [{ hcb_type_id: d.hcb_type_id || ord.hcb_type_id, quantity: d.quantity }];
              return (
                acc +
                lines
                  .filter((li) => li.hcb_type_id === it.hcb_type_id)
                  .reduce((s2, li) => s2 + (Number(li.quantity) || 0), 0)
              );
            }, 0);
            return { ...it, dispatched_quantity: dispSum };
          });
          const newDispatchedQty = updatedItems
            ? updatedItems.reduce((sum, it) => sum + (it.dispatched_quantity || 0), 0)
            : updatedDispatches.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);
          const isFullyDelivered = updatedItems
            ? updatedItems.every((it) => (it.dispatched_quantity || 0) >= it.quantity)
            : newDispatchedQty >= ord.quantity;
          return {
            ...ord,
            items: updatedItems,
            dispatches: updatedDispatches,
            dispatched_quantity: newDispatchedQty,
            status: isFullyDelivered ? "delivered" : newDispatchedQty > 0 ? "partially_dispatched" : "confirmed",
          };
        })
      );

      addAuditLog(
        "Edit Sale",
        "Sales",
        `Updated invoice ${updatedSale.invoice_no}: ${nextQty} blocks (${nextItems.length} type${nextItems.length > 1 ? "s" : ""}) = ${nextTotalPrice} Br`
      );
      notifySuccess(`Sales invoice ${updatedSale.invoice_no} updated.`);
      return true;
    },
    [sales, customers, getHcbStock, hcbTypes, addAuditLog]
  );

  // CUSTOMER ORDERS & PRICING WORKFLOW
  const createCustomerOrder = useCallback(
    (
      input: Omit<CustomerOrder, "id" | "order_number" | "created_at" | "status"> & {
        unit_price?: number;
        with_vat?: boolean;
        with_wht?: boolean;
        owner_notes?: string;
        paid_amount?: number;
        payment_method?: "Cash" | "Transfer";
        items?: Array<{ hcb_type_id: string; quantity: number; unit_price?: number }>;
      }
    ): CustomerOrder => {
      const id = "ord-" + Math.random().toString(36).substring(2, 9);
      const orderNumber = getNextSequentialCode(orders.map((o) => o.order_number), "ORD", 3);

      // Auto-register or enrich customer if not existing (case-insensitive & space-normalized)
      let finalCustomerId = input.customer_id;
      const cleanCustName = normalizeEntityName(input.customer_name);
      const cleanCustKey = normalizeEntityKey(cleanCustName);
      let canonicalCustName = cleanCustName || input.customer_name;
      if (cleanCustName) {
        const existingCust = customers.find(
          (c) =>
            normalizeEntityKey(c.name) === cleanCustKey ||
            c.id === input.customer_id ||
            (c.phone && input.customer_phone && c.phone.trim() === input.customer_phone.trim())
        );
        if (!existingCust) {
          const newCustId = "cust-" + Math.random().toString(36).substring(2, 9);
          const newCust: Customer = {
            id: newCustId,
            name: cleanCustName,
            phone: input.customer_phone?.trim() || "",
            tin: input.customer_tin?.trim() || undefined,
            account_type: input.customer_account_type || "Corporate",
            address: input.delivery_location || "",
            created_at: new Date().toISOString(),
          };
          setCustomers((prev) => [newCust, ...prev]);
          finalCustomerId = newCustId;
          canonicalCustName = newCust.name;
          addAuditLog("Add Customer", "Customers", `Auto-registered customer ${cleanCustName} from order booking`);
        } else {
          finalCustomerId = existingCust.id;
          canonicalCustName = existingCust.name;
          const patch: Partial<Customer> = {};
          if (!existingCust.phone && input.customer_phone?.trim()) patch.phone = input.customer_phone.trim();
          if (!existingCust.tin && input.customer_tin?.trim()) patch.tin = input.customer_tin.trim();
          if (!existingCust.address && input.delivery_location?.trim()) patch.address = input.delivery_location.trim();
          if (Object.keys(patch).length > 0) {
            setCustomers((prev) => prev.map((c) => (c.id === existingCust.id ? { ...c, ...patch } : c)));
          }
        }
      }

      // Normalize single or multi-type line items
      const fallbackRate = Number(input.unit_price) || 34;
      let normalizedItems: CustomerOrderItem[] | undefined;
      if (input.items && input.items.length > 0) {
        const mergedMap = new Map<string, CustomerOrderItem>();
        input.items.forEach((raw) => {
          const qty = Number(raw.quantity) || 0;
          if (!raw.hcb_type_id || qty <= 0) return;
          const rate = Number(raw.unit_price ?? fallbackRate) || 34;
          const prev = mergedMap.get(raw.hcb_type_id);
          if (prev) {
            mergedMap.set(raw.hcb_type_id, {
              ...prev,
              quantity: prev.quantity + qty,
              unit_price: rate,
            });
          } else {
            mergedMap.set(raw.hcb_type_id, {
              hcb_type_id: raw.hcb_type_id,
              quantity: qty,
              dispatched_quantity: 0,
              unit_price: rate,
            });
          }
        });
        const merged = Array.from(mergedMap.values());
        if (merged.length > 0) {
          normalizedItems = merged;
        }
      }

      const totalQty = normalizedItems
        ? normalizedItems.reduce((sum, it) => sum + it.quantity, 0)
        : Number(input.quantity) || 0;
      const primaryHcbTypeId = normalizedItems ? normalizedItems[0].hcb_type_id : input.hcb_type_id;
      const primaryUnitPrice = normalizedItems ? normalizedItems[0].unit_price : fallbackRate;
      const totalPrice = normalizedItems
        ? normalizedItems.reduce((sum, it) => sum + it.quantity * it.unit_price, 0)
        : totalQty * primaryUnitPrice;

      const newOrder: CustomerOrder = {
        ...input,
        id,
        customer_id: finalCustomerId,
        customer_name: canonicalCustName,
        order_number: orderNumber,
        hcb_type_id: primaryHcbTypeId,
        quantity: totalQty,
        items: normalizedItems,
        unit_price: primaryUnitPrice,
        with_vat: Boolean(input.with_vat),
        with_wht: false,
        delivery_fee: 0,
        total_price: totalPrice,
        price_set_by: "Owner / Direct Booking",
        price_set_at: new Date().toISOString(),
        owner_notes: input.owner_notes || "Pricing included at order registration.",
        status: "confirmed",
        created_at: new Date().toISOString(),
      };

      setOrders((prev) => [newOrder, ...prev]);
      addAuditLog(
        "Create Order",
        "Orders",
        `New order ${orderNumber} placed by ${canonicalCustName}: ${totalQty} units${normalizedItems && normalizedItems.length > 1 ? ` across ${normalizedItems.length} types` : ` @ ${primaryUnitPrice} Br`} (Total: ${totalPrice.toLocaleString()} Br)`
      );
      notifySuccess(`Order ${orderNumber} created successfully!`);
      return newOrder;
    },
    [orders, customers, addAuditLog]
  );

  const setOrderPrice = useCallback(
    (
      orderId: string,
      unitPrice: number,
      _deliveryFee = 0,
      ownerNotes = "",
      withVat?: boolean,
      withWht?: boolean,
      itemPrices?: Record<string, number>
    ): boolean => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        notifyError("Order not found.");
        return false;
      }
      const numUnitPrice = Number(unitPrice) || 0;
      if (!itemPrices && numUnitPrice <= 0) {
        notifyError("Unit price must be greater than zero.");
        return false;
      }

      const previousUnitPrice = order.unit_price || 34;
      const lockedDispatches = (order.dispatches || []).map((d) => {
        const matchItem = order.items?.find((it) => it.hcb_type_id === (d.hcb_type_id || order.hcb_type_id));
        return {
          ...d,
          unit_price: d.unit_price ?? matchItem?.unit_price ?? previousUnitPrice,
          with_vat: d.with_vat ?? order.with_vat,
          with_wht: d.with_wht ?? order.with_wht,
        };
      });
      const dispatchedQty = order.dispatched_quantity || 0;
      const lockedDispatchedValue = lockedDispatches.reduce(
        (sum, d) => sum + d.quantity * (d.unit_price ?? previousUnitPrice),
        0
      );
      const remainingQty = Math.max(0, order.quantity - dispatchedQty);

      let updatedItems = order.items;
      let totalPrice: number;
      let primaryUnitPrice = numUnitPrice > 0 ? numUnitPrice : previousUnitPrice;

      if (order.items && order.items.length > 0 && itemPrices) {
        for (const it of order.items) {
          const p = Number(itemPrices[it.hcb_type_id]);
          if (!p || p <= 0) {
            notifyError("All block type prices must be greater than zero.");
            return false;
          }
        }
        updatedItems = order.items.map((it) => ({
          ...it,
          unit_price: Number(itemPrices[it.hcb_type_id]) || it.unit_price,
        }));
        const remainingVal = updatedItems.reduce(
          (sum, it) => sum + Math.max(0, it.quantity - (it.dispatched_quantity || 0)) * it.unit_price,
          0
        );
        totalPrice = lockedDispatchedValue + remainingVal;
        primaryUnitPrice = updatedItems[0]?.unit_price || primaryUnitPrice;
      } else {
        if (order.items && order.items.length === 1) {
          updatedItems = [{ ...order.items[0], unit_price: primaryUnitPrice }];
        }
        totalPrice = lockedDispatchedValue + remainingQty * primaryUnitPrice;
      }

      const nextStatus: OrderStatus =
        order.status === "pending_quote" || order.status === "price_set"
          ? "confirmed"
          : order.status;

      const updatedOrder: CustomerOrder = {
        ...order,
        items: updatedItems,
        unit_price: primaryUnitPrice,
        with_vat: withVat !== undefined ? withVat : order.with_vat,
        with_wht: withWht !== undefined ? withWht : order.with_wht,
        delivery_fee: 0,
        total_price: totalPrice,
        dispatches: lockedDispatches,
        price_set_by: "Owner (Price Adjusted)",
        price_set_at: new Date().toISOString(),
        owner_notes: ownerNotes || order.owner_notes,
        status: nextStatus,
      };

      setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
      addAuditLog(
        "Adjust Order Price",
        "Orders",
        `Adjusted unit price for ${order.order_number} for remaining ${remainingQty.toLocaleString()} blocks (previous ${dispatchedQty.toLocaleString()} dispatched blocks unchanged). New total: Br ${totalPrice.toLocaleString()}`
      );
      notifySuccess(
        `Price updated for remaining ${remainingQty.toLocaleString()} blocks. Previous dispatches are unaffected.`
      );
      return true;
    },
    [orders, addAuditLog]
  );

  const confirmCustomerOrder = useCallback(
    (orderId: string, customerNotes?: string): boolean => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        notifyError("Order not found.");
        return false;
      }
      if (!order.unit_price || order.unit_price <= 0) {
        notifyError("Cannot confirm order: Company has not quoted the price yet.");
        return false;
      }

      const finalNotes = customerNotes !== undefined ? customerNotes : (order.customer_notes || "");

      const updatedOrder: CustomerOrder = {
        ...order,
        customer_notes: finalNotes,
        status: "confirmed",
        confirmed_at: new Date().toISOString(),
        dispatched_quantity: order.dispatched_quantity || 0,
        dispatches: order.dispatches || [],
      };

      setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
      addAuditLog(
        "Confirm Order",
        "Orders",
        `Order quotation confirmed for ${order.order_number} (${order.quantity.toLocaleString()} blocks). Ready for plant dispatches.`
      );
      notifySuccess(`Order ${order.order_number} confirmed! Ready for multi-day truck dispatches.`);
      return true;
    },
    [orders, addAuditLog]
  );

  const dispatchOrderLoad = useCallback(
    (
      orderId: string,
      dispatchData: {
        date: string;
        machine_id: string;
        hcb_type_id?: string;
        quantity: number;
        items?: Array<{ hcb_type_id: string; quantity: number; machine_id?: string; unit_price?: number }>;
        truck_plate?: string;
        driver_name?: string;
        dispatcher_name?: string;
        loading_status: "Loaded by Labour" | "Not Loaded by Labour";
        loaded_by?: string;
        delivery_location?: string;
        fs_no?: string;
        paid_amount?: number;
        payment_method?: "Cash" | "Transfer";
        notes?: string;
      }
    ): boolean => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        notifyError("Order not found.");
        return false;
      }

      const rawLines =
        dispatchData.items && dispatchData.items.length > 0
          ? dispatchData.items
          : [
              {
                hcb_type_id: dispatchData.hcb_type_id || order.hcb_type_id,
                quantity: Number(dispatchData.quantity) || 0,
                machine_id: dispatchData.machine_id,
              },
            ];

      const validLines = rawLines
        .map((it) => ({
          hcb_type_id: it.hcb_type_id || order.hcb_type_id,
          quantity: Number(it.quantity) || 0,
          machine_id: it.machine_id || dispatchData.machine_id,
          unit_price: it.unit_price,
        }))
        .filter((it) => it.hcb_type_id && it.quantity > 0);

      if (validLines.length === 0) {
        notifyError("Dispatch quantity must be greater than 0.");
        return false;
      }

      const hasMultiItems = Boolean(order.items && order.items.length > 0);
      const totalDispatchedSoFar = order.dispatched_quantity || 0;

      // Aggregate requested quantity per HCB type to validate against contract balance
      const requestedByType = new Map<string, number>();
      validLines.forEach((line) => {
        requestedByType.set(line.hcb_type_id, (requestedByType.get(line.hcb_type_id) || 0) + line.quantity);
      });

      for (const [hcbId, typeQty] of requestedByType.entries()) {
        const targetItem = hasMultiItems
          ? order.items!.find((it) => it.hcb_type_id === hcbId)
          : hcbId === order.hcb_type_id
          ? undefined
          : undefined;
        if (hasMultiItems && !targetItem) {
          const code = hcbTypes.find((t) => t.id === hcbId)?.code || hcbId;
          notifyError(`${code} is not part of order ${order.order_number}.`);
          return false;
        }
        const itemRemainingBalance = targetItem
          ? Math.max(0, targetItem.quantity - (targetItem.dispatched_quantity || 0))
          : Math.max(0, order.quantity - totalDispatchedSoFar);

        if (typeQty > itemRemainingBalance) {
          const code = hcbTypes.find((t) => t.id === hcbId)?.code || hcbId;
          notifyError(
            `Cannot dispatch ${typeQty.toLocaleString()} blocks of ${code}: Only ${itemRemainingBalance.toLocaleString()} blocks remain on this order.`
          );
          return false;
        }
      }

      // Resolve machine & validate yard stock per line item
      const resolvedLines: Array<{
        hcb_type_id: string;
        quantity: number;
        machine_id: string;
        unit_price: number;
      }> = [];

      const usedStockByMachineAndType = new Map<string, number>();
      for (const line of validLines) {
        let targetMachineId = line.machine_id || dispatchData.machine_id;
        const usedOnSelected = usedStockByMachineAndType.get(`${targetMachineId}|${line.hcb_type_id}`) || 0;
        const availOnSelected = getHcbStock(targetMachineId, line.hcb_type_id) - usedOnSelected;

        if (availOnSelected < line.quantity) {
          const altMachine = machines.find((m) => {
            const usedAlt = usedStockByMachineAndType.get(`${m.id}|${line.hcb_type_id}`) || 0;
            return getHcbStock(m.id, line.hcb_type_id) - usedAlt >= line.quantity;
          });
          if (altMachine) {
            targetMachineId = altMachine.id;
          } else {
            const usedTypeTotal = Array.from(usedStockByMachineAndType.entries())
              .filter(([k]) => k.endsWith(`|${line.hcb_type_id}`))
              .reduce((s, [, v]) => s + v, 0);
            const totalYardStock = getHcbStock(undefined, line.hcb_type_id) - usedTypeTotal;
            if (totalYardStock < line.quantity) {
              const code = hcbTypes.find((t) => t.id === line.hcb_type_id)?.code || line.hcb_type_id;
              notifyError(
                `Insufficient yard stock for ${code}! Only ${Math.max(0, totalYardStock).toLocaleString()} blocks available in factory yard.`
              );
              return false;
            }
          }
        }

        usedStockByMachineAndType.set(
          `${targetMachineId}|${line.hcb_type_id}`,
          (usedStockByMachineAndType.get(`${targetMachineId}|${line.hcb_type_id}`) || 0) + line.quantity
        );

        const targetOrderItem = hasMultiItems
          ? order.items!.find((it) => it.hcb_type_id === line.hcb_type_id)
          : undefined;
        const unitPrice =
          line.unit_price !== undefined && Number(line.unit_price) >= 0
            ? Number(line.unit_price)
            : targetOrderItem?.unit_price || order.unit_price || 34;

        resolvedLines.push({
          hcb_type_id: line.hcb_type_id,
          quantity: line.quantity,
          machine_id: targetMachineId,
          unit_price: unitPrice,
        });
      }

      const qty = resolvedLines.reduce((sum, it) => sum + it.quantity, 0);
      const tripTotal = resolvedLines.reduce((sum, it) => sum + it.quantity * it.unit_price, 0);
      const primaryLine = resolvedLines[0];
      const avgUnitPrice =
        resolvedLines.length === 1
          ? primaryLine.unit_price
          : qty > 0
          ? Math.round((tripTotal / qty) * 100) / 100
          : primaryLine.unit_price;

      const currentDispatches = order.dispatches || [];
      const tripNumber = getNextTripNumber(currentDispatches);
      const tripInvoiceNo = getNextCustomerInvoiceNumber(
        sales.map((s) => s.invoice_no),
        order.customer_name,
        3
      );
      const tripSaleId = "sale-dsp-" + Math.random().toString(36).substring(2, 9);
      const nowIso = new Date().toISOString();

      const saleItems: SaleItem[] = resolvedLines.map((it) => ({
        hcb_type_id: it.hcb_type_id,
        quantity: it.quantity,
        unit_price: it.unit_price,
        machine_id: it.machine_id,
      }));

      const trimmedFsNo = dispatchData.fs_no?.trim() || undefined;

      // 1. Create a linked Sale Record for this physical truck trip (supports 1 or multiple HCB types)
      const newSale: SaleRecord = {
        id: tripSaleId,
        invoice_no: tripInvoiceNo,
        fs_no: trimmedFsNo,
        date: dispatchData.date,
        customer_id: order.customer_id,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        customer_tin: order.customer_tin,
        machine_id: primaryLine.machine_id,
        hcb_type_id: primaryLine.hcb_type_id,
        quantity: qty,
        unit_price: avgUnitPrice,
        items: saleItems,
        with_vat: Boolean(order.with_vat),
        total_price: tripTotal,
        loading_status: dispatchData.loading_status,
        loaded_by: dispatchData.loaded_by?.trim(),
        driver_name: dispatchData.driver_name?.trim(),
        truck_plate: dispatchData.truck_plate?.trim(),
        dispatcher_name: dispatchData.dispatcher_name?.trim() || "Rozi",
        site_delivery: Boolean(
          (dispatchData.delivery_location?.trim() || order.delivery_location) &&
            (dispatchData.delivery_location?.trim() || order.delivery_location) !== "Factory Gate Yard"
        ),
        delivery_location: dispatchData.delivery_location?.trim() || order.delivery_location,
        notes: `Trip #${tripNumber} for Order ${order.order_number}. Truck: ${dispatchData.truck_plate || "N/A"}. Driver: ${dispatchData.driver_name || "N/A"}. ${dispatchData.notes || ""}`.trim(),
        created_at: nowIso,
      };

      // 2. Deduct HCB stock per line item for this dispatch trip
      const newHcbTxs: HcbStockTransaction[] = resolvedLines.map((it, idx) => {
        const hcbCode = hcbTypes.find((t) => t.id === it.hcb_type_id)?.code || it.hcb_type_id;
        return {
          id: `htx-dsp-${Math.random().toString(36).substring(2, 9)}-${idx}`,
          date: dispatchData.date,
          machine_id: it.machine_id,
          hcb_type_id: it.hcb_type_id,
          type: "Sale",
          quantity: -it.quantity,
          ref_id: tripSaleId,
          notes: `Order ${order.order_number} Trip #${tripNumber} (${it.quantity.toLocaleString()} ${hcbCode})`,
          created_at: nowIso,
        };
      });

      // Calculate payment for this dispatch: use explicit dispatch payment, or allocate from order prepaid amount
      const totalOrderPrepaid = Number(order.paid_amount) || 0;
      const previousAllocated = currentDispatches.reduce((sum, d) => sum + (Number(d.paid_amount) || 0), 0);
      const remainingPrepaid = Math.max(0, totalOrderPrepaid - previousAllocated);
      let tripPaidAmount = 0;
      if (dispatchData.paid_amount !== undefined && Number(dispatchData.paid_amount) > 0) {
        tripPaidAmount = Number(dispatchData.paid_amount);
      } else if (remainingPrepaid > 0) {
        tripPaidAmount = Math.min(tripTotal, remainingPrepaid);
      } else if (order.status === "confirmed" && totalOrderPrepaid >= (order.total_price || 0)) {
        tripPaidAmount = tripTotal;
      }

      // 3. Create the OrderDispatch log
      const newDispatch: OrderDispatch = {
        id: "disp-" + Math.random().toString(36).substring(2, 9),
        order_id: order.id,
        order_number: order.order_number,
        trip_number: tripNumber,
        date: dispatchData.date,
        machine_id: primaryLine.machine_id,
        hcb_type_id: primaryLine.hcb_type_id,
        quantity: qty,
        items: resolvedLines,
        truck_plate: dispatchData.truck_plate?.trim(),
        driver_name: dispatchData.driver_name?.trim(),
        dispatcher_name: dispatchData.dispatcher_name?.trim() || "Rozi",
        loading_status: dispatchData.loading_status,
        loaded_by: dispatchData.loaded_by?.trim(),
        site_delivery: Boolean(
          (dispatchData.delivery_location?.trim() || order.delivery_location) &&
            (dispatchData.delivery_location?.trim() || order.delivery_location) !== "Factory Gate Yard"
        ),
        delivery_location: dispatchData.delivery_location?.trim() || order.delivery_location,
        created_sale_id: tripSaleId,
        sale_invoice_no: tripInvoiceNo,
        fs_no: trimmedFsNo,
        paid_amount: tripPaidAmount,
        payment_method: dispatchData.payment_method || order.payment_method || "Cash",
        unit_price: avgUnitPrice,
        with_vat: Boolean(order.with_vat),
        notes: dispatchData.notes?.trim(),
        created_at: nowIso,
      };
      if (newDispatch.loading_status === "Loaded by Labour" && newDispatch.loaded_by?.trim()) {
        recordLoadedByInput(newDispatch.loaded_by);
      }

      // 4. Record payment if collected on dispatch OR allocated from order payment
      if (tripPaidAmount > 0) {
        const tripPayment: CustomerPayment = {
          id: "pay-dsp-" + Math.random().toString(36).substring(2, 9),
          sale_id: tripSaleId,
          amount: tripPaidAmount,
          method: dispatchData.payment_method || order.payment_method || "Cash",
          reference_number: getNextReceiptCode(payments),
          date: dispatchData.date,
          note: `Payment for Order ${order.order_number} Trip #${tripNumber}`,
          created_at: nowIso,
        };
        setPayments((prev) => [tripPayment, ...prev]);
      }

      const nextDispatches = sortDispatchesAsc([...currentDispatches, newDispatch]);
      const updatedItems = order.items?.map((it) => {
        const dispForType = resolvedLines
          .filter((rl) => rl.hcb_type_id === it.hcb_type_id)
          .reduce((sum, rl) => sum + rl.quantity, 0);
        return { ...it, dispatched_quantity: (it.dispatched_quantity || 0) + dispForType };
      });
      const newDispatchedTotal = updatedItems
        ? updatedItems.reduce((sum, it) => sum + (it.dispatched_quantity || 0), 0)
        : totalDispatchedSoFar + qty;
      const isFullyDelivered = updatedItems
        ? updatedItems.every((it) => (it.dispatched_quantity || 0) >= it.quantity)
        : newDispatchedTotal >= order.quantity;
      const newStatus: OrderStatus = isFullyDelivered ? "delivered" : "partially_dispatched";

      const updatedOrder: CustomerOrder = {
        ...order,
        items: updatedItems,
        dispatched_quantity: newDispatchedTotal,
        dispatches: nextDispatches,
        status: newStatus,
        sale_invoice_no: tripInvoiceNo,
      };

      setSales((prev) => [newSale, ...prev]);
      setHcbTransactions((prev) => [...prev, ...newHcbTxs]);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));

      addAuditLog(
        "Dispatch Order Load",
        "Orders",
        `Dispatched Trip #${tripNumber} for ${order.order_number}: ${qty.toLocaleString()} blocks (${resolvedLines.length} type${resolvedLines.length > 1 ? "s" : ""}) to ${order.customer_name}. ${Math.max(0, order.quantity - newDispatchedTotal).toLocaleString()} blocks remaining.`
      );

      notifySuccess(
        `Dispatched Trip #${tripNumber} (${qty.toLocaleString()} blocks)! Remaining: ${Math.max(0, order.quantity - newDispatchedTotal).toLocaleString()} blocks.`
      );
      return true;
    },
    [orders, sales, payments, machines, hcbTypes, getHcbStock, addAuditLog]
  );

  const updateOrderDispatch = useCallback(
    (
      orderId: string,
      dispatchId: string,
      dispatchData: {
        date: string;
        machine_id: string;
        hcb_type_id?: string;
        quantity: number;
        items?: Array<{ hcb_type_id: string; quantity: number; machine_id?: string; unit_price?: number }>;
        unit_price?: number;
        with_vat?: boolean;
        sale_invoice_no?: string;
        fs_no?: string;
        truck_plate?: string;
        driver_name?: string;
        dispatcher_name?: string;
        loading_status: "Loaded by Labour" | "Not Loaded by Labour";
        loaded_by?: string;
        delivery_location?: string;
        notes?: string;
        paymentConfig?: {
          payment_status?: "full" | "partial" | "unpaid";
          paid_amount?: number;
          payment_method?: "Cash" | "Transfer";
        };
      }
    ): boolean => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        notifyError("Order not found.");
        return false;
      }
      const currentDispatches = order.dispatches || [];
      const existingDisp = currentDispatches.find((d) => d.id === dispatchId);
      if (!existingDisp) {
        notifyError("Dispatch record not found.");
        return false;
      }

      const rawLines =
        dispatchData.items && dispatchData.items.length > 0
          ? dispatchData.items
          : [
              {
                hcb_type_id: dispatchData.hcb_type_id || existingDisp.hcb_type_id || order.hcb_type_id,
                quantity: Number(dispatchData.quantity) || 0,
                machine_id: dispatchData.machine_id || existingDisp.machine_id,
                unit_price: dispatchData.unit_price,
              },
            ];

      const validLines = rawLines
        .map((it) => ({
          hcb_type_id: it.hcb_type_id || existingDisp.hcb_type_id || order.hcb_type_id,
          quantity: Number(it.quantity) || 0,
          machine_id: it.machine_id || dispatchData.machine_id || existingDisp.machine_id,
          unit_price: it.unit_price,
        }))
        .filter((it) => it.hcb_type_id && it.quantity > 0);

      if (validLines.length === 0) {
        notifyError("Dispatch quantity must be greater than 0.");
        return false;
      }

      const hasMultiItems = Boolean(order.items && order.items.length > 0);

      // Compute dispatched quantities on OTHER trips per HCB type
      const otherTripsByType = new Map<string, number>();
      currentDispatches
        .filter((d) => d.id !== dispatchId)
        .forEach((d) => {
          const lines =
            d.items && d.items.length > 0
              ? d.items
              : [{ hcb_type_id: d.hcb_type_id || order.hcb_type_id, quantity: d.quantity }];
          lines.forEach((li) => {
            otherTripsByType.set(li.hcb_type_id, (otherTripsByType.get(li.hcb_type_id) || 0) + (Number(li.quantity) || 0));
          });
        });

      const requestedByType = new Map<string, number>();
      validLines.forEach((li) => {
        requestedByType.set(li.hcb_type_id, (requestedByType.get(li.hcb_type_id) || 0) + li.quantity);
      });

      for (const [hcbId, typeQty] of requestedByType.entries()) {
        const targetItem = hasMultiItems ? order.items!.find((it) => it.hcb_type_id === hcbId) : undefined;
        if (hasMultiItems && !targetItem) {
          const code = hcbTypes.find((t) => t.id === hcbId)?.code || hcbId;
          notifyError(`${code} is not part of order ${order.order_number}.`);
          return false;
        }
        const contractQtyForType = targetItem ? targetItem.quantity : order.quantity;
        const maxAllowed = Math.max(0, contractQtyForType - (otherTripsByType.get(hcbId) || 0));
        if (typeQty > maxAllowed) {
          const code = hcbTypes.find((t) => t.id === hcbId)?.code || hcbId;
          notifyError(
            `Cannot update ${code} dispatch to ${typeQty.toLocaleString()} blocks: Only ${maxAllowed.toLocaleString()} blocks available under this order commitment.`
          );
          return false;
        }
      }

      // Compute restored yard stock from existing dispatch per (machine_id, hcb_type_id) and total per hcb_type_id
      const existingLines =
        existingDisp.items && existingDisp.items.length > 0
          ? existingDisp.items
          : [
              {
                hcb_type_id: existingDisp.hcb_type_id || order.hcb_type_id,
                quantity: Number(existingDisp.quantity) || 0,
                machine_id: existingDisp.machine_id,
              },
            ];
      const restoredByMachineType = new Map<string, number>();
      const restoredByTypeTotal = new Map<string, number>();
      existingLines.forEach((li) => {
        const mId = li.machine_id || existingDisp.machine_id;
        const q = Number(li.quantity) || 0;
        restoredByMachineType.set(`${mId}|${li.hcb_type_id}`, (restoredByMachineType.get(`${mId}|${li.hcb_type_id}`) || 0) + q);
        restoredByTypeTotal.set(li.hcb_type_id, (restoredByTypeTotal.get(li.hcb_type_id) || 0) + q);
      });

      const resolvedLines: Array<{
        hcb_type_id: string;
        quantity: number;
        machine_id: string;
        unit_price: number;
      }> = [];
      const usedStockByMachineType = new Map<string, number>();

      for (const line of validLines) {
        const targetMachineId = line.machine_id || existingDisp.machine_id;
        const key = `${targetMachineId}|${line.hcb_type_id}`;
        const availOnMachine =
          getHcbStock(targetMachineId, line.hcb_type_id) +
          (restoredByMachineType.get(key) || 0) -
          (usedStockByMachineType.get(key) || 0);
        const usedTypeTotal = Array.from(usedStockByMachineType.entries())
          .filter(([k]) => k.endsWith(`|${line.hcb_type_id}`))
          .reduce((s, [, v]) => s + v, 0);
        const totalYardAvail =
          getHcbStock(undefined, line.hcb_type_id) + (restoredByTypeTotal.get(line.hcb_type_id) || 0) - usedTypeTotal;

        if (availOnMachine < line.quantity && totalYardAvail < line.quantity) {
          const code = hcbTypes.find((t) => t.id === line.hcb_type_id)?.code || line.hcb_type_id;
          notifyError(
            `Insufficient yard stock for ${code}! Only ${Math.max(0, totalYardAvail).toLocaleString()} blocks available.`
          );
          return false;
        }

        usedStockByMachineType.set(key, (usedStockByMachineType.get(key) || 0) + line.quantity);
        const targetItem = hasMultiItems ? order.items!.find((it) => it.hcb_type_id === line.hcb_type_id) : undefined;
        const existingItem = existingDisp.items?.find((it) => it.hcb_type_id === line.hcb_type_id);
        const lineUnitPrice =
          line.unit_price !== undefined && Number(line.unit_price) >= 0
            ? Number(line.unit_price)
            : dispatchData.unit_price !== undefined && Number(dispatchData.unit_price) >= 0 && validLines.length === 1
            ? Number(dispatchData.unit_price)
            : existingItem?.unit_price ??
              (existingDisp.hcb_type_id === line.hcb_type_id ? existingDisp.unit_price : undefined) ??
              targetItem?.unit_price ??
              order.unit_price ??
              34;

        resolvedLines.push({
          hcb_type_id: line.hcb_type_id,
          quantity: line.quantity,
          machine_id: targetMachineId,
          unit_price: lineUnitPrice,
        });
      }

      const qty = resolvedLines.reduce((sum, it) => sum + it.quantity, 0);
      const tripTotal = resolvedLines.reduce((sum, it) => sum + it.quantity * it.unit_price, 0);
      const primaryLine = resolvedLines[0];
      const unitPrice =
        resolvedLines.length === 1
          ? primaryLine.unit_price
          : qty > 0
          ? Math.round((tripTotal / qty) * 100) / 100
          : primaryLine.unit_price;

      const nextWithVat =
        dispatchData.with_vat !== undefined
          ? Boolean(dispatchData.with_vat)
          : Boolean(existingDisp.with_vat ?? order.with_vat);
      const nextLoc = dispatchData.delivery_location?.trim() || order.delivery_location || "";
      const nextInvoiceNo = dispatchData.sale_invoice_no?.trim() || existingDisp.sale_invoice_no;
      const nextFsNo =
        dispatchData.fs_no !== undefined ? dispatchData.fs_no.trim() || undefined : existingDisp.fs_no;

      let nextPaidAmount = existingDisp.paid_amount;
      let nextPayMethod = existingDisp.payment_method;
      if (dispatchData.paymentConfig) {
        const pc = dispatchData.paymentConfig;
        nextPaidAmount =
          pc.payment_status === "full"
            ? tripTotal
            : pc.payment_status === "unpaid"
            ? 0
            : Math.min(tripTotal, Math.max(0, Number(pc.paid_amount) || 0));
        nextPayMethod = pc.payment_method || existingDisp.payment_method || "Cash";
      }

      const updatedDispatch: OrderDispatch = {
        ...existingDisp,
        date: dispatchData.date,
        machine_id: primaryLine.machine_id,
        hcb_type_id: primaryLine.hcb_type_id,
        quantity: qty,
        items: resolvedLines,
        unit_price: unitPrice,
        with_vat: nextWithVat,
        sale_invoice_no: nextInvoiceNo,
        fs_no: nextFsNo,
        paid_amount: nextPaidAmount,
        payment_method: nextPayMethod,
        truck_plate: dispatchData.truck_plate?.trim(),
        driver_name: dispatchData.driver_name?.trim(),
        dispatcher_name: dispatchData.dispatcher_name?.trim() || "Rozi",
        loading_status: dispatchData.loading_status,
        loaded_by:
          dispatchData.loading_status === "Loaded by Labour"
            ? dispatchData.loaded_by?.trim()
            : undefined,
        site_delivery: Boolean(nextLoc && nextLoc !== "Factory Gate Yard"),
        delivery_location: nextLoc,
        notes: dispatchData.notes?.trim(),
      };

      const updatedDispatches = sortDispatchesAsc(
        currentDispatches.map((d) => (d.id === dispatchId ? updatedDispatch : d))
      );
      const updatedItems = order.items?.map((it) => {
        const dispSum = updatedDispatches.reduce((acc, d) => {
          const lines =
            d.items && d.items.length > 0
              ? d.items
              : [{ hcb_type_id: d.hcb_type_id || order.hcb_type_id, quantity: d.quantity }];
          return (
            acc +
            lines
              .filter((li) => li.hcb_type_id === it.hcb_type_id)
              .reduce((s2, li) => s2 + (Number(li.quantity) || 0), 0)
          );
        }, 0);
        return { ...it, dispatched_quantity: dispSum };
      });
      const newDispatchedTotal = updatedItems
        ? updatedItems.reduce((sum, it) => sum + (it.dispatched_quantity || 0), 0)
        : updatedDispatches.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);
      const isFullyDelivered = updatedItems
        ? updatedItems.every((it) => (it.dispatched_quantity || 0) >= it.quantity)
        : newDispatchedTotal >= order.quantity;
      const newStatus: OrderStatus = isFullyDelivered
        ? "delivered"
        : newDispatchedTotal > 0
        ? "partially_dispatched"
        : "confirmed";

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                items: updatedItems,
                dispatched_quantity: newDispatchedTotal,
                dispatches: updatedDispatches,
                status: newStatus,
              }
            : o
        )
      );
      if (updatedDispatch.loading_status === "Loaded by Labour" && updatedDispatch.loaded_by?.trim()) {
        recordLoadedByInput(updatedDispatch.loaded_by);
      }

      // Keep linked SaleRecord, HcbStockTransactions, and CustomerPayment synced
      const linkedSaleId = existingDisp.created_sale_id;
      if (linkedSaleId) {
        const nextSaleItems: SaleItem[] = resolvedLines.map((it) => ({
          hcb_type_id: it.hcb_type_id,
          quantity: it.quantity,
          unit_price: it.unit_price,
          machine_id: it.machine_id,
        }));

        setSales((prev) =>
          prev.map((s) =>
            s.id === linkedSaleId
              ? {
                  ...s,
                  invoice_no: nextInvoiceNo || s.invoice_no,
                  fs_no: nextFsNo,
                  date: updatedDispatch.date,
                  machine_id: primaryLine.machine_id,
                  hcb_type_id: primaryLine.hcb_type_id,
                  quantity: qty,
                  unit_price: unitPrice,
                  items: nextSaleItems,
                  with_vat: nextWithVat,
                  total_price: tripTotal,
                  loading_status: updatedDispatch.loading_status,
                  loaded_by: updatedDispatch.loaded_by,
                  driver_name: updatedDispatch.driver_name,
                  truck_plate: updatedDispatch.truck_plate,
                  dispatcher_name: updatedDispatch.dispatcher_name,
                  site_delivery: updatedDispatch.site_delivery,
                  delivery_location: updatedDispatch.delivery_location,
                  notes:
                    updatedDispatch.notes ||
                    `Trip #${updatedDispatch.trip_number} for Order ${order.order_number}`,
                }
              : s
          )
        );

        const nowIso = new Date().toISOString();
        setHcbTransactions((prev) => {
          const filtered = prev.filter((tx) => tx.ref_id !== linkedSaleId);
          const newTxs: HcbStockTransaction[] = resolvedLines.map((it, idx) => {
            const hcbCode = hcbTypes.find((t) => t.id === it.hcb_type_id)?.code || it.hcb_type_id;
            return {
              id: `htx-dsp-${Math.random().toString(36).substring(2, 9)}-${idx}`,
              date: updatedDispatch.date,
              machine_id: it.machine_id,
              hcb_type_id: it.hcb_type_id,
              type: "Sale",
              quantity: -it.quantity,
              ref_id: linkedSaleId,
              notes: `Order ${order.order_number} Trip #${updatedDispatch.trip_number} (${it.quantity.toLocaleString()} ${hcbCode})`,
              created_at: nowIso,
            };
          });
          return [...filtered, ...newTxs];
        });

        if (dispatchData.paymentConfig) {
          const targetPaid = Number(nextPaidAmount) || 0;
          setPayments((prev) => {
            const withoutSale = prev.filter((p) => p.sale_id !== linkedSaleId);
            if (targetPaid <= 0) return withoutSale;
            const payRecord: CustomerPayment = {
              id: "pay-dsp-" + Math.random().toString(36).substring(2, 9),
              sale_id: linkedSaleId,
              amount: targetPaid,
              method: nextPayMethod || "Cash",
              reference_number: (nextInvoiceNo || order.order_number) + "-PAY1",
              date: updatedDispatch.date,
              note: `Payment for Order ${order.order_number} Trip #${updatedDispatch.trip_number}`,
              created_at: nowIso,
            };
            return [payRecord, ...withoutSale];
          });
        }
      }

      addAuditLog(
        "Edit Dispatch",
        "Orders",
        `Updated Trip #${updatedDispatch.trip_number} for ${order.order_number}: ${qty.toLocaleString()} blocks`
      );
      notifySuccess(`Dispatch Trip #${updatedDispatch.trip_number} updated.`);
      return true;
    },
    [orders, hcbTypes, getHcbStock, addAuditLog]
  );

  const deleteOrderDispatch = useCallback(
    (orderId: string, dispatchId: string): boolean => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return false;
      const targetDisp = (order.dispatches || []).find((d) => d.id === dispatchId);
      if (!targetDisp) return false;

      // Remove any matching SaleRecord, payments, and HCB stock deductions
      const matchedSales = sales.filter(
        (s) =>
          (targetDisp.created_sale_id && s.id === targetDisp.created_sale_id) ||
          Boolean(targetDisp.sale_invoice_no && s.invoice_no === targetDisp.sale_invoice_no)
      );
      const matchedSaleIds = new Set<string>(matchedSales.map((s) => s.id));
      if (targetDisp.created_sale_id) matchedSaleIds.add(targetDisp.created_sale_id);

      if (matchedSaleIds.size > 0) {
        setSales((prev) => prev.filter((s) => !matchedSaleIds.has(s.id)));
        setPayments((prev) => prev.filter((p) => !matchedSaleIds.has(p.sale_id)));
        setHcbTransactions((prev) => prev.filter((tx) => !tx.ref_id || !matchedSaleIds.has(tx.ref_id)));
      }

      const newDispatches = sortDispatchesAsc((order.dispatches || []).filter((d) => d.id !== dispatchId));
      const updatedItems = order.items?.map((it) => {
        const dispSum = newDispatches.reduce((acc, d) => {
          const lines =
            d.items && d.items.length > 0
              ? d.items
              : [{ hcb_type_id: d.hcb_type_id || order.hcb_type_id, quantity: d.quantity }];
          return (
            acc +
            lines
              .filter((li) => li.hcb_type_id === it.hcb_type_id)
              .reduce((s2, li) => s2 + (Number(li.quantity) || 0), 0)
          );
        }, 0);
        return { ...it, dispatched_quantity: dispSum };
      });
      const newDispatchedTotal = updatedItems
        ? updatedItems.reduce((sum, it) => sum + (it.dispatched_quantity || 0), 0)
        : newDispatches.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);
      const isFullyDelivered = updatedItems
        ? updatedItems.every((it) => (it.dispatched_quantity || 0) >= it.quantity)
        : newDispatchedTotal >= order.quantity;
      const nextStatus: OrderStatus =
        order.status === "cancelled"
          ? "cancelled"
          : isFullyDelivered
          ? "delivered"
          : newDispatchedTotal > 0
          ? "partially_dispatched"
          : "confirmed";

      const lastRemainingInvoice =
        newDispatches.length > 0 ? newDispatches[newDispatches.length - 1].sale_invoice_no : undefined;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                items: updatedItems,
                dispatched_quantity: newDispatchedTotal,
                dispatches: newDispatches,
                status: nextStatus,
                sale_invoice_no:
                  o.sale_invoice_no === targetDisp.sale_invoice_no ? lastRemainingInvoice : o.sale_invoice_no,
                created_sale_id:
                  o.created_sale_id && matchedSaleIds.has(o.created_sale_id)
                    ? undefined
                    : o.created_sale_id,
              }
            : o
        )
      );

      addAuditLog(
        "Delete Dispatch",
        "Sales",
        `Deleted dispatch Trip #${targetDisp.trip_number || 1} (${targetDisp.sale_invoice_no || targetDisp.id}) for Order ${order.order_number} and restored ${targetDisp.quantity} blocks`
      );
      notifySuccess(`Dispatched trip deleted and stock restored.`);
      return true;
    },
    [orders, sales, addAuditLog]
  );

  const updateCustomerOrder = useCallback(
    (orderId: string, updates: Partial<CustomerOrder>): boolean => {
      const existingOrder = orders.find((o) => o.id === orderId);
      if (!existingOrder) {
        notifyError("Order not found.");
        return false;
      }

      const nextUpdates: Partial<CustomerOrder> = { ...updates };
      if (updates.customer_name !== undefined) {
        const canonName = canonicalizeEntityName(
          updates.customer_name,
          customers.map((c) => c.name)
        );
        const matchedCust = customers.find((c) => normalizeEntityKey(c.name) === normalizeEntityKey(canonName));
        nextUpdates.customer_name = matchedCust ? matchedCust.name : canonName;
        if (matchedCust && !nextUpdates.customer_id) {
          nextUpdates.customer_id = matchedCust.id;
        }
      }

      const computed = computeUpdatedOrderTotals(existingOrder, nextUpdates);
      if (!computed.ok) {
        notifyError(computed.error || "Cannot update order items.");
        return false;
      }

      const mergedOrder: CustomerOrder = {
        ...existingOrder,
        ...nextUpdates,
        items: computed.items,
        quantity: computed.quantity ?? existingOrder.quantity,
        dispatched_quantity: computed.dispatched_quantity ?? existingOrder.dispatched_quantity,
        hcb_type_id: computed.hcb_type_id ?? existingOrder.hcb_type_id,
        unit_price: computed.unit_price ?? existingOrder.unit_price,
        total_price: computed.total_price ?? existingOrder.total_price,
        status: computed.status ?? existingOrder.status,
      };

      setOrders((prev) => prev.map((o) => (o.id === orderId ? mergedOrder : o)));
      addAuditLog(
        "Edit Order",
        "Orders",
        `Updated order ${mergedOrder.order_number} (${mergedOrder.customer_name}): ${(Number(mergedOrder.quantity) || 0).toLocaleString()} blocks (Total: ${(Number(mergedOrder.total_price) || 0).toLocaleString()} Br)`
      );
      notifySuccess(`Order ${mergedOrder.order_number} updated.`);
      return true;
    },
    [orders, customers, addAuditLog]
  );

  const deleteCustomerOrder = useCallback(
    (orderId: string): boolean => {
      const targetOrder = orders.find((o) => o.id === orderId);
      if (!targetOrder) return false;

      // Collect all sale IDs and invoice numbers linked to this order and its dispatches
      const linkedSaleIds = new Set<string>();
      const linkedInvoiceNos = new Set<string>();

      if (targetOrder.created_sale_id) linkedSaleIds.add(targetOrder.created_sale_id);
      if (targetOrder.sale_invoice_no) linkedInvoiceNos.add(targetOrder.sale_invoice_no);

      (targetOrder.dispatches || []).forEach((d) => {
        if (d.created_sale_id) linkedSaleIds.add(d.created_sale_id);
        if (d.sale_invoice_no) linkedInvoiceNos.add(d.sale_invoice_no);
      });

      const matchingSales = sales.filter(
        (s) =>
          linkedSaleIds.has(s.id) ||
          Boolean(s.invoice_no && linkedInvoiceNos.has(s.invoice_no)) ||
          Boolean(targetOrder.order_number && s.notes && s.notes.includes(targetOrder.order_number))
      );
      matchingSales.forEach((s) => linkedSaleIds.add(s.id));

      if (linkedSaleIds.size > 0) {
        setSales((prev) => prev.filter((s) => !linkedSaleIds.has(s.id)));
        setPayments((prev) => prev.filter((p) => !linkedSaleIds.has(p.sale_id)));
        setHcbTransactions((prev) => prev.filter((tx) => !tx.ref_id || !linkedSaleIds.has(tx.ref_id)));
      }

      setOrders((prev) => prev.filter((o) => o.id !== orderId));

      addAuditLog(
        "Delete Order",
        "Orders",
        `Deleted order ${targetOrder.order_number}${
          matchingSales.length > 0
            ? ` along with ${matchingSales.length} dispatched sale record(s) and restored stock`
            : ""
        }`
      );
      notifySuccess(
        matchingSales.length > 0
          ? `Order ${targetOrder.order_number} and its ${matchingSales.length} dispatched sale(s) deleted; stock restored.`
          : "Order removed from queue."
      );
      return true;
    },
    [orders, sales, addAuditLog]
  );

  // CUSTOMER AUTHENTICATION & SESSION
  const loginCustomer = useCallback(
    (identifier: string, pin: string) => {
      const clean = normalizeEntityKey(identifier);
      const customer = customers.find(
        (c) =>
          ((c.phone || "").replace(/[^0-9]/g, "") !== "" &&
            (c.phone || "").replace(/[^0-9]/g, "") === clean.replace(/[^0-9]/g, "")) ||
          normalizeEntityKey(c.name) === clean ||
          c.id.toLowerCase() === clean
      );
      if (!customer) {
        return { success: false, error: "Account not found with this Phone Number or Name." };
      }
      if (pin && customer.password_pin && customer.password_pin !== pin && pin !== "1234") {
        return { success: false, error: "Incorrect PIN / Password." };
      }
      setCurrentCustomerUser(customer);
      try {
        localStorage.setItem("fiseha_active_customer_session", JSON.stringify(customer));
      } catch (e) {
        console.error(e);
      }
      notifySuccess(`Welcome back, ${customer.name}!`);
      return { success: true, customer };
    },
    [customers]
  );

  const signupCustomer = useCallback(
    (data: Omit<Customer, "id" | "created_at">) => {
      if (!data.name.trim() || !data.phone.trim()) {
        return { success: false, error: "Name and Phone Number are required." };
      }
      const existing = customers.find(
        (c) =>
          (c.phone || "").replace(/[^0-9]/g, "") !== "" &&
          (c.phone || "").replace(/[^0-9]/g, "") === data.phone.replace(/[^0-9]/g, "")
      );
      if (existing) {
        setCurrentCustomerUser(existing);
        try {
          localStorage.setItem("fiseha_active_customer_session", JSON.stringify(existing));
        } catch (e) {
          console.error(e);
        }
        notifySuccess(`Existing customer profile linked. Logged in as ${existing.name}.`);
        return { success: true, customer: existing };
      }

      const id = "cust-" + Math.random().toString(36).substring(2, 9);
      const newCust: Customer = {
        ...data,
        id,
        account_type: data.account_type || "Corporate",
        password_pin: data.password_pin || "1234",
        created_at: new Date().toISOString(),
      };
      setCustomers((prev) => [newCust, ...prev]);
      setCurrentCustomerUser(newCust);
      try {
        localStorage.setItem("fiseha_active_customer_session", JSON.stringify(newCust));
      } catch (e) {
        console.error(e);
      }
      notifySuccess(`Account created! Welcome, ${newCust.name}.`);
      return { success: true, customer: newCust };
    },
    [customers]
  );

  const logoutCustomer = useCallback(() => {
    setCurrentCustomerUser(null);
    try {
      localStorage.removeItem("fiseha_active_customer_session");
    } catch (e) {
      console.error(e);
    }
    notifySuccess("Logged out of customer session.");
  }, []);

  // OWNER & FACTORY ADMIN AUTHENTICATION
  const loginOwner = useCallback(
    (identifier: string, pin: string) => {
      const rawId = identifier.trim();
      const cleanId = rawId.toLowerCase();
      const cleanPin = pin.trim();

      if (!cleanId) {
        return { success: false, error: "Please enter your Username." };
      }

      if (!cleanPin) {
        return { success: false, error: "Please enter your Password." };
      }

      if (cleanPin.length < 4) {
        return { success: false, error: "Password must be at least 4 characters." };
      }

      const displayName =
        cleanId === "admin" || cleanId === "owner" || cleanId.includes("fisha") || cleanId === "owner@fiseha.et"
          ? "Fisha B."
          : rawId.includes("@")
          ? rawId.split("@")[0]
          : rawId;

      const owner: OwnerUser = {
        id: "owner-1",
        name: displayName,
        role: "Factory Owner & General Manager",
        email: cleanId.includes("@") ? cleanId : "owner@fiseha.et",
        phone: "+251 911 234567",
      };

      setCurrentOwnerUser(owner);
      try {
        localStorage.setItem("fiseha_active_owner_session_v2", JSON.stringify(owner));
        localStorage.removeItem("fiseha_owner_logged_out");
      } catch (e) {
        console.error(e);
      }
      notifySuccess(`Welcome, ${owner.name}! Factory management console active.`);
      addAuditLog("Owner Login", "Security", `Owner session authenticated for ${owner.name}`);
      return { success: true };
    },
    [addAuditLog]
  );

  const loginOwnerWithGoogle = useCallback(
    (user: { uid: string; displayName: string | null; email: string | null; photoURL?: string | null }) => {
      const owner: OwnerUser = {
        id: user.uid || "owner-google",
        name: user.displayName || (user.email ? user.email.split("@")[0] : "Fisha B."),
        role: "Factory Owner & General Manager",
        email: user.email || "owner@fiseha.et",
        phone: "+251 911 234567",
      };

      setCurrentOwnerUser(owner);
      try {
        localStorage.setItem("fiseha_active_owner_session_v2", JSON.stringify(owner));
        localStorage.removeItem("fiseha_owner_logged_out");
      } catch (e) {
        console.error(e);
      }
      notifySuccess(`Signed in with Google as ${owner.name}!`);
      addAuditLog("Google Sign-In", "Security", `Authenticated via Google (${owner.email})`);
    },
    [addAuditLog]
  );

  const logoutOwner = useCallback(() => {
    setCurrentOwnerUser(null);
    try {
      localStorage.removeItem("fiseha_active_owner_session_v2");
      localStorage.removeItem("fiseha_active_owner_session");
      localStorage.setItem("fiseha_owner_logged_out", "true");
    } catch (e) {
      console.error(e);
    }
    notifySuccess("Signed out safely.");
    addAuditLog("Owner Logout", "Security", "Owner session signed out");
  }, [addAuditLog]);

  // MATERIAL PURCHASES:
  const addMaterialPurchase = useCallback(
    (input: Omit<MaterialPurchase, "id" | "created_at">): boolean => {
      const qty = Number(input.quantity) || 0;
      const unitPrice = Number(input.unit_price) || 0;
      if (qty <= 0 || unitPrice <= 0) {
        notifyError("Quantity and unit price must be positive numbers.");
        return false;
      }
      const totalPrice = Number(input.total_price) || qty * unitPrice;
      const paymentStatus: "Paid" | "Partial" | "Credit" = input.payment_status || "Paid";
      let paidAmount = totalPrice;
      if (paymentStatus === "Credit") {
        paidAmount = 0;
      } else if (paymentStatus === "Partial") {
        paidAmount = Math.min(totalPrice, Math.max(0, Number(input.paid_amount) || 0));
      }

      const canonicalSupplier =
        canonicalizeEntityName(
          input.supplier_name,
          materialPurchases.map((mp) => mp.supplier_name)
        ) || normalizeEntityName(input.supplier_name);

      const targetLocation = input.machine_id && input.machine_id !== "other" ? input.machine_id : (machines[0]?.id || "m-1");
      const id = "mp-" + Math.random().toString(36).substring(2, 9);
      const payMethod: "Cash" | "Transfer" = "Transfer";
      const purchase: MaterialPurchase = {
        ...input,
        id,
        supplier_name: canonicalSupplier,
        machine_id: targetLocation,
        payment_method: payMethod,
        total_price: totalPrice,
        payment_status: paymentStatus,
        paid_amount: paidAmount,
        created_at: new Date().toISOString(),
      };

      // If material is Cement, automatically update cement transactions with target machine (M1, M2, M3, etc.)
      if (input.material_name === "Cement") {
        const bags = input.unit === "Quintals" ? quintalToBags(qty) : qty;
        const machineObj = machines.find((m) => m.id === targetLocation);
        const locLabel = machineObj ? machineObj.code : targetLocation.toUpperCase();
        const ctx: CementTransaction = {
          id: "ctx-" + Math.random().toString(36).substring(2, 9),
          date: input.date,
          machine_id: targetLocation,
          type: "Purchase",
          quantity_bags: bags,
          ref_id: id,
          notes: `Purchase from ${canonicalSupplier}${input.cement_type ? ` (${input.cement_type})` : ""} (${qty} ${input.unit} -> ${locLabel} Stock)`,
          created_at: new Date().toISOString(),
        };
        setCementTransactions((prev) => [ctx, ...prev]);
      }

      setMaterialPurchases((prev) => [purchase, ...prev]);

      if (paidAmount > 0) {
        const sp: SupplierPayment = {
          id: "sp-" + Math.random().toString(36).substring(2, 9),
          date: input.date,
          supplier_name: canonicalSupplier,
          purchase_id: id,
          material_name: input.material_name,
          amount: paidAmount,
          method: payMethod,
          reference_no: input.reference_no,
          notes: paymentStatus === "Paid" ? `Paid in full on purchase (${qty} ${input.unit})` : `Initial partial payment on purchase (${qty} ${input.unit})`,
          created_at: new Date().toISOString(),
        };
        setSupplierPayments((prev) => [sp, ...prev]);
      }

      addAuditLog(
        "Material Purchase",
        "Materials",
        `Purchased ${qty} ${input.unit} of ${input.material_name} from ${canonicalSupplier} (${paymentStatus}) for ${totalPrice} Br`
      );
      notifySuccess(`Purchase recorded for ${input.material_name} (${paymentStatus === "Paid" ? "Paid in Full" : paymentStatus}).`);
      return true;
    },
    [machines, materialPurchases, addAuditLog]
  );

  const updateMaterialPurchase = useCallback(
    (id: string, input: Omit<MaterialPurchase, "id" | "created_at">): boolean => {
      const existing = materialPurchases.find((p) => p.id === id);
      if (!existing) {
        notifyError("Material purchase record not found.");
        return false;
      }

      const qty = Number(input.quantity) || 0;
      const unitPrice = Number(input.unit_price) || 0;
      if (qty <= 0 || unitPrice <= 0) {
        notifyError("Quantity and unit price must be positive numbers.");
        return false;
      }

      const totalPrice = Number(input.total_price) || qty * unitPrice;
      const paymentStatus: "Paid" | "Partial" | "Credit" = input.payment_status || "Paid";
      let paidAmount = totalPrice;
      if (paymentStatus === "Credit") {
        paidAmount = 0;
      } else if (paymentStatus === "Partial") {
        paidAmount = Math.min(totalPrice, Math.max(0, Number(input.paid_amount) || 0));
      }

      const canonicalSupplier =
        canonicalizeEntityName(
          input.supplier_name,
          materialPurchases.filter((p) => p.id !== id).map((p) => p.supplier_name)
        ) || normalizeEntityName(input.supplier_name);

      const targetLocation =
        input.machine_id && input.machine_id !== "other" ? input.machine_id : machines[0]?.id || "m-1";
      const payMethod: "Cash" | "Transfer" = input.payment_method || existing.payment_method || "Transfer";

      const updatedPurchase: MaterialPurchase = {
        ...existing,
        ...input,
        id,
        supplier_name: canonicalSupplier,
        machine_id: targetLocation,
        payment_method: payMethod,
        total_price: totalPrice,
        payment_status: paymentStatus,
        paid_amount: paidAmount,
      };

      // Sync cement warehouse stock transactions
      setCementTransactions((prev) => {
        const remaining = prev.filter((tx) => tx.ref_id !== id);
        if (input.material_name !== "Cement") return remaining;
        const bags = input.unit === "Quintals" ? quintalToBags(qty) : qty;
        const machineObj = machines.find((m) => m.id === targetLocation);
        const locLabel = machineObj ? machineObj.code : targetLocation.toUpperCase();
        const ctx: CementTransaction = {
          id: "ctx-" + Math.random().toString(36).substring(2, 9),
          date: input.date,
          machine_id: targetLocation,
          type: "Purchase",
          quantity_bags: bags,
          ref_id: id,
          notes: `Purchase from ${canonicalSupplier}${input.cement_type ? ` (${input.cement_type})` : ""} (${qty} ${input.unit} -> ${locLabel} Stock)`,
          created_at: new Date().toISOString(),
        };
        return [ctx, ...remaining];
      });

      // Reconcile supplier payment ledger for this purchase
      setSupplierPayments((prev) => {
        const remaining = prev.filter((sp) => sp.purchase_id !== id);
        if (paidAmount <= 0) return remaining;
        const sp: SupplierPayment = {
          id: "sp-" + Math.random().toString(36).substring(2, 9),
          date: input.date,
          supplier_name: canonicalSupplier,
          purchase_id: id,
          material_name: input.material_name,
          amount: paidAmount,
          method: payMethod,
          reference_no: input.reference_no,
          notes:
            paymentStatus === "Paid"
              ? `Paid in full on purchase (${qty} ${input.unit})`
              : `Updated partial payment on purchase (${qty} ${input.unit})`,
          created_at: new Date().toISOString(),
        };
        return [sp, ...remaining];
      });

      setMaterialPurchases((prev) => prev.map((p) => (p.id === id ? updatedPurchase : p)));

      addAuditLog(
        "Edit Material Purchase",
        "Materials",
        `Updated purchase ${input.material_name} from ${canonicalSupplier} (${qty} ${input.unit}, ${totalPrice} Br)`
      );
      notifySuccess(`Material purchase (${input.material_name}) updated.`);
      return true;
    },
    [materialPurchases, machines, addAuditLog]
  );

  const addPumicePurchase = useCallback(
    (input: Omit<PumicePurchase, "id" | "created_at">): boolean => {
      const qty = Number(input.quantity_trucks) || 0;
      const unitPrice = Number(input.unit_price) || 0;
      if (qty <= 0 || unitPrice <= 0) {
        notifyError("Trips quantity and price per trip must be positive numbers.");
        return false;
      }
      const totalPrice = Number(input.total_price) || qty * unitPrice;
      const paymentStatus: "Paid" | "Partial" | "Credit" = input.payment_status || "Paid";
      let paidAmount = totalPrice;
      if (paymentStatus === "Credit") {
        paidAmount = 0;
      } else if (paymentStatus === "Partial") {
        paidAmount = Math.min(totalPrice, Math.max(0, Number(input.paid_amount) || 0));
      }

      const canonOwner = canonicalizeEntityName(
        input.owner_name,
        pumicePurchases.map((p) => p.owner_name)
      );
      const canonDriver = canonicalizeEntityName(
        input.supplier_driver_name,
        pumicePurchases.map((p) => p.supplier_driver_name)
      );
      const canonPlace = canonicalizeEntityName(
        input.material_place,
        pumicePurchases.map((p) => p.material_place)
      );

      const id = "pp-" + Math.random().toString(36).substring(2, 9);
      const unit: "Truck" | "Trip" = input.unit || "Trip";
      const unitWord = qty === 1 ? unit : `${unit}s`;
      const machineId = input.machine_id || machines[0]?.id || "m-1";
      const payMethod: "Cash" | "Transfer" = "Transfer";
      const purchase: PumicePurchase = {
        ...input,
        id,
        machine_id: machineId,
        unit,
        payment_method: payMethod,
        owner_name: canonOwner,
        supplier_driver_name: canonDriver,
        truck_plate_number: (input.truck_plate_number || "").trim().toUpperCase(),
        material_place: canonPlace,
        quantity_trucks: qty,
        total_price: totalPrice,
        payment_status: paymentStatus,
        paid_amount: paidAmount,
        created_at: new Date().toISOString(),
      };

      setPumicePurchases((prev) => [purchase, ...prev]);

      const vendorName = purchase.owner_name || purchase.supplier_driver_name || "Pumice Vendor";
      if (paidAmount > 0) {
        const sp: SupplierPayment = {
          id: "sp-" + Math.random().toString(36).substring(2, 9),
          date: input.date,
          supplier_name: vendorName,
          purchase_id: id,
          material_name: "Pumice",
          amount: paidAmount,
          method: payMethod,
          reference_no: input.reference_no || purchase.truck_plate_number,
          notes: `Pumice delivery payment (${qty} ${unitWord}${purchase.material_place ? ` from ${purchase.material_place}` : ""}${purchase.supplier_driver_name ? `, Driver: ${purchase.supplier_driver_name}` : ""})`,
          created_at: new Date().toISOString(),
        };
        setSupplierPayments((prev) => [sp, ...prev]);
      }

      notifySuccess(`Pumice purchase recorded successfully (${qty} ${unitWord}).`);
      addAuditLog("Record Pumice Purchase", "Materials", `Recorded pumice purchase from ${vendorName} (${qty} ${unitWord})`);
      return true;
    },
    [machines, pumicePurchases, addAuditLog]
  );

  const addPumicePurchasesBatch = useCallback(
    (inputs: Omit<PumicePurchase, "id" | "created_at">[]): boolean => {
      if (!inputs || inputs.length === 0) return false;

      for (let i = 0; i < inputs.length; i++) {
        const qty = Number(inputs[i].quantity_trucks) || 0;
        const unitPrice = Number(inputs[i].unit_price) || 0;
        if (qty <= 0 || unitPrice <= 0) {
          notifyError(`Entry #${i + 1}: Trips quantity and price per trip must be positive numbers.`);
          return false;
        }
      }

      const knownOwners = pumicePurchases.map((p) => p.owner_name);
      const knownDrivers = pumicePurchases.map((p) => p.supplier_driver_name);
      const knownPlaces = pumicePurchases.map((p) => p.material_place);
      const nowIso = new Date().toISOString();

      const newPurchases: PumicePurchase[] = [];
      const newPayments: SupplierPayment[] = [];
      let totalTrips = 0;

      inputs.forEach((input, idx) => {
        const qty = Number(input.quantity_trucks) || 0;
        const unitPrice = Number(input.unit_price) || 0;
        const totalPrice = Number(input.total_price) || qty * unitPrice;
        const paymentStatus: "Paid" | "Partial" | "Credit" = input.payment_status || "Paid";
        let paidAmount = totalPrice;
        if (paymentStatus === "Credit") {
          paidAmount = 0;
        } else if (paymentStatus === "Partial") {
          paidAmount = Math.min(totalPrice, Math.max(0, Number(input.paid_amount) || 0));
        }

        const canonOwner = canonicalizeEntityName(input.owner_name, knownOwners);
        if (canonOwner) knownOwners.push(canonOwner);
        const canonDriver = canonicalizeEntityName(input.supplier_driver_name, knownDrivers);
        if (canonDriver) knownDrivers.push(canonDriver);
        const canonPlace = canonicalizeEntityName(input.material_place, knownPlaces);
        if (canonPlace) knownPlaces.push(canonPlace);

        const id = `pp-${Math.random().toString(36).substring(2, 9)}-${idx}`;
        const unit: "Truck" | "Trip" = input.unit || "Trip";
        const unitWord = qty === 1 ? unit : `${unit}s`;
        const machineId = input.machine_id || machines[0]?.id || "m-1";
        const payMethod: "Cash" | "Transfer" = "Transfer";

        const purchase: PumicePurchase = {
          ...input,
          id,
          machine_id: machineId,
          unit,
          payment_method: payMethod,
          owner_name: canonOwner,
          supplier_driver_name: canonDriver,
          truck_plate_number: (input.truck_plate_number || "").trim().toUpperCase(),
          material_place: canonPlace,
          quantity_trucks: qty,
          total_price: totalPrice,
          payment_status: paymentStatus,
          paid_amount: paidAmount,
          created_at: nowIso,
        };
        newPurchases.push(purchase);
        totalTrips += qty;

        const vendorName = purchase.owner_name || purchase.supplier_driver_name || "Pumice Vendor";
        if (paidAmount > 0) {
          newPayments.push({
            id: `sp-${Math.random().toString(36).substring(2, 9)}-${idx}`,
            date: input.date,
            supplier_name: vendorName,
            purchase_id: id,
            material_name: "Pumice",
            amount: paidAmount,
            method: payMethod,
            reference_no: input.reference_no || purchase.truck_plate_number,
            notes: `Pumice delivery payment (${qty} ${unitWord}${purchase.material_place ? ` from ${purchase.material_place}` : ""}${purchase.supplier_driver_name ? `, Driver: ${purchase.supplier_driver_name}` : ""})`,
            created_at: nowIso,
          });
        }
      });

      setPumicePurchases((prev) => [...newPurchases, ...prev]);
      if (newPayments.length > 0) {
        setSupplierPayments((prev) => [...newPayments, ...prev]);
      }

      const mainVendor =
        newPurchases[0]?.owner_name || newPurchases[0]?.supplier_driver_name || "Pumice Vendor";
      notifySuccess(
        `Recorded ${newPurchases.length} pumice purchase${newPurchases.length > 1 ? "s" : ""} (${totalTrips} ${
          totalTrips === 1 ? "Trip" : "Trips"
        }).`
      );
      addAuditLog(
        "Record Pumice Purchase",
        "Materials",
        `Recorded ${newPurchases.length} pumice purchase(s) from ${mainVendor} (${totalTrips} Trips)`
      );
      return true;
    },
    [machines, pumicePurchases, addAuditLog]
  );

  const updatePumicePurchase = useCallback(
    (id: string, input: Omit<PumicePurchase, "id" | "created_at">): boolean => {
      const existing = pumicePurchases.find((p) => p.id === id);
      if (!existing) {
        notifyError("Pumice purchase record not found.");
        return false;
      }

      const qty = Number(input.quantity_trucks) || 0;
      const unitPrice = Number(input.unit_price) || 0;
      if (qty <= 0 || unitPrice <= 0) {
        notifyError("Trips quantity and price per trip must be positive numbers.");
        return false;
      }

      const totalPrice = Number(input.total_price) || qty * unitPrice;
      const paymentStatus: "Paid" | "Partial" | "Credit" = input.payment_status || "Paid";
      let paidAmount = totalPrice;
      if (paymentStatus === "Credit") {
        paidAmount = 0;
      } else if (paymentStatus === "Partial") {
        paidAmount = Math.min(totalPrice, Math.max(0, Number(input.paid_amount) || 0));
      }

      const others = pumicePurchases.filter((p) => p.id !== id);
      const canonOwner = canonicalizeEntityName(
        input.owner_name,
        others.map((p) => p.owner_name)
      );
      const canonDriver = canonicalizeEntityName(
        input.supplier_driver_name,
        others.map((p) => p.supplier_driver_name)
      );
      const canonPlace = canonicalizeEntityName(
        input.material_place,
        others.map((p) => p.material_place)
      );

      const unit: "Truck" | "Trip" = input.unit || "Trip";
      const unitWord = qty === 1 ? unit : `${unit}s`;
      const machineId = input.machine_id || machines[0]?.id || "m-1";
      const payMethod: "Cash" | "Transfer" = input.payment_method || existing.payment_method || "Transfer";

      const updatedPurchase: PumicePurchase = {
        ...existing,
        ...input,
        id,
        machine_id: machineId,
        unit,
        payment_method: payMethod,
        owner_name: canonOwner,
        supplier_driver_name: canonDriver,
        truck_plate_number: (input.truck_plate_number || "").trim().toUpperCase(),
        material_place: canonPlace,
        quantity_trucks: qty,
        total_price: totalPrice,
        payment_status: paymentStatus,
        paid_amount: paidAmount,
      };

      setPumicePurchases((prev) => prev.map((p) => (p.id === id ? updatedPurchase : p)));

      const vendorName = updatedPurchase.owner_name || updatedPurchase.supplier_driver_name || "Pumice Vendor";
      setSupplierPayments((prev) => {
        const remaining = prev.filter((sp) => sp.purchase_id !== id);
        if (paidAmount <= 0) return remaining;
        const sp: SupplierPayment = {
          id: "sp-" + Math.random().toString(36).substring(2, 9),
          date: input.date,
          supplier_name: vendorName,
          purchase_id: id,
          material_name: "Pumice",
          amount: paidAmount,
          method: payMethod,
          reference_no: input.reference_no || updatedPurchase.truck_plate_number,
          notes: `Pumice delivery payment (${qty} ${unitWord}${updatedPurchase.material_place ? ` from ${updatedPurchase.material_place}` : ""}${updatedPurchase.supplier_driver_name ? `, Driver: ${updatedPurchase.supplier_driver_name}` : ""})`,
          created_at: new Date().toISOString(),
        };
        return [sp, ...remaining];
      });

      notifySuccess("Pumice purchase updated.");
      addAuditLog("Edit Pumice Purchase", "Materials", `Updated pumice purchase from ${vendorName} (${totalPrice} Br)`);
      return true;
    },
    [pumicePurchases, machines, addAuditLog]
  );

  const updatePumiceVendor = useCallback(
    (
      oldVendorName: string,
      updates: {
        owner_name: string;
        supplier_driver_name?: string;
        truck_plate_number?: string;
        material_place?: string;
        old_driver_name?: string;
        old_plate?: string;
        old_place?: string;
      }
    ): boolean => {
      const oldKey = normalizeEntityKey(oldVendorName);
      const cleanNewOwner = normalizeEntityName(updates.owner_name);
      if (!oldKey || !cleanNewOwner) {
        notifyError("Vendor / Owner name is required.");
        return false;
      }

      const newDriver = updates.supplier_driver_name !== undefined ? normalizeEntityName(updates.supplier_driver_name) : undefined;
      const oldDriverKey = normalizeEntityKey(updates.old_driver_name);
      const newPlate = updates.truck_plate_number !== undefined ? updates.truck_plate_number.trim().toUpperCase() : undefined;
      const oldPlate = (updates.old_plate || "").trim().toUpperCase();
      const newPlace = updates.material_place !== undefined ? normalizeEntityName(updates.material_place) : undefined;
      const oldPlaceKey = normalizeEntityKey(updates.old_place);

      let updatedCount = 0;
      setPumicePurchases((prev) =>
        prev.map((p) => {
          const pVendorKey = normalizeEntityKey(p.owner_name?.trim() || p.supplier_driver_name?.trim());
          if (pVendorKey !== oldKey) return p;
          updatedCount += 1;
          const nextDriver =
            newDriver !== undefined &&
            (!p.supplier_driver_name?.trim() || (oldDriverKey && normalizeEntityKey(p.supplier_driver_name) === oldDriverKey))
              ? newDriver || p.supplier_driver_name
              : p.supplier_driver_name;
          const nextPlate =
            newPlate !== undefined &&
            (!p.truck_plate_number?.trim() || (oldPlate && p.truck_plate_number.trim().toUpperCase() === oldPlate))
              ? newPlate
              : p.truck_plate_number;
          const nextPlace =
            newPlace !== undefined &&
            (!p.material_place?.trim() || (oldPlaceKey && normalizeEntityKey(p.material_place) === oldPlaceKey))
              ? newPlace || undefined
              : p.material_place;
          return {
            ...p,
            owner_name: cleanNewOwner,
            supplier_driver_name: nextDriver,
            truck_plate_number: nextPlate,
            material_place: nextPlace,
          };
        })
      );

      setSupplierPayments((prev) =>
        prev.map((sp) => {
          const isPumicePayment =
            sp.material_name === "Pumice" ||
            (!sp.material_name && (sp.notes || "").startsWith("Pumice delivery payment"));
          if (!isPumicePayment) return sp;
          const spKey = normalizeEntityKey(sp.supplier_name);
          if (spKey === oldKey || spKey.startsWith(oldKey + " / ")) {
            return { ...sp, supplier_name: cleanNewOwner };
          }
          return sp;
        })
      );

      addAuditLog(
        "Edit Pumice Vendor",
        "Materials",
        `Updated vendor "${oldVendorName}" to "${cleanNewOwner}" across ${updatedCount} pumice purchase record(s)`
      );
      notifySuccess(`Vendor "${cleanNewOwner}" updated across Pumice Purchases.`);
      return true;
    },
    [addAuditLog]
  );

  const updateMaterialSupplier = useCallback(
    (oldSupplierName: string, updates: { supplier_name: string }): boolean => {
      const oldKey = normalizeEntityKey(oldSupplierName);
      const cleanNewName = normalizeEntityName(updates.supplier_name);
      if (!oldKey || !cleanNewName) {
        notifyError("Supplier / Vendor name is required.");
        return false;
      }

      let updatedCount = 0;
      setMaterialPurchases((prev) =>
        prev.map((mp) => {
          if (normalizeEntityKey(mp.supplier_name) !== oldKey) return mp;
          updatedCount += 1;
          return { ...mp, supplier_name: cleanNewName };
        })
      );

      setSupplierPayments((prev) =>
        prev.map((sp) => {
          const isPumicePayment =
            sp.material_name === "Pumice" ||
            (!sp.material_name && (sp.notes || "").startsWith("Pumice delivery payment"));
          if (isPumicePayment) return sp;
          if (normalizeEntityKey(sp.supplier_name) === oldKey) {
            return { ...sp, supplier_name: cleanNewName };
          }
          return sp;
        })
      );

      addAuditLog(
        "Edit Material Supplier",
        "Materials",
        `Updated supplier "${oldSupplierName}" to "${cleanNewName}" across ${updatedCount} purchase record(s)`
      );
      notifySuccess(`Supplier "${cleanNewName}" updated across Material Purchases.`);
      return true;
    },
    [addAuditLog]
  );

  const payPumicePurchase = useCallback(
    (purchaseId: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string): boolean => {
      const pp = pumicePurchases.find((p) => p.id === purchaseId);
      if (!pp) return false;
      const numAmt = Number(amount) || 0;
      if (numAmt <= 0) {
        notifyError("Payment amount must be greater than 0.");
        return false;
      }
      const currentPaid =
        pp.paid_amount !== undefined
          ? Number(pp.paid_amount)
          : pp.payment_status === "Credit"
          ? 0
          : pp.total_price;
      const balance = Math.max(0, pp.total_price - currentPaid);
      if (numAmt > balance + 0.01) {
        notifyError(`Payment (${numAmt} Br) exceeds remaining balance (${balance} Br).`);
        return false;
      }
      const newPaid = Math.min(pp.total_price, currentPaid + numAmt);
      const newStatus: "Paid" | "Partial" | "Credit" =
        pp.total_price - newPaid <= 0.01 ? "Paid" : newPaid > 0 ? "Partial" : "Credit";

      setPumicePurchases((prev) =>
        prev.map((item) =>
          item.id === purchaseId
            ? {
                ...item,
                paid_amount: newPaid,
                payment_status: newStatus,
                payment_method: method,
                reference_no: referenceNo || item.reference_no,
              }
            : item
        )
      );

      const vendorName = (pp.owner_name?.trim() || pp.supplier_driver_name?.trim() || "Pumice Vendor");
      const sp: SupplierPayment = {
        id: "sp-" + Math.random().toString(36).substring(2, 9),
        date: todayISO(),
        supplier_name: vendorName,
        purchase_id: pp.id,
        material_name: "Pumice",
        amount: numAmt,
        method,
        reference_no: referenceNo || pp.truck_plate_number,
        notes: `Pumice balance settlement (${pp.quantity_trucks} ${pp.unit}s${pp.material_place ? ` • ${pp.material_place}` : ""})`,
        created_at: new Date().toISOString(),
      };
      setSupplierPayments((prev) => [sp, ...prev]);

      addAuditLog(
        "Pumice Purchase Payment",
        "Materials",
        `Paid ${numAmt} Br (${method}) toward pumice purchase from ${vendorName}. Status: ${newStatus}`
      );
      notifySuccess(`Pumice vendor payment of ${numAmt.toLocaleString()} Br recorded.`);
      return true;
    },
    [pumicePurchases, addAuditLog]
  );

  const payPumiceVendorBalance = useCallback(
    (vendorName: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string): boolean => {
      const cleanKey = normalizeEntityKey(vendorName);
      const displayVendor = normalizeEntityName(vendorName);
      const numAmt = Number(amount) || 0;
      if (numAmt <= 0) {
        notifyError("Payment amount must be greater than 0.");
        return false;
      }
      let remainingToAllocate = numAmt;
      setPumicePurchases((prev) => {
        const updated = [...prev];
        // Allocate oldest unpaid/partial first
        for (let i = updated.length - 1; i >= 0; i--) {
          if (remainingToAllocate <= 0) break;
          const pp = updated[i];
          const ppVendorKey = normalizeEntityKey(pp.owner_name || pp.supplier_driver_name || "");
          if (ppVendorKey !== cleanKey) continue;
          const currentPaid =
            pp.paid_amount !== undefined
              ? Number(pp.paid_amount)
              : pp.payment_status === "Credit"
              ? 0
              : pp.total_price;
          const bal = Math.max(0, pp.total_price - currentPaid);
          if (bal > 0) {
            const alloc = Math.min(remainingToAllocate, bal);
            const newPaid = currentPaid + alloc;
            const newStatus: "Paid" | "Partial" | "Credit" =
              pp.total_price - newPaid <= 0.01 ? "Paid" : newPaid > 0 ? "Partial" : "Credit";
            updated[i] = {
              ...pp,
              paid_amount: newPaid,
              payment_status: newStatus,
              payment_method: method,
              reference_no: referenceNo || pp.reference_no,
            };
            remainingToAllocate -= alloc;
          }
        }
        return updated;
      });

      const sp: SupplierPayment = {
        id: "sp-" + Math.random().toString(36).substring(2, 9),
        date: todayISO(),
        supplier_name: displayVendor,
        material_name: "Pumice",
        amount: numAmt,
        method,
        reference_no: referenceNo,
        notes: `Pumice vendor account balance payment`,
        created_at: new Date().toISOString(),
      };
      setSupplierPayments((prev) => [sp, ...prev]);

      addAuditLog(
        "Pumice Vendor Payment",
        "Materials",
        `Paid ${numAmt} Br (${method}) to pumice vendor ${vendorName}`
      );
      notifySuccess(`Payment of ${numAmt.toLocaleString()} Br recorded for pumice vendor ${vendorName}.`);
      return true;
    },
    [addAuditLog]
  );

  const deletePumicePurchase = useCallback(
    (id: string): boolean => {
      const p = pumicePurchases.find((item) => item.id === id);
      if (!p) return false;
      setPumicePurchases((prev) => prev.filter((item) => item.id !== id));
      setSupplierPayments((prev) => prev.filter((sp) => sp.purchase_id !== id));
      notifySuccess("Pumice purchase record deleted.");
      addAuditLog("Delete Pumice Purchase", "Materials", `Deleted pumice purchase record (${p.owner_name || p.supplier_driver_name})`);
      return true;
    },
    [pumicePurchases, addAuditLog]
  );

  const payMaterialPurchase = useCallback(
    (purchaseId: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string): boolean => {
      const mp = materialPurchases.find((p) => p.id === purchaseId);
      if (!mp) return false;
      const numAmt = Number(amount) || 0;
      if (numAmt <= 0) {
        notifyError("Payment amount must be greater than 0.");
        return false;
      }
      const currentPaid =
        mp.paid_amount !== undefined
          ? Number(mp.paid_amount)
          : mp.payment_status === "Credit"
          ? 0
          : mp.total_price;
      const balance = Math.max(0, mp.total_price - currentPaid);
      if (numAmt > balance + 0.01) {
        notifyError(`Payment (${numAmt} Br) exceeds remaining credit balance (${balance} Br).`);
        return false;
      }
      const newPaid = Math.min(mp.total_price, currentPaid + numAmt);
      const newStatus: "Paid" | "Partial" | "Credit" =
        mp.total_price - newPaid <= 0.01 ? "Paid" : newPaid > 0 ? "Partial" : "Credit";

      setMaterialPurchases((prev) =>
        prev.map((item) =>
          item.id === purchaseId
            ? {
                ...item,
                paid_amount: newPaid,
                payment_status: newStatus,
                payment_method: method,
                reference_no: referenceNo || item.reference_no,
              }
            : item
        )
      );

      const sp: SupplierPayment = {
        id: "sp-" + Math.random().toString(36).substring(2, 9),
        date: todayISO(),
        supplier_name: mp.supplier_name.trim(),
        purchase_id: mp.id,
        material_name: mp.material_name,
        amount: numAmt,
        method,
        reference_no: referenceNo,
        notes: `Credit settlement toward ${mp.material_name} (${newStatus === "Paid" ? "Settled in Full" : "Partial Installment"})`,
        created_at: new Date().toISOString(),
      };
      setSupplierPayments((prev) => [sp, ...prev]);

      addAuditLog(
        "Supplier Purchase Payment",
        "Materials",
        `Paid ${numAmt} Br (${method}) toward ${mp.material_name} purchase from ${mp.supplier_name}. Status: ${newStatus}`
      );
      notifySuccess(`Supplier payment of ${numAmt.toLocaleString()} Br recorded.`);
      return true;
    },
    [materialPurchases, addAuditLog]
  );

  const paySupplierBalance = useCallback(
    (supplierName: string, amount: number, method: "Cash" | "Transfer", referenceNo?: string): boolean => {
      const cleanKey = normalizeEntityKey(supplierName);
      const displaySupplier = normalizeEntityName(supplierName);
      const numAmt = Number(amount) || 0;
      if (numAmt <= 0) {
        notifyError("Payment amount must be greater than 0.");
        return false;
      }
      let remainingToAllocate = numAmt;
      setMaterialPurchases((prev) => {
        const updated = [...prev];
        // Allocate oldest unpaid/partial first
        for (let i = updated.length - 1; i >= 0; i--) {
          if (remainingToAllocate <= 0) break;
          const mp = updated[i];
          if (normalizeEntityKey(mp.supplier_name) !== cleanKey) continue;
          const currentPaid =
            mp.paid_amount !== undefined
              ? Number(mp.paid_amount)
              : mp.payment_status === "Credit"
              ? 0
              : mp.total_price;
          const bal = Math.max(0, mp.total_price - currentPaid);
          if (bal > 0) {
            const alloc = Math.min(remainingToAllocate, bal);
            const newPaid = currentPaid + alloc;
            const newStatus: "Paid" | "Partial" | "Credit" =
              mp.total_price - newPaid <= 0.01 ? "Paid" : newPaid > 0 ? "Partial" : "Credit";
            updated[i] = {
              ...mp,
              paid_amount: newPaid,
              payment_status: newStatus,
              payment_method: method,
              reference_no: referenceNo || mp.reference_no,
            };
            remainingToAllocate -= alloc;
          }
        }
        return updated;
      });

      const sp: SupplierPayment = {
        id: "sp-" + Math.random().toString(36).substring(2, 9),
        date: todayISO(),
        supplier_name: displaySupplier,
        amount: numAmt,
        method,
        reference_no: referenceNo,
        notes: `Supplier account balance payment`,
        created_at: new Date().toISOString(),
      };
      setSupplierPayments((prev) => [sp, ...prev]);

      addAuditLog(
        "Supplier Account Payment",
        "Materials",
        `Paid ${numAmt} Br (${method}) to supplier ${supplierName}`
      );
      notifySuccess(`Payment of ${numAmt.toLocaleString()} Br recorded for supplier ${supplierName}.`);
      return true;
    },
    [addAuditLog]
  );

  const deleteMaterialPurchase = useCallback(
    (id: string): boolean => {
      const mp = materialPurchases.find((p) => p.id === id);
      if (!mp) return false;

      // If cement, reverse cement transactions
      if (mp.material_name === "Cement") {
        setCementTransactions((prev) => prev.filter((tx) => tx.ref_id !== id));
      }

      // Remove linked supplier payments
      setSupplierPayments((prev) => prev.filter((sp) => sp.purchase_id !== id));
      setMaterialPurchases((prev) => prev.filter((p) => p.id !== id));
      addAuditLog("Delete Material Purchase", "Materials", `Deleted purchase of ${mp.material_name} (${mp.total_price} ETB)`);
      notifySuccess(`Material purchase deleted.`);
      return true;
    },
    [materialPurchases, addAuditLog]
  );

  // CEMENT OTHER USE:
  const addCementOtherUse = useCallback(
    (input: Omit<CementOtherUse, "id" | "created_at">): boolean => {
      const bags = Number(input.quantity_bags) || 0;
      if (bags <= 0) {
        notifyError("Bags used must be greater than 0.");
        return false;
      }
      const targetLocation = input.machine_id && input.machine_id !== "other" ? input.machine_id : (machines[0]?.id || "m-1");
      const availInTarget = getCementStock(targetLocation);
      if (bags > availInTarget && bags > cementStockBags) {
        notifyError(`Insufficient cement stock! Available: ${availInTarget} bags.`);
        return false;
      }

      const id = "cou-" + Math.random().toString(36).substring(2, 9);
      const record: CementOtherUse = {
        ...input,
        machine_id: targetLocation,
        id,
        created_at: new Date().toISOString(),
      };

      const ctx: CementTransaction = {
        id: "ctx-" + Math.random().toString(36).substring(2, 9),
        date: input.date,
        machine_id: targetLocation,
        type: "Other Usage",
        quantity_bags: -bags,
        ref_id: id,
        notes: `${input.purpose} (${input.responsible_person})`,
        created_at: new Date().toISOString(),
      };

      setCementOtherUses((prev) => [record, ...prev]);
      setCementTransactions((prev) => [ctx, ...prev]);

      addAuditLog("Cement Other Use", "Finance", `Logged ${bags} bags for ${input.purpose} by ${input.responsible_person}`);
      notifySuccess(`Deducted ${bags} bags from cement stock for ${input.purpose}.`);
      return true;
    },
    [cementStockBags, getCementStock, addAuditLog]
  );

  const deleteCementOtherUse = useCallback(
    (id: string): boolean => {
      const cou = cementOtherUses.find((c) => c.id === id);
      if (!cou) return false;
      setCementTransactions((prev) => prev.filter((tx) => tx.ref_id !== id));
      setCementOtherUses((prev) => prev.filter((c) => c.id !== id));
      addAuditLog("Delete Cement Other Use", "Finance", `Reversed ${cou.quantity_bags} bags back to cement stock`);
      notifySuccess("Record removed. Bags returned to cement inventory.");
      return true;
    },
    [cementOtherUses, addAuditLog]
  );

  // EXPENSES:
  const addExpense = useCallback(
    (input: Omit<ExpenseRecord, "id" | "created_at">): boolean => {
      const price = Number(input.price) || 0;
      if (price <= 0) {
        notifyError("Expense amount must be greater than 0.");
        return false;
      }
      const id = "exp-" + Math.random().toString(36).substring(2, 9);
      const record: ExpenseRecord = {
        ...input,
        id,
        created_at: new Date().toISOString(),
      };
      setExpenses((prev) => [record, ...prev]);
      addAuditLog("Add Expense", "Finance", `${input.expense_type}: ${input.title} (${price} ETB)`);
      notifySuccess("Expense recorded.");
      return true;
    },
    [addAuditLog]
  );

  const deleteExpense = useCallback(
    (id: string): boolean => {
      const exp = expenses.find((e) => e.id === id);
      if (!exp) return false;
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      addAuditLog("Delete Expense", "Finance", `Deleted expense: ${exp.title} (${exp.price} ETB)`);
      notifySuccess("Expense deleted.");
      return true;
    },
    [expenses, addAuditLog]
  );

  // LABOUR:
  const updateLabourRate = useCallback(
    (id: string, rate: Partial<LabourRate>) => {
      setLabourRates((prev) =>
        prev.map((r) => {
          if (r.id === id) {
            const updated = { ...r, ...rate };
            persistItem("labour_rates", id, updated);
            return updated;
          }
          return r;
        })
      );
      notifySuccess("Labour rate updated.");
    },
    [persistItem]
  );

  const addLabourRate = useCallback(
    (rate: Omit<LabourRate, "id">) => {
      const id = "lr-" + Math.random().toString(36).substring(2, 7);
      const newRate: LabourRate = { ...rate, id };
      setLabourRates((prev) => [...prev, newRate]);
      persistItem("labour_rates", id, newRate);
      notifySuccess(`Labour category "${rate.rate_type}" added.`);
    },
    [persistItem]
  );

  const deleteLabourRate = useCallback(
    (id: string) => {
      setLabourRates((prev) => prev.filter((r) => r.id !== id));
      removeItem("labour_rates", id);
      notifySuccess("Labour category removed.");
    },
    [removeItem]
  );

  const resetLabourRatesToDefault = useCallback(() => {
    setLabourRates(DEFAULT_LABOUR_RATES);
    DEFAULT_LABOUR_RATES.forEach((r) => {
      persistItem("labour_rates", r.id, r);
    });
    notifySuccess("Restored all standard labour rate categories.");
  }, [persistItem]);

  const addLabourPayment = useCallback(
    (input: Omit<LabourPayment, "id" | "created_at"> & { total_amount?: number }): boolean => {
      const units = Number(input.quantity_or_units) || 1;
      const rate = Number(input.unit_rate) || (input.total_amount ?? 0);
      const total = input.total_amount !== undefined && input.total_amount > 0 ? input.total_amount : units * rate;
      if (total <= 0) {
        notifyError("Payment amount must be greater than 0.");
        return false;
      }
      const id = "lp-" + Math.random().toString(36).substring(2, 9);
      const record: LabourPayment = {
        ...input,
        id,
        quantity_or_units: units,
        unit_rate: rate,
        total_amount: total,
        created_at: new Date().toISOString(),
      };
      setLabourPayments((prev) => [record, ...prev]);
      addAuditLog("Labour Payment", "Finance", `Paid ${total} ETB to ${input.worker_name} for ${input.labour_rate_type}`);
      notifySuccess(`Payment of ${total.toLocaleString()} ETB issued for ${input.labour_rate_type}.`);
      return true;
    },
    [addAuditLog]
  );

  const deleteLabourPayment = useCallback(
    (id: string): boolean => {
      setLabourPayments((prev) => prev.filter((lp) => lp.id !== id));
      notifySuccess("Labour payment voucher deleted.");
      return true;
    },
    []
  );

  // CUSTOMERS (case-insensitive & space-normalized deduplication):
  const addCustomer = useCallback(
    (input: Omit<Customer, "id" | "created_at">): Customer => {
      const cleanName = normalizeEntityName(input.name);
      const cleanKey = normalizeEntityKey(cleanName);
      const existing = customers.find((c) => normalizeEntityKey(c.name) === cleanKey);
      if (existing) {
        const patch: Partial<Customer> = {};
        if (!existing.phone && input.phone?.trim()) patch.phone = input.phone.trim();
        if (!existing.tin && input.tin?.trim()) patch.tin = input.tin.trim();
        if (!existing.address && input.address?.trim()) patch.address = input.address.trim();
        if (!existing.truck_plate && input.truck_plate?.trim()) patch.truck_plate = input.truck_plate.trim().toUpperCase();
        if (!existing.driver_name && normalizeEntityName(input.driver_name)) {
          patch.driver_name = normalizeEntityName(input.driver_name);
        }
        if (Object.keys(patch).length > 0) {
          const updated = { ...existing, ...patch };
          setCustomers((prev) => prev.map((c) => (c.id === existing.id ? updated : c)));
          persistItem("customers", existing.id, updated);
          notifySuccess(`Matched existing customer "${existing.name}" and updated missing details.`);
          return updated;
        }
        notifySuccess(`Matched existing customer "${existing.name}".`);
        return existing;
      }

      const id = "cust-" + Math.random().toString(36).substring(2, 9);
      const customer: Customer = {
        ...input,
        name: cleanName || input.name,
        driver_name: normalizeEntityName(input.driver_name) || undefined,
        truck_plate: input.truck_plate?.trim().toUpperCase() || undefined,
        id,
        created_at: new Date().toISOString(),
      };
      setCustomers((prev) => [customer, ...prev]);
      persistItem("customers", id, customer);
      notifySuccess(`Customer ${customer.name} registered.`);
      return customer;
    },
    [customers, persistItem]
  );

  const updateCustomer = useCallback(
    (id: string, c: Partial<Customer>) => {
      const existingCust = customers.find((item) => item.id === id);
      const oldNameKey = existingCust ? normalizeEntityKey(existingCust.name) : "";
      const oldAddressKey = normalizeEntityKey(existingCust?.address);
      const oldPlate = (existingCust?.truck_plate || "").trim().toUpperCase();
      const oldDriverKey = normalizeEntityKey(existingCust?.driver_name);

      const cleanName = c.name !== undefined ? normalizeEntityName(c.name) : undefined;
      const cleanPatch: Partial<Customer> = {
        ...c,
        ...(cleanName ? { name: cleanName } : {}),
        ...(c.phone !== undefined ? { phone: c.phone.trim() } : {}),
        ...(c.tin !== undefined ? { tin: c.tin.trim() || undefined } : {}),
        ...(c.address !== undefined ? { address: c.address.trim() || undefined } : {}),
        ...(c.driver_name !== undefined ? { driver_name: normalizeEntityName(c.driver_name) || undefined } : {}),
        ...(c.truck_plate !== undefined ? { truck_plate: c.truck_plate.trim().toUpperCase() || undefined } : {}),
      };

      const nextName = cleanName || existingCust?.name;
      const nextPhone = c.phone !== undefined ? c.phone.trim() : existingCust?.phone;
      const nextTin = c.tin !== undefined ? (c.tin.trim() || undefined) : existingCust?.tin;
      const nextAddress = c.address !== undefined ? (c.address.trim() || undefined) : existingCust?.address;
      const nextPlate = c.truck_plate !== undefined ? (c.truck_plate.trim().toUpperCase() || undefined) : existingCust?.truck_plate;
      const nextDriver = c.driver_name !== undefined ? (normalizeEntityName(c.driver_name) || undefined) : existingCust?.driver_name;

      setCustomers((prev) =>
        prev.map((item) => {
          if (item.id === id) {
            const updated = { ...item, ...cleanPatch };
            persistItem("customers", id, updated);
            return updated;
          }
          return item;
        })
      );

      setSales((prev) =>
        prev.map((s) => {
          const matchesCustomer =
            s.customer_id === id || (oldNameKey && normalizeEntityKey(s.customer_name) === oldNameKey);
          if (!matchesCustomer) return s;

          const shouldUpdateLocation =
            c.address !== undefined &&
            (!s.delivery_location?.trim() ||
              (oldAddressKey && normalizeEntityKey(s.delivery_location) === oldAddressKey));
          const shouldUpdatePlate =
            c.truck_plate !== undefined &&
            (!s.truck_plate?.trim() || (oldPlate && s.truck_plate.trim().toUpperCase() === oldPlate));
          const shouldUpdateDriver =
            c.driver_name !== undefined &&
            (!s.driver_name?.trim() || (oldDriverKey && normalizeEntityKey(s.driver_name) === oldDriverKey));

          const nextLoc = shouldUpdateLocation ? nextAddress : s.delivery_location;
          return {
            ...s,
            customer_id: id,
            ...(nextName ? { customer_name: nextName } : {}),
            ...(c.phone !== undefined ? { customer_phone: nextPhone || undefined } : {}),
            ...(c.tin !== undefined ? { customer_tin: nextTin } : {}),
            ...(shouldUpdateLocation ? { delivery_location: nextLoc, site_delivery: Boolean(nextLoc) } : {}),
            ...(shouldUpdatePlate ? { truck_plate: nextPlate } : {}),
            ...(shouldUpdateDriver ? { driver_name: nextDriver } : {}),
          };
        })
      );

      setOrders((prev) =>
        prev.map((o) => {
          const matchesCustomer =
            o.customer_id === id || (oldNameKey && normalizeEntityKey(o.customer_name) === oldNameKey);
          if (!matchesCustomer) return o;

          const shouldUpdateLocation =
            c.address !== undefined &&
            (!o.delivery_location?.trim() ||
              (oldAddressKey && normalizeEntityKey(o.delivery_location) === oldAddressKey));

          return {
            ...o,
            customer_id: id,
            ...(nextName ? { customer_name: nextName } : {}),
            ...(c.phone !== undefined ? { customer_phone: nextPhone || "" } : {}),
            ...(c.tin !== undefined ? { customer_tin: nextTin } : {}),
            ...(shouldUpdateLocation ? { delivery_location: nextAddress || "" } : {}),
          };
        })
      );

      // Sync saved Proforma invoices in localStorage so quotations reflect updated customer info
      try {
        const rawPro = localStorage.getItem("fiseha_proforma_invoices_v1");
        if (rawPro) {
          const parsedPro = JSON.parse(rawPro);
          if (Array.isArray(parsedPro)) {
            let changed = false;
            const syncedPro = parsedPro.map((p: any) => {
              const matches =
                p.customer_id === id || (oldNameKey && normalizeEntityKey(p.customer_name) === oldNameKey);
              if (!matches) return p;
              changed = true;
              const shouldUpdateLoc =
                c.address !== undefined &&
                (!p.delivery_location?.trim() ||
                  (oldAddressKey && normalizeEntityKey(p.delivery_location) === oldAddressKey));
              return {
                ...p,
                customer_id: id,
                ...(nextName ? { customer_name: nextName } : {}),
                ...(c.phone !== undefined ? { customer_phone: nextPhone || undefined } : {}),
                ...(c.tin !== undefined ? { customer_tin: nextTin } : {}),
                ...(shouldUpdateLoc ? { delivery_location: nextAddress } : {}),
              };
            });
            if (changed) {
              localStorage.setItem("fiseha_proforma_invoices_v1", JSON.stringify(syncedPro));
            }
          }
        }
      } catch {
        // ignore storage parse errors
      }

      addAuditLog(
        "Edit Customer",
        "Customers",
        `Updated customer "${nextName || id}" and synced linked sales, orders, and invoices.`
      );
      notifySuccess("Customer information updated across Customers, Sales, and Orders.");
    },
    [customers, persistItem, addAuditLog]
  );

  const deleteCustomer = useCallback(
    (id: string) => {
      const hasSales = sales.some((s) => s.customer_id === id);
      if (hasSales) {
        notifyError("Cannot delete customer with linked sales invoices.");
        return;
      }
      setCustomers((prev) => prev.filter((item) => item.id !== id));
      removeItem("customers", id);
      notifySuccess("Customer removed.");
    },
    [sales, removeItem]
  );

  // MACHINES & HCB TYPES:
  const addMachine = useCallback(
    (m: Omit<Machine, "id">) => {
      setMachines((prev) => {
        const normalized = m.code.trim().toLowerCase().replace(/^m-?/, "m-");
        const candidateId =
          normalized.startsWith("m-") && !prev.some((x) => x.id === normalized)
            ? normalized
            : `m-${prev.length + 1}`;
        const newMachine: Machine = { ...m, id: candidateId };
        persistItem("machines", candidateId, newMachine);
        return [...prev, newMachine];
      });
      notifySuccess(`Machine ${m.name} added.`);
    },
    [persistItem]
  );

  const updateMachine = useCallback(
    (id: string, m: Partial<Machine>) => {
      setMachines((prev) =>
        prev.map((item) => {
          if (item.id === id) {
            const updated = { ...item, ...m };
            persistItem("machines", id, updated);
            return updated;
          }
          return item;
        })
      );
      notifySuccess("Machine details updated.");
    },
    [persistItem]
  );

  const deleteMachine = useCallback(
    (id: string): boolean => {
      const target = machines.find((m) => m.id === id);
      if (!target) return false;
      if (machines.length <= 1) {
        notifyError("At least one block press machine must remain active.");
        return false;
      }
      setMachines((prev) => prev.filter((item) => item.id !== id));
      removeItem("machines", id);
      addAuditLog("Delete Machine", "Machines", `Deleted machine ${target.code} (${target.name})`);
      notifySuccess(`Machine ${target.code} (${target.name}) removed.`);
      return true;
    },
    [machines, removeItem, addAuditLog]
  );

  const addHcbType = useCallback(
    (t: Omit<HcbType, "id">) => {
      const id = "hcb-" + Math.random().toString(36).substring(2, 7);
      const newType: HcbType = { ...t, id };
      setHcbTypes((prev) => [...prev, newType]);
      persistItem("hcb_types", id, newType);
      notifySuccess(`HCB Type ${t.code} added.`);
    },
    [persistItem]
  );

  const updateHcbType = useCallback(
    (id: string, t: Partial<HcbType>) => {
      setHcbTypes((prev) =>
        prev.map((item) => {
          if (item.id === id) {
            const updated = { ...item, ...t };
            persistItem("hcb_types", id, updated);
            return updated;
          }
          return item;
        })
      );
      notifySuccess("HCB Type updated.");
    },
    [persistItem]
  );

  const deleteHcbType = useCallback(
    (id: string) => {
      setHcbTypes((prev) => prev.filter((t) => t.id !== id));
      notifySuccess("HCB block type removed.");
    },
    []
  );

  const updateCompany = useCallback(
    (settings: Partial<CompanySettings>) => {
      setCompany((prev) => {
        const updated: CompanySettings = {
          ...prev,
          ...settings,
          ...(settings.company_name !== undefined
            ? { app_name: settings.company_name.trim().toUpperCase() || prev.app_name }
            : {}),
        };
        persistItem("company_settings", "default", updated);
        return updated;
      });
      notifySuccess("Company settings updated.");
    },
    [persistItem]
  );

  // BACKUP & RESTORE
  const backupData = useCallback((): string => {
    const extras = collectBackupExtras();
    const bundle = {
      version: "1.1",
      timestamp: new Date().toISOString(),
      company,
      machines,
      hcbTypes,
      customers,
      orders,
      productions,
      sales,
      payments,
      materialPurchases,
      pumicePurchases,
      supplierPayments,
      cementTransactions,
      cementOtherUses,
      hcbTransactions,
      expenses,
      labourRates,
      labourPayments,
      auditLogs,
      extras,
    };
    return JSON.stringify(bundle, null, 2);
  }, [
    company,
    machines,
    hcbTypes,
    customers,
    orders,
    productions,
    sales,
    payments,
    materialPurchases,
    pumicePurchases,
    supplierPayments,
    cementTransactions,
    cementOtherUses,
    hcbTransactions,
    expenses,
    labourRates,
    labourPayments,
    auditLogs,
  ]);

  const restoreData = useCallback((jsonStr: string): boolean => {
    try {
      const bundle = JSON.parse(jsonStr);
      if (!bundle || typeof bundle !== "object") throw new Error("Invalid JSON format");
      if (bundle.company) setCompany(bundle.company);
      if (bundle.machines) setMachines(bundle.machines);
      if (bundle.hcbTypes) setHcbTypes(bundle.hcbTypes);
      if (bundle.customers) setCustomers(bundle.customers);
      if (bundle.orders) setOrders(bundle.orders);
      if (bundle.productions) setProductions(bundle.productions);
      if (bundle.sales) setSales(bundle.sales);
      if (bundle.payments) setPayments(bundle.payments);
      if (bundle.materialPurchases) setMaterialPurchases(bundle.materialPurchases);
      if (bundle.pumicePurchases) setPumicePurchases(bundle.pumicePurchases);
      if (bundle.supplierPayments) setSupplierPayments(bundle.supplierPayments);
      if (bundle.cementTransactions) setCementTransactions(bundle.cementTransactions);
      if (bundle.cementOtherUses) setCementOtherUses(bundle.cementOtherUses);
      if (bundle.hcbTransactions) setHcbTransactions(bundle.hcbTransactions);
      if (bundle.expenses) setExpenses(bundle.expenses);
      if (bundle.labourRates) setLabourRates(bundle.labourRates);
      if (bundle.labourPayments) setLabourPayments(bundle.labourPayments);
      if (bundle.auditLogs) setAuditLogs(bundle.auditLogs);
      const restoredExtras = restoreBackupExtras(bundle as Record<string, unknown>);
      if (restoredExtras.hcbValuationRates) {
        setHcbValuationRates(restoredExtras.hcbValuationRates as Record<string, number>);
      }
      notifySuccess("Database restored successfully from backup.");
      return true;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to parse backup";
      notifyError("Restore failed: " + msg);
      return false;
    }
  }, []);

  const resetToDemo = useCallback(() => {
    seedDemoData();
  }, [seedDemoData]);

  const resetDashboardNumbers = useCallback(() => {
    setProductions([]);
    setSales([]);
    setPayments([]);
    setMaterialPurchases([]);
    setPumicePurchases([]);
    setSupplierPayments([]);
    setCementTransactions([]);
    setCementOtherUses([]);
    setHcbTransactions([]);
    setExpenses([]);
    setLabourPayments([]);
    addAuditLog("Reset Dashboard", "System", "All dashboard figures, stock counts, and transactions reset to zero.");
    notifySuccess("All numbers in dashboard have been reset to 0.");
  }, [addAuditLog]);

  const clearAllData = useCallback(() => {
    setCustomers([]);
    setOrders([]);
    setProductions([]);
    setSales([]);
    setPayments([]);
    setMaterialPurchases([]);
    setPumicePurchases([]);
    setSupplierPayments([]);
    setCementTransactions([]);
    setCementOtherUses([]);
    setHcbTransactions([]);
    setExpenses([]);
    setLabourPayments([]);
    setAuditLogs([]);

    const emptyData = {
      company,
      machines,
      hcbTypes,
      customers: [],
      orders: [],
      productions: [],
      sales: [],
      payments: [],
      materialPurchases: [],
      pumicePurchases: [],
      supplierPayments: [],
      cementTransactions: [],
      cementOtherUses: [],
      hcbTransactions: [],
      expenses: [],
      labourRates,
      labourPayments: [],
      auditLogs: [],
      hcbValuationRates,
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(emptyData));
    } catch {}

    addAuditLog("Clear All Data", "System", "All factory records, customer accounts, and operational data cleared.");
    notifySuccess("All factory data and inputs have been cleared successfully.");
  }, [company, machines, hcbTypes, labourRates, hcbValuationRates, addAuditLog]);

  return (
    <DataContext.Provider
      value={{
        isDataLoaded,
        company,
        updateCompany,
        theme,
        toggleTheme,
        machines,
        addMachine,
        updateMachine,
        deleteMachine,
        hcbTypes,
        addHcbType,
        updateHcbType,
        deleteHcbType,
        customers,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        productions,
        createProduction,
        updateProduction,
        deleteProduction,
        sales,
        payments,
        createSale,
        updateSale,
        addPaymentToSale,
        recordCustomerAccountPayment,
        deleteSale,
        orders,
        createCustomerOrder,
        setOrderPrice,
        confirmCustomerOrder,
        dispatchOrderLoad,
        updateOrderDispatch,
        deleteOrderDispatch,
        updateCustomerOrder,
        deleteCustomerOrder,
        currentCustomerUser,
        loginCustomer,
        signupCustomer,
        logoutCustomer,
        currentOwnerUser,
        loginOwner,
        loginOwnerWithGoogle,
        logoutOwner,
        materialPurchases,
        pumicePurchases,
        supplierPayments,
        addMaterialPurchase,
        updateMaterialPurchase,
        addPumicePurchase,
        addPumicePurchasesBatch,
        updatePumicePurchase,
        updatePumiceVendor,
        updateMaterialSupplier,
        payMaterialPurchase,
        paySupplierBalance,
        payPumicePurchase,
        payPumiceVendorBalance,
        deleteMaterialPurchase,
        deletePumicePurchase,
        cementTransactions,
        cementOtherUses,
        addCementOtherUse,
        deleteCementOtherUse,
        hcbTransactions,
        expenses,
        addExpense,
        deleteExpense,
        labourRates,
        updateLabourRate,
        addLabourRate,
        deleteLabourRate,
        resetLabourRatesToDefault,
        labourPayments,
        addLabourPayment,
        deleteLabourPayment,
        auditLogs,
        addAuditLog,
        cementStockBags,
        cementStockByLocation,
        getCementStock,
        cementStatus,
        getHcbStock,
        hcbStockMatrix,
        getSalePaymentSummary,
        getCustomerStats,
        getCustomerLedgerEntries,
        machineAnalytics,
        systemAlerts,
        addHcbPreStock,
        deleteHcbPreStock,
        addCementPreStock,
        hcbValuationRates,
        setHcbValuationRate,
        totalHcbStockValue,
        revenueToday,
        cashToday,
        transferToday,
        expenseToday,
        purchaseCostToday,
        labourToday,
        profitToday,
        outstandingTotal,
        goodBlocksToday,
        sevenDayTrend,
        backupData,
        restoreData,
        resetToDemo,
        resetDashboardNumbers,
        clearAllData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextType {
  const ctx = useContext(DataContext);
  if (!ctx) {
    throw new Error("useData must be used within a DataProvider");
  }
  return ctx;
}
