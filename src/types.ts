export interface CompanySettings {
  app_name: string;
  subtitle: string;
  company_name: string;
  company_name_am?: string;
  tin?: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  country: string;
  currency: string;
  date_format: string;
  cement_low_threshold: number; // default 50 bags
  cement_critical_threshold: number; // default 8 bags
  bank_account?: string;
}

export interface Machine {
  id: string;
  code: string; // M1, M2
  name: string;
  status: "active" | "maintenance" | "idle";
  operator_name?: string;
  machine_operator_rate?: number; // Rate for machine operator
  machine_operator_rate_unit?: "Weekly" | "Per Day" | "Per Panel";
  mixer_operator_name?: string;
  mixer_operator_rate?: number; // Rate for mixer operator
  mixer_operator_rate_unit?: "Weekly" | "Per Day" | "Per Panel";
  notes?: string;
}

export interface HcbType {
  id: string;
  code: string; // e.g. HCB 20
  name: string;
  blocks_per_panel: number; // e.g. 4
  panels_per_cement_bag?: number; // e.g. 15
  default_price: number; // in ETB
  description?: string;
}

export interface ProductionRecord {
  id: string;
  date: string; // YYYY-MM-DD
  machine_id: string;
  hcb_type_id: string;
  cement_bags_used: number;
  panels_per_cement_bag: number; // typically 10 to 18 depending on mix
  total_panels: number;
  blocks_per_panel: number;
  total_blocks: number;
  broken_blocks: number;
  good_blocks: number;
  notes?: string;
  created_at: string;
}



export type OrderStatus =
  | "pending_quote"     // Customer submitted order; waiting for owner to set price
  | "price_set"         // Owner set the price; waiting for customer confirmation
  | "confirmed"         // Customer confirmed price; ready for dispatches
  | "partially_dispatched" // Multi-trip order currently in progress
  | "in_production"     // Order being pressed or cured
  | "delivered"         // Completed and fully delivered
  | "cancelled";        // Cancelled

export interface OrderDispatchItem {
  hcb_type_id: string;
  quantity: number;
  machine_id?: string;
  unit_price?: number;
}

export interface OrderDispatch {
  id: string;
  order_id: string;
  order_number: string;
  trip_number: number;
  date: string; // YYYY-MM-DD
  machine_id: string;
  hcb_type_id?: string;
  quantity: number;
  items?: OrderDispatchItem[];
  truck_plate?: string;
  driver_name?: string;
  dispatcher_name?: string;
  loading_status: "Loaded by Labour" | "Not Loaded by Labour";
  loaded_by?: string;
  site_delivery: boolean;
  delivery_location?: string;
  created_sale_id?: string;
  sale_invoice_no?: string;
  fs_no?: string;
  paid_amount?: number;
  payment_method?: "Cash" | "Transfer";
  unit_price?: number;
  with_vat?: boolean;
  with_wht?: boolean;
  wht_amount?: number;
  notes?: string;
  created_at: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  tin?: string;
  address?: string;
  truck_plate?: string;
  driver_name?: string;
  account_type?: "Corporate" | "Individual";
  credit_limit?: number; // Maximum allowed credit balance in ETB
  notes?: string;
  password_pin?: string;
  email?: string;
  created_at: string;
}

export interface CustomerLedgerEntry {
  id: string;
  date: string;
  created_at: string;
  type: "invoice" | "payment";
  reference: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  method?: "Cash" | "Transfer";
  sale_id?: string;
  invoice_no?: string;
}

export interface CustomerLedgerStats {
  totalPurchases: number;
  totalPaid: number;
  balance: number;
  salesCount: number;
  paymentsCount: number;
  totalBlocksPurchased: number;
  creditLimit: number;
  availableCredit: number;
  creditUtilizationPct: number;
  isOverCreditLimit: boolean;
  lastTransactionDate?: string;
}

export interface OwnerUser {
  id: string;
  name: string;
  role: string;
  email: string;
  phone?: string;
}

export interface CustomerOrderItem {
  hcb_type_id: string;
  quantity: number;
  dispatched_quantity?: number;
  unit_price: number;
}

export interface CustomerOrder {
  id: string;
  order_number: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  customer_tin?: string;
  customer_account_type: "Corporate" | "Individual";
  hcb_type_id: string;
  quantity: number;
  items?: CustomerOrderItem[]; // Multi-type line items within a single order
  dispatched_quantity?: number; // Total cumulative blocks dispatched across trips
  dispatches?: OrderDispatch[]; // Individual multi-day truckload trip logs
  delivery_location: string;
  loading_status: "Loaded by Labour" | "Not Loaded by Labour";
  customer_notes?: string;

  // Price set by Owner
  unit_price?: number;
  with_vat?: boolean;
  with_wht?: boolean;
  wht_amount?: number;
  delivery_fee?: number;
  total_price?: number;
  price_set_by?: string;
  price_set_at?: string;
  owner_notes?: string;

  // Confirmation by Customer
  status: OrderStatus;
  confirmed_at?: string;
  created_sale_id?: string;
  sale_invoice_no?: string;
  paid_amount?: number;
  payment_method?: "Cash" | "Transfer";

  created_at: string;
}

export interface CustomerPayment {
  id: string;
  sale_id: string;
  amount: number;
  method: "Cash" | "Transfer";
  reference_number?: string;
  reference_no?: string;
  date: string;
  note?: string;
  created_at: string;
}

export interface SaleItem {
  hcb_type_id: string;
  quantity: number;
  unit_price: number;
  machine_id?: string;
}

export interface SaleRecord {
  id: string;
  invoice_no: string;
  fs_no?: string;
  date: string;
  customer_id: string;
  customer_name: string;
  customer_phone?: string;
  customer_tin?: string;
  machine_id: string;
  hcb_type_id: string;
  quantity: number;
  unit_price: number;
  items?: SaleItem[]; // Supports 1-4 HCB block types on a single sales invoice
  with_vat?: boolean;
  with_wht?: boolean;
  wht_amount?: number;
  total_price: number;
  loading_status: "Loaded by Labour" | "Not Loaded by Labour";
  loaded_by?: string;
  driver_name?: string;
  truck_plate?: string;
  dispatcher_name?: string;
  site_delivery: boolean;
  delivery_location?: string;
  notes?: string;
  created_at: string;
}

export interface MaterialPurchase {
  id: string;
  date: string;
  material_name: "Cement" | "Pumice" | "Aggregate" | "Water" | "Chemical" | string;
  cement_type?: "OPC" | "PPC" | string;
  supplier_name: string;
  machine_id?: string; // "m-1" | "m-2" | "other"
  quantity: number;
  unit: "Bags" | "Quintals" | "m³" | "Truck" | "Liters";
  unit_price: number;
  total_price: number;
  payment_status?: "Paid" | "Partial" | "Credit";
  paid_amount?: number;
  payment_method: "Cash" | "Transfer";
  unloaded_by_labour?: boolean; // Defaults to true for cement
  unloading_rate?: number;
  reference_no?: string;
  notes?: string;
  created_at: string;
}

export interface PumicePurchase {
  id: string;
  date: string;
  machine_id?: string;
  owner_name: string;
  supplier_driver_name: string;
  truck_plate_number: string;
  material_place?: string;
  quantity_trucks: number;
  unit: "Truck" | "Trip";
  unit_price: number;
  total_price: number;
  payment_status: "Paid" | "Partial" | "Credit";
  paid_amount: number;
  payment_method: "Cash" | "Transfer";
  reference_no?: string;
  notes?: string;
  created_at: string;
}

export interface CementTransaction {
  id: string;
  date: string;
  machine_id?: string; // "m-1" | "m-2" | "other"
  type: "Opening Stock" | "Purchase" | "Production Usage" | "Other Usage" | "Adjustment";
  quantity_bags: number; // signed: + for additions, - for deductions
  ref_id?: string; // production_id, purchase_id, or other_use_id
  notes?: string;
  created_at: string;
}

export interface HcbStockTransaction {
  id: string;
  date: string;
  machine_id: string;
  hcb_type_id: string;
  type: "Opening Stock" | "Production" | "Sale" | "Adjustment";
  quantity: number; // signed: + for additions, - for sales
  ref_id?: string;
  notes?: string;
  created_at: string;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  expense_type:
    | "Electricity"
    | "Fuel"
    | "Transport"
    | "Machine Maintenance"
    | "Machine Repair"
    | "Rent"
    | "Water"
    | "Other";
  title: string;
  price: number;
  paid_to: string;
  payment_method: "Cash" | "Transfer";
  receipt_no?: string;
  notes?: string;
  created_at: string;
}

export interface CementOtherUse {
  id: string;
  date: string;
  machine_id?: string; // "m-1" | "m-2" | "other"
  quantity_bags: number;
  purpose: "Maintenance / Foundation" | "Test Blocks" | "Damaged / Spoiled" | "Site Construction" | "Donation" | "Other";
  responsible_person: string;
  notes?: string;
  created_at: string;
}

export interface LabourRate {
  id: string;
  rate_type: string;
  unit: string;
  rate_amount: number;
  effective_date?: string;
  description?: string;
}

export interface LabourPaymentBreakdownItem {
  type: string;
  quantity: number;
  unit?: string;
  rate: number;
  total: number;
  notes?: string;
}

export interface LabourPayment {
  id: string;
  date: string;
  worker_name: string;
  labour_rate_id: string;
  labour_rate_type: string;
  quantity_or_units: number; // e.g. 500 panels, 2 days, 1 week
  unit_rate: number;
  total_amount: number;
  payment_method: "Cash" | "Transfer";
  voucher_no?: string;
  notes?: string;
  created_at: string;
  week_start?: string;
  week_end?: string;
  items?: LabourPaymentBreakdownItem[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: string;
  module: string;
  details: string;
  user: string;
}

export interface SupplierPayment {
  id: string;
  date: string;
  supplier_name: string;
  purchase_id?: string;
  material_name?: string;
  amount: number;
  method: "Cash" | "Transfer";
  reference_no?: string;
  notes?: string;
  created_at: string;
}

export interface MachineEfficiencyStats {
  machine_id: string;
  machine_code: string;
  machine_name: string;
  totalRuns: number;
  totalPanels: number;
  totalPressedBlocks: number;
  totalGoodBlocks: number;
  totalBrokenBlocks: number;
  breakageRatePct: number;
  cementBagsUsed: number;
  avgBlocksPerBag: number;
  cementCostPerBag: number;
  cementCostPerBlock: number;
  labourCostPerBlock: number;
  totalCostPerBlock: number;
  avgSellingPrice: number;
  estimatedMarginPerBlock: number;
}

export interface SystemAlert {
  id: string;
  category: "cement" | "hcb" | "customer_credit" | "supplier_credit";
  severity: "critical" | "warning";
  title: string;
  description: string;
  actionLabel: string;
  route: string;
}

export type NavGroup =
  | "Overview"
  | "Operations"
  | "Materials"
  | "Finance"
  | "Insights"
  | "System";

export interface ProformaItem {
  id: string;
  hcb_type_id?: string;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number; // Unit Price before 15% VAT
  vat_rate: number;   // 0.15
  vat_amount: number;
  total_inc_vat: number;
}

export interface ProformaInvoice {
  id: string;
  proforma_no: string;
  date: string;
  valid_until?: string;
  customer_id?: string;
  customer_name: string;
  customer_phone?: string;
  customer_tin?: string;
  delivery_location?: string;
  items: ProformaItem[];
  subtotal_excl_vat: number;
  total_vat_15: number;
  grand_total_inc_vat: number;
  validity_days?: number;
  transport_terms?: "included" | "excluded";
  payment_method?: string;
  account_number?: string;
  payment_terms?: string;
  notes?: string;
  created_at: string;
}

export type LetterLanguage = "am" | "en";
export type LetterFontSize = 12 | 14 | 16 | 18 | 20;

export interface OfficialLetter {
  id: string;
  ref_no: string;
  date: string; // YYYY-MM-DD (ISO)
  language: LetterLanguage;
  font_size: LetterFontSize;
  is_blank?: boolean;
  recipient_name?: string;
  recipient_organization?: string;
  recipient_address?: string;
  subject: string;
  salutation: string;
  body: string;
  closing: string;
  created_at: string;
  updated_at?: string;
}

export interface SupplyAgreement {
  id: string;
  contract_no: string;
  date: string; // YYYY-MM-DD (ISO)
  supplier_name?: string;
  supplier_address?: string;
  supplier_city?: string;
  supplier_woreda?: string;
  supplier_house_no?: string;
  supplier_tin?: string;
  supplier_phone?: string;
  customer_name: string;
  customer_address?: string;
  customer_city?: string;
  customer_woreda?: string;
  customer_house_no?: string;
  customer_tin?: string;
  customer_phone?: string;
  price_hcb_10: string;
  price_hcb_15: string;
  price_hcb_20: string;
  price_hcb_24: string;
  transport_included: boolean;
  transport_excluded: boolean;
  payment_block_qty?: string;
  payment_term_option?: string;
  payment_term_custom?: string;
  delivery_location?: string;
  section_5_custom_enabled?: boolean;
  section_5_custom_text?: string;
  created_at: string;
  updated_at?: string;
}
