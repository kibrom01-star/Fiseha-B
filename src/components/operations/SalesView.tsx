import React, { useState, useMemo } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useData } from "../../context/DataContext";
import type { SaleRecord, SaleItem, CustomerOrder, PaymentMethod, ProformaInvoice } from "../../types";
import { PageHeader } from "../common/PageHeader";
import { Button } from "../common/Button";
import { Badge } from "../common/Badge";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { EthiopianDateInput } from "../common/EthiopianDateInput";
import { EmptyState } from "../common/EmptyState";
import { Pagination } from "../common/Pagination";
import { PaymentMethodSelect } from "../common/PaymentMethodSelect";
import {
  formatCurrency,
  formatNumber,
  formatDateWithDay,
  formatShortDateWithDay,
  formatTime,
  todayISO,
  getNextCustomerInvoiceNumber,
  getNextFsNumber,
  getCustomerInvoicePrefix,
  toGdnDocumentNumber,
  normalizeEntityKey,
  getSundayToSaturdayWeek,
  calculateSaleTaxBreakdown,
  getSaleVatAmount,
  getSaleWhtAmount,
  isBeforeVatWhtEligible,
  WHT_BEFORE_VAT_THRESHOLD,
} from "../../lib/format";
import { isBankPaymentMethod, isCashPaymentMethod } from "../../lib/bankAccounts";
import { DeliveryInvoiceModal, type DeliveryInvoiceData } from "./DeliveryInvoiceModal";
import { ConvertToTaxSaleModal, type DeliveryConversionTarget } from "./ConvertToTaxSaleModal";
import { AutocompleteInput } from "../common/AutocompleteInput";
import { LoadedByField } from "../common/LoadedByField";
import { buildSavedCustomerSuggestions, type SavedCustomerSuggestion } from "../../lib/entitySuggestions";
import { useShortcutNew } from "../../lib/shortcuts";
import { buildOrderProgressByType, normalizeDispatchLineItems, projectOrderAfterDispatch } from "../../lib/invoiceProgress";
import { getNextReceiptCode } from "../../lib/receiptOrder";
import {
  clearDraft,
  FISEHA_DRAFTS_HYDRATED_EVENT,
  loadDraft,
  saveDraft,
} from "../../lib/draftStorage";
import { compareByDate, type DateSortOrder } from "../../lib/dateSort";

export interface UnifiedSaleItem {
  id: string;
  sourceType: "direct" | "order_dispatch";
  referenceNo: string;
  fsNo?: string;
  orderNumber?: string;
  tripNumber?: number;
  date: string;
  createdAt?: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerTin?: string;
  hcbTypeId: string;
  items?: SaleItem[];
  machineId?: string;
  quantity: number;
  orderTotalQty?: number;
  remainingQty?: number;
  unitPrice: number;
  totalPrice: number;
  paidAmount: number;
  balance: number;
  paymentStatus: "paid" | "partial" | "unpaid";
  paymentMethods: PaymentMethod[];
  paymentMethodLabel?: string;
  loadingStatus?: "Loaded by Labour" | "Not Loaded by Labour";
  deliveryLocation?: string;
  truckPlate?: string;
  driverName?: string;
  dispatcherName?: string;
  notes?: string;
  withVat: boolean;
  hasTaxAttachment: boolean;
  withWht: boolean;
  whtAmount: number;
  grossTotal: number;
  taxInvoiceDate?: string;
  taxBatchId?: string;
  rawSale?: SaleRecord;
  rawOrder?: CustomerOrder;
  rawDispatchId?: string;
}

export function SalesView() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    sales = [],
    orders = [],
    payments = [],
    manualVatSales = [],
    customers,
    machines,
    hcbTypes,
    getHcbStock,
    createSale,
    updateSale,
    updateOrderDispatch,
    deleteOrderDispatch,
    recordCustomerAccountPayment,
    getCustomerStats,
    deleteSale,
    deleteSalesBulk,
    getSalePaymentSummary,
  } = useData();

  const initialSaleDraft = useMemo(() => loadDraft<any>("sale_form"), []);
  const [addModalOpen, setAddModalOpen] = useState<boolean>(() => Boolean(initialSaleDraft?.isOpen));
  const [editingSaleId, setEditingSaleId] = useState<string | null>(
    () => initialSaleDraft?.data?.editingSaleId ?? null
  );
  const [editingOldStockMap, setEditingOldStockMap] = useState<Record<string, number> | null>(
    () => initialSaleDraft?.data?.editingOldStockMap ?? null
  );
  const [editingDispatchTarget, setEditingDispatchTarget] = useState<{
    orderId: string;
    dispatchId: string;
    orderNumber: string;
    tripNumber: number;
  } | null>(() => initialSaleDraft?.data?.editingDispatchTarget ?? null);
  const [draftRecovered, setDraftRecovered] = useState<boolean>(() => Boolean(initialSaleDraft?.isOpen));
  const [receiveMoneyOpen, setReceiveMoneyOpen] = useState(false);
  const [receiveCustId, setReceiveCustId] = useState<string>("");
  const [receiveAmount, setReceiveAmount] = useState<number | "">("");
  const [receiveDate, setReceiveDate] = useState<string>(todayISO());
  const [receiveMethod, setReceiveMethod] = useState<PaymentMethod | "">("");
  const [receiveRecNo, setReceiveRecNo] = useState<string>("");
  const [receiveNote, setReceiveNote] = useState<string>("");
  const [deleteTarget, setDeleteTarget] = useState<{
    saleId?: string;
    orderId?: string;
    dispatchId?: string;
    referenceNo: string;
    isDispatch: boolean;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [machineFilter, setMachineFilter] = useState<string>("all");
  const [hcbTypeFilter, setHcbTypeFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "direct" | "order_dispatch">("all");
  const [vatFilter, setVatFilter] = useState<"all" | "with_vat" | "without_vat">("all");
  const [dateSortOrder, setDateSortOrder] = useState<DateSortOrder>("desc");
  const [activeInvoice, setActiveInvoice] = useState<DeliveryInvoiceData | null>(null);
  const [hoveredSaleKey, setHoveredSaleKey] = useState<string | null>(null);
  const [selectedSaleKeys, setSelectedSaleKeys] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [convertTargets, setConvertTargets] = useState<DeliveryConversionTarget[]>([]);

  type SaleFormLineItem = {
    hcb_type_id: string;
    machine_id: string;
    quantity: number | "";
    unit_price: number | "";
  };

  const [invoiceManuallyEdited, setInvoiceManuallyEdited] = useState(false);

  // New Sale Form (Buyer 3-letter prefix sequential numbering starting from 001)
  const [formData, setFormData] = useState<{
    invoice_no: string;
    fs_no: string;
    date: string;
    customer_id: string;
    customer_name: string;
    customer_phone: string;
    customer_tin: string;
    machine_id: string;
    items: SaleFormLineItem[];
    with_vat: boolean;
    has_tax_attachment: boolean;
    with_wht: boolean;
    payment_status: "full" | "partial" | "unpaid" | "";
    paid_amount: number | "";
    payment_method: PaymentMethod | "";
    loading_status: "Loaded by Labour" | "Not Loaded by Labour";
    loaded_by: string;
    driver_name: string;
    truck_plate: string;
    dispatcher_name: string;
    delivery_location: string;
    notes: string;
  }>(() =>
    initialSaleDraft?.data?.formData || {
      invoice_no: "",
      fs_no: "",
      date: todayISO(),
      customer_id: "",
      customer_name: "",
      customer_phone: "",
      customer_tin: "",
      machine_id: "",
      items: [
        {
          hcb_type_id: "",
          machine_id: "",
          quantity: "",
          unit_price: "",
        },
      ],
      with_vat: false,
      has_tax_attachment: false,
      with_wht: false,
      payment_status: "",
      paid_amount: "",
      payment_method: "",
      loading_status: "Not Loaded by Labour",
      loaded_by: "",
      driver_name: "",
      truck_plate: "",
      dispatcher_name: "Rozi",
      delivery_location: "",
      notes: "",
    }
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);

  React.useEffect(() => {
    const handleHydrated = () => {
      if (!addModalOpen) {
        const d = loadDraft<any>("sale_form");
        if (d?.isOpen && d.data?.formData) {
          setEditingSaleId(d.data.editingSaleId ?? null);
          setEditingOldStockMap(d.data.editingOldStockMap ?? null);
          setEditingDispatchTarget(d.data.editingDispatchTarget ?? null);
          setFormData(d.data.formData);
          setDraftRecovered(true);
          setAddModalOpen(true);
        }
      }
    };
    window.addEventListener(FISEHA_DRAFTS_HYDRATED_EVENT, handleHydrated);
    return () => window.removeEventListener(FISEHA_DRAFTS_HYDRATED_EVENT, handleHydrated);
  }, [addModalOpen]);

  React.useEffect(() => {
    if (!addModalOpen) return;
    saveDraft(
      "sale_form",
      {
        editingSaleId,
        editingOldStockMap,
        editingDispatchTarget,
        formData,
      },
      {
        isOpen: true,
        summary: formData.customer_name.trim() || formData.invoice_no || "Draft",
      }
    );
  }, [addModalOpen, editingSaleId, editingOldStockMap, editingDispatchTarget, formData]);

  const closeSaleModal = () => {
    setAddModalOpen(false);
    setEditingSaleId(null);
    setEditingOldStockMap(null);
    setEditingDispatchTarget(null);
    setDraftRecovered(false);
    clearDraft("sale_form");
  };

  // Available stock for a specific machine & HCB type (restoring previous qty when editing same machine+type)
  const getAvailableStockForType = (machineId: string, hcbTypeId: string) => {
    if (!hcbTypeId) return 0;
    const base = getHcbStock(machineId, hcbTypeId);
    const restored = editingOldStockMap?.[`${machineId}|${hcbTypeId}`] || 0;
    return base + restored;
  };

  const liveTotalQty = useMemo(() => {
    return formData.items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
  }, [formData.items]);

  const liveGrossTotal = useMemo(() => {
    return formData.items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0),
      0
    );
  }, [formData.items]);

  const liveTaxBreakdown = useMemo(() => {
    return calculateSaleTaxBreakdown(liveGrossTotal, formData.with_vat, formData.with_wht);
  }, [liveGrossTotal, formData.with_vat, formData.with_wht]);

  const liveTotalPrice = liveTaxBreakdown.netTotal;

  const suggestedFsNo = useMemo(
    () => getNextFsNumber(sales, orders, manualVatSales),
    [sales, orders, manualVatSales]
  );

  const handleOpenAdd = () => {
    setEditingSaleId(null);
    setEditingOldStockMap(null);
    setEditingDispatchTarget(null);
    setInvoiceManuallyEdited(false);
    setFormData({
      invoice_no: "",
      fs_no: "",
      date: todayISO(),
      customer_id: "",
      customer_name: "",
      customer_phone: "",
      customer_tin: "",
      machine_id: "",
      items: [
        {
          hcb_type_id: "",
          machine_id: "",
          quantity: "",
          unit_price: "",
        },
      ],
      with_vat: false,
      has_tax_attachment: false,
      with_wht: false,
      payment_status: "",
      paid_amount: "",
      payment_method: "",
      loading_status: "Not Loaded by Labour",
      loaded_by: "",
      driver_name: "",
      truck_plate: "",
      dispatcher_name: "Rozi",
      delivery_location: "",
      notes: "",
    });
    setFormError(null);
    setDraftRecovered(false);
    setAddModalOpen(true);
  };

  useShortcutNew(handleOpenAdd);

  React.useEffect(() => {
    const proforma = (location.state as { fromProforma?: ProformaInvoice } | null)?.fromProforma;
    if (!proforma) return;

    const matchedCust = customers.find(
      (c) =>
        (proforma.customer_id && c.id === proforma.customer_id) ||
        normalizeEntityKey(c.name) === normalizeEntityKey(proforma.customer_name)
    );
    const defaultMach = machines[0]?.id || "";
    const mappedItems: SaleFormLineItem[] = (proforma.items || []).slice(0, 4).map((it) => {
      let resolvedTypeId = it.hcb_type_id || "";
      if (!resolvedTypeId && it.description) {
        const descLower = it.description.toLowerCase();
        const byCode = hcbTypes.find((h) => descLower.includes(h.code.toLowerCase()));
        if (byCode) resolvedTypeId = byCode.id;
      }
      const typeId = resolvedTypeId || hcbTypes[0]?.id || "";
      const bestMach =
        machines.find((m) => getHcbStock(m.id, typeId) > 0)?.id || defaultMach;
      return {
        hcb_type_id: typeId,
        machine_id: bestMach,
        quantity: Number(it.quantity) || "",
        unit_price: Number(it.unit_price) || "",
      };
    });

    const knownCodes = [
      ...sales.map((s) => s.invoice_no),
      ...orders.flatMap((o) => (o.dispatches || []).map((d) => d.sale_invoice_no)),
    ];

    setEditingSaleId(null);
    setEditingOldStockMap(null);
    setEditingDispatchTarget(null);
    setInvoiceManuallyEdited(false);
    setFormError(null);
    setDraftRecovered(false);
    setFormData({
      invoice_no: getNextCustomerInvoiceNumber(
        knownCodes,
        matchedCust?.name || proforma.customer_name,
        3,
        customers
      ),
      date: todayISO(),
      customer_id: matchedCust?.id || proforma.customer_id || "",
      customer_name: matchedCust?.name || proforma.customer_name || "",
      customer_phone: matchedCust?.phone || proforma.customer_phone || "",
      customer_tin: matchedCust?.tin || proforma.customer_tin || "",
      machine_id: mappedItems[0]?.machine_id || defaultMach,
      items:
        mappedItems.length > 0
          ? mappedItems
          : [
              {
                hcb_type_id: hcbTypes[0]?.id || "",
                machine_id: defaultMach,
                quantity: "",
                unit_price: "",
              },
            ],
      with_vat: Boolean((proforma.total_vat_15 || 0) > 0),
      has_tax_attachment: Boolean((proforma.total_vat_15 || 0) > 0),
      fs_no: (proforma.total_vat_15 || 0) > 0 ? suggestedFsNo : "",
      with_wht: false,
      payment_status: "full",
      paid_amount: "",
      payment_method: "Cash",
      loading_status: "Not Loaded by Labour",
      loaded_by: "",
      driver_name: matchedCust?.driver_name || "",
      truck_plate: matchedCust?.truck_plate || "",
      dispatcher_name: "Rozi",
      delivery_location: proforma.delivery_location || matchedCust?.address || "",
      notes: [`Converted from Proforma ${proforma.proforma_no}`, proforma.notes || ""]
        .filter(Boolean)
        .join(" — "),
    });
    setAddModalOpen(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, customers, hcbTypes, machines, sales, orders, getHcbStock, suggestedFsNo, navigate]);

  const handleOpenEdit = (item: UnifiedSaleItem) => {
    const linkedOrder = item.rawOrder;
    const linkedDispatch = linkedOrder?.dispatches?.find(
      (d) =>
        d.id === item.id ||
        (item.rawSale && d.created_sale_id === item.rawSale.id) ||
        Boolean(d.sale_invoice_no && d.sale_invoice_no === item.referenceNo)
    );

    const existingPayment = item.rawSale
      ? payments.find((p) => p.sale_id === item.rawSale!.id)
      : undefined;

    const matchedCustomer = customers.find(
      (c) =>
        c.id === item.customerId ||
        normalizeEntityKey(c.name) === normalizeEntityKey(item.customerName)
    );

    const defaultMach = item.machineId || machines[0]?.id || "";
    const initialItems: SaleFormLineItem[] =
      item.rawSale?.items && item.rawSale.items.length > 0
        ? item.rawSale.items.slice(0, 4).map((it) => ({
            hcb_type_id: it.hcb_type_id,
            machine_id: it.machine_id || defaultMach,
            quantity: it.quantity,
            unit_price: it.unit_price,
          }))
        : linkedDispatch?.items && linkedDispatch.items.length > 0
        ? linkedDispatch.items.slice(0, 4).map((it) => ({
            hcb_type_id: it.hcb_type_id,
            machine_id: it.machine_id || defaultMach,
            quantity: it.quantity,
            unit_price: it.unit_price ?? item.unitPrice,
          }))
        : [
            {
              hcb_type_id: item.hcbTypeId || hcbTypes[0]?.id || "",
              machine_id: defaultMach,
              quantity: item.quantity,
              unit_price: item.unitPrice,
            },
          ];

    const oldMap: Record<string, number> = {};
    if (item.rawSale?.items && item.rawSale.items.length > 0) {
      item.rawSale.items.forEach((it) => {
        const mId = it.machine_id || defaultMach;
        const key = `${mId}|${it.hcb_type_id}`;
        oldMap[key] = (oldMap[key] || 0) + (Number(it.quantity) || 0);
      });
    } else if (linkedDispatch?.items && linkedDispatch.items.length > 0) {
      linkedDispatch.items.forEach((it) => {
        const mId = it.machine_id || defaultMach;
        const key = `${mId}|${it.hcb_type_id}`;
        oldMap[key] = (oldMap[key] || 0) + (Number(it.quantity) || 0);
      });
    } else {
      const key = `${defaultMach}|${item.hcbTypeId}`;
      oldMap[key] = (oldMap[key] || 0) + (Number(item.quantity) || 0);
    }

    setEditingSaleId(item.rawSale?.id || null);
    setEditingOldStockMap(oldMap);
    setEditingDispatchTarget(
      linkedOrder && linkedDispatch
        ? {
            orderId: linkedOrder.id,
            dispatchId: linkedDispatch.id,
            orderNumber: linkedOrder.order_number,
            tripNumber: linkedDispatch.trip_number || 1,
          }
        : null
    );

    const mappedPayStatus: "full" | "partial" | "unpaid" =
      item.paymentStatus === "paid"
        ? "full"
        : item.paymentStatus === "partial"
        ? "partial"
        : "unpaid";

    setFormData({
      invoice_no: item.referenceNo,
      fs_no: item.fsNo || item.rawSale?.fs_no || linkedDispatch?.fs_no || "",
      date: item.date || todayISO(),
      customer_id: matchedCustomer?.id || "new",
      customer_name: item.customerName || "",
      customer_phone: item.customerPhone || matchedCustomer?.phone || "",
      customer_tin: item.rawSale?.customer_tin || item.rawOrder?.customer_tin || matchedCustomer?.tin || "",
      machine_id: defaultMach,
      items: initialItems,
      with_vat: Boolean(item.withVat),
      has_tax_attachment: Boolean(item.withVat && item.hasTaxAttachment),
      with_wht: Boolean(item.withVat && item.withWht),
      payment_status: mappedPayStatus,
      paid_amount: item.paidAmount,
      payment_method:
        (existingPayment?.method as PaymentMethod) ||
        linkedDispatch?.payment_method ||
        "Cash",
      loading_status: item.loadingStatus || "Not Loaded by Labour",
      loaded_by: item.rawSale?.loaded_by || linkedDispatch?.loaded_by || "",
      driver_name: item.driverName || "",
      truck_plate: item.truckPlate || "",
      dispatcher_name: item.dispatcherName || "Rozi",
      delivery_location: item.deliveryLocation || "",
      notes: item.notes || "",
    });
    setInvoiceManuallyEdited(true);
    setFormError(null);
    setDraftRecovered(false);
    setAddModalOpen(true);
  };

  const savedCustomerSuggestions = useMemo(
    () => buildSavedCustomerSuggestions({ customers, sales, orders }),
    [customers, sales, orders]
  );

  const allKnownSaleCodes = useMemo(
    () => [
      ...sales.map((s) => s.invoice_no),
      ...orders.flatMap((o) => (o.dispatches || []).map((d) => d.sale_invoice_no)),
    ],
    [sales, orders]
  );

  const applyCustomerSuggestion = (suggestion: SavedCustomerSuggestion) => {
    setFormData((prev) => ({
      ...prev,
      invoice_no:
        !editingSaleId && !editingDispatchTarget && !invoiceManuallyEdited
          ? getNextCustomerInvoiceNumber(allKnownSaleCodes, suggestion.name, 3, customers)
          : prev.invoice_no,
      customer_id: suggestion.customerId || "new",
      customer_name: suggestion.name,
      customer_phone: suggestion.phone || prev.customer_phone,
      customer_tin: suggestion.tin || prev.customer_tin,
      delivery_location: suggestion.address || prev.delivery_location,
      truck_plate: suggestion.truck_plate || prev.truck_plate,
      driver_name: suggestion.driver_name || prev.driver_name,
    }));
  };

  const handleCustomerChange = (custId: string) => {
    if (!custId || custId === "new") {
      setFormData((prev) => ({
        ...prev,
        invoice_no:
          !editingSaleId && !editingDispatchTarget && !invoiceManuallyEdited
            ? ""
            : prev.invoice_no,
        customer_id: custId,
        customer_name: "",
        customer_phone: "",
        customer_tin: "",
      }));
      return;
    }
    const found = customers.find((c) => c.id === custId);
    if (found) {
      const enriched = savedCustomerSuggestions.find(
        (s) => s.customerId === found.id || normalizeEntityKey(s.name) === normalizeEntityKey(found.name)
      );
      setFormData((prev) => ({
        ...prev,
        invoice_no:
          !editingSaleId && !editingDispatchTarget && !invoiceManuallyEdited
            ? getNextCustomerInvoiceNumber(allKnownSaleCodes, found.name, 3, customers)
            : prev.invoice_no,
        customer_id: found.id,
        customer_name: found.name,
        customer_phone: enriched?.phone || found.phone || "",
        customer_tin: enriched?.tin || found.tin || "",
        delivery_location: enriched?.address || found.address || prev.delivery_location,
        truck_plate: enriched?.truck_plate || found.truck_plate || prev.truck_plate,
        driver_name: enriched?.driver_name || found.driver_name || prev.driver_name,
      }));
    }
  };

  const handleAddSaleItem = () => {
    setFormData((prev) => {
      if (prev.items.length >= 4) return prev;
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            hcb_type_id: "",
            machine_id: "",
            quantity: "",
            unit_price: "",
          },
        ],
      };
    });
  };

  const handleRemoveSaleItem = (index: number) => {
    setFormData((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((_, idx) => idx !== index),
      };
    });
  };

  const handleUpdateSaleItem = (index: number, patch: Partial<SaleFormLineItem>) => {
    setFormData((prev) => {
      const nextItems = prev.items.map((it, idx) => {
        if (idx !== index) return it;
        const updated = { ...it, ...patch };
        if (patch.hcb_type_id !== undefined && patch.unit_price === undefined) {
          if (patch.hcb_type_id === "") {
            updated.unit_price = "";
          } else {
            const found = hcbTypes.find((t) => t.id === patch.hcb_type_id);
            if (found) updated.unit_price = found.default_price;
          }
        }
        return updated;
      });
      return { ...prev, items: nextItems };
    });
  };

  const handleCreateSaleSubmit = (e?: React.FormEvent, shouldPrint = true) => {
    e?.preventDefault();
    setFormError(null);

    if (!formData.customer_name.trim()) {
      setFormError("Customer Name is required.");
      return;
    }

    if (formData.items.length === 0 || formData.items.length > 4) {
      setFormError("Please add between 1 and 4 block types to this invoice.");
      return;
    }

    for (let i = 0; i < formData.items.length; i++) {
      const row = formData.items[i];
      if (!row.hcb_type_id) {
        setFormError(`Please select a block type for Item #${i + 1}.`);
        return;
      }
      if (!(row.machine_id || formData.machine_id)) {
        setFormError(`Please select a source machine line for Item #${i + 1}.`);
        return;
      }
      const q = Number(row.quantity);
      if (!q || q <= 0) {
        setFormError(`Please enter a valid quantity greater than 0 for Item #${i + 1}.`);
        return;
      }
    }

    if (!formData.payment_status) {
      setFormError("Please select Payment Terms.");
      return;
    }
    if (formData.payment_status !== "unpaid" && !formData.payment_method) {
      setFormError("Please select a Payment Method.");
      return;
    }

    const fallbackMachineId = formData.machine_id || "";
    const resolvedItems: SaleItem[] = formData.items.map((it) => ({
      hcb_type_id: it.hcb_type_id,
      quantity: Number(it.quantity) || 0,
      unit_price: Number(it.unit_price) || 0,
      machine_id: it.machine_id || fallbackMachineId,
    }));
    const primaryMachineId = resolvedItems[0]?.machine_id || fallbackMachineId;
    const resolvedPaymentStatus = formData.payment_status;
    const resolvedPaymentMethod = (formData.payment_method || "Cash") as PaymentMethod;
    const effectiveWithWht = Boolean(formData.with_vat && formData.with_wht && liveTaxBreakdown.whtAmount > 0);

    const qty = liveTotalQty;
    const totalAmount = liveTotalPrice;
    const avgUnitPrice =
      resolvedItems.length === 1
        ? resolvedItems[0].unit_price
        : qty > 0
        ? Math.round((liveGrossTotal / qty) * 100) / 100
        : resolvedItems[0].unit_price;

    const actualPaid =
      resolvedPaymentStatus === "full"
        ? totalAmount
        : resolvedPaymentStatus === "partial"
        ? Math.min(totalAmount, Math.max(0, Number(formData.paid_amount) || 0))
        : 0;

    const buildSavedInvoiceData = (
      orderMeta?: { orderNumber?: string; tripNumber?: number; order?: CustomerOrder; dispatchId?: string }
    ): DeliveryInvoiceData => {
      const primaryHcb = hcbTypes.find((t) => t.id === resolvedItems[0].hcb_type_id);
      const projectedOrder = orderMeta?.order
        ? projectOrderAfterDispatch(orderMeta.order, resolvedItems, orderMeta.dispatchId)
        : undefined;
      const orderProgressByType = projectedOrder
        ? buildOrderProgressByType(
            projectedOrder,
            hcbTypes,
            resolvedItems.map((it) => it.hcb_type_id)
          )
        : undefined;
      const matchedCust = customers.find(
        (c) =>
          c.id === formData.customer_id ||
          normalizeEntityKey(c.name) === normalizeEntityKey(formData.customer_name)
      );
      const orderRemainingQty = projectedOrder
        ? Math.max(0, (Number(projectedOrder.quantity) || 0) - (Number(projectedOrder.dispatched_quantity) || 0))
        : undefined;

      const resolvedInvoiceNo =
        formData.invoice_no.trim() ||
        getNextCustomerInvoiceNumber(
          sales.map((s) => s.invoice_no),
          formData.customer_name,
          3,
          customers
        );

      return {
        invoiceNo: resolvedInvoiceNo || getCustomerInvoicePrefix(formData.customer_name, customers),
        fsNo: formData.fs_no.trim() || undefined,
        orderNumber: orderMeta?.orderNumber,
        tripNumber: orderMeta?.tripNumber,
        date: formData.date,
        customerName: formData.customer_name.trim(),
        customerPhone: formData.customer_phone.trim() || matchedCust?.phone || undefined,
        customerTin: formData.customer_tin.trim() || matchedCust?.tin || undefined,
        deliveryLocation: formData.delivery_location.trim() || undefined,
        hcbTypeCode: primaryHcb?.code,
        hcbTypeName: primaryHcb?.name,
        hcbDescription: primaryHcb?.description,
        quantity: qty,
        unitPrice: avgUnitPrice,
        totalPrice: totalAmount,
        grossTotal: liveTaxBreakdown.grossTotal,
        withVat: Boolean(formData.with_vat),
        withWht: effectiveWithWht,
        whtAmount: liveTaxBreakdown.whtAmount,
        items: resolvedItems.map((r) => {
          const rHcb = hcbTypes.find((t) => t.id === r.hcb_type_id);
          const rMach = machines.find((m) => m.id === (r.machine_id || formData.machine_id));
          return {
            hcbTypeCode: rHcb?.code || "HCB",
            hcbTypeName: rHcb?.name,
            hcbDescription: rHcb?.description,
            machineCode: rMach?.code || (r.machine_id || formData.machine_id)?.toUpperCase(),
            quantity: r.quantity,
            unitPrice: r.unit_price,
            totalPrice: r.quantity * r.unit_price,
          };
        }),
        remainingQty: orderRemainingQty,
        orderTotalQty: projectedOrder?.quantity,
        orderProgressByType,
        truckPlate: formData.truck_plate.trim() || undefined,
        driverName: formData.driver_name.trim() || undefined,
        dispatcherName: formData.dispatcher_name.trim() || "Rozi",
        notes: formData.notes,
      };
    };

    const submitInvoiceNo =
      formData.invoice_no.trim() ||
      getNextCustomerInvoiceNumber(
        sales.map((s) => s.invoice_no),
        formData.customer_name,
        3,
        customers
      );

    if (editingDispatchTarget) {
      const dispatchItem = resolvedItems[0];
      const linkedOrder = orders.find((o) => o.id === editingDispatchTarget.orderId);
      const ok = updateOrderDispatch(editingDispatchTarget.orderId, editingDispatchTarget.dispatchId, {
        date: formData.date,
        machine_id: primaryMachineId,
        hcb_type_id: dispatchItem.hcb_type_id,
        quantity: qty,
        items: resolvedItems.map((it) => ({
          hcb_type_id: it.hcb_type_id,
          quantity: it.quantity,
          machine_id: it.machine_id || primaryMachineId,
          unit_price: it.unit_price,
        })),
        unit_price: avgUnitPrice,
        with_vat: Boolean(formData.with_vat),
        has_tax_attachment: formData.with_vat ? Boolean(formData.has_tax_attachment) : undefined,
        with_wht: effectiveWithWht,
        sale_invoice_no: submitInvoiceNo,
        fs_no: formData.fs_no.trim(),
        loading_status: formData.loading_status,
        loaded_by: formData.loading_status === "Loaded by Labour" ? (formData.loaded_by.trim() || undefined) : undefined,
        driver_name: formData.driver_name.trim() || undefined,
        truck_plate: formData.truck_plate.trim() || undefined,
        dispatcher_name: formData.dispatcher_name.trim() || "Rozi",
        delivery_location: formData.delivery_location.trim(),
        notes: formData.notes,
        paymentConfig: {
          payment_status: resolvedPaymentStatus,
          paid_amount: actualPaid,
          payment_method: resolvedPaymentMethod,
        },
      });
      if (ok) {
        if (shouldPrint) {
          setActiveInvoice(
            buildSavedInvoiceData({
              orderNumber: editingDispatchTarget.orderNumber,
              tripNumber: editingDispatchTarget.tripNumber,
              order: linkedOrder,
              dispatchId: editingDispatchTarget.dispatchId,
            })
          );
        }
        closeSaleModal();
      }
      return;
    }

    if (editingSaleId) {
      const ok = updateSale(
        editingSaleId,
        {
          invoice_no: submitInvoiceNo,
          fs_no: formData.fs_no.trim(),
          date: formData.date,
          customer_id: formData.customer_id === "new" ? "" : formData.customer_id,
          customer_name: formData.customer_name,
          customer_phone: formData.customer_phone,
          customer_tin: formData.customer_tin.trim() || undefined,
          machine_id: primaryMachineId,
          hcb_type_id: resolvedItems[0].hcb_type_id,
          quantity: qty,
          unit_price: avgUnitPrice,
          items: resolvedItems,
          with_vat: Boolean(formData.with_vat),
          has_tax_attachment: formData.with_vat ? Boolean(formData.has_tax_attachment) : undefined,
          with_wht: effectiveWithWht,
          wht_amount: liveTaxBreakdown.whtAmount,
          loading_status: formData.loading_status,
          loaded_by: formData.loading_status === "Loaded by Labour" ? (formData.loaded_by.trim() || undefined) : undefined,
          driver_name: formData.driver_name.trim() || undefined,
          truck_plate: formData.truck_plate.trim() || undefined,
          dispatcher_name: formData.dispatcher_name.trim() || "Rozi",
          site_delivery: Boolean(formData.delivery_location.trim()),
          delivery_location: formData.delivery_location.trim(),
          notes: formData.notes,
        },
        {
          payment_status: resolvedPaymentStatus,
          paid_amount: actualPaid,
          payment_method: resolvedPaymentMethod,
        }
      );
      if (ok) {
        if (shouldPrint) {
          setActiveInvoice(buildSavedInvoiceData());
        }
        closeSaleModal();
      }
      return;
    }

    const ok = createSale(
      {
        invoice_no: submitInvoiceNo,
        fs_no: formData.fs_no.trim() || undefined,
        date: formData.date,
        customer_id: formData.customer_id === "new" ? "" : formData.customer_id,
        customer_name: formData.customer_name,
        customer_phone: formData.customer_phone,
        customer_tin: formData.customer_tin.trim() || undefined,
        machine_id: primaryMachineId,
        hcb_type_id: resolvedItems[0].hcb_type_id,
        quantity: qty,
        unit_price: avgUnitPrice,
        items: resolvedItems,
        with_vat: Boolean(formData.with_vat),
        has_tax_attachment: formData.with_vat ? Boolean(formData.has_tax_attachment) : undefined,
        with_wht: effectiveWithWht,
        wht_amount: liveTaxBreakdown.whtAmount,
        loading_status: formData.loading_status,
        loaded_by: formData.loading_status === "Loaded by Labour" ? (formData.loaded_by.trim() || undefined) : undefined,
        driver_name: formData.driver_name.trim() || undefined,
        truck_plate: formData.truck_plate.trim() || undefined,
        dispatcher_name: formData.dispatcher_name.trim() || "Rozi",
        site_delivery: Boolean(formData.delivery_location.trim()),
        delivery_location: formData.delivery_location.trim(),
        notes: formData.notes,
      },
      actualPaid,
      resolvedPaymentMethod
    );

    if (ok) {
      if (shouldPrint) {
        setActiveInvoice(buildSavedInvoiceData());
      }
      closeSaleModal();
    }
  };

  const customersWithStats = useMemo(() => {
    return customers
      .map((c) => ({
        ...c,
        stats: getCustomerStats(c.id),
      }))
      .sort((a, b) => b.stats.balance - a.stats.balance);
  }, [customers, getCustomerStats]);

  const selectedReceiveCustomer = useMemo(() => {
    return customersWithStats.find((c) => c.id === receiveCustId);
  }, [customersWithStats, receiveCustId]);

  const handleOpenReceiveMoney = () => {
    setReceiveCustId("");
    setReceiveAmount("");
    setReceiveDate(todayISO());
    setReceiveMethod("");
    setReceiveRecNo(getNextReceiptCode(payments));
    setReceiveNote("");
    setPayError(null);
    setReceiveMoneyOpen(true);
  };

  const handleSaveReceiveMoney = (e: React.FormEvent) => {
    e.preventDefault();
    setPayError(null);
    if (!receiveCustId) {
      setPayError("Please select a customer.");
      return;
    }
    if (!receiveMethod) {
      setPayError("Please select a payment method.");
      return;
    }
    const amt = Number(receiveAmount);
    if (!amt || amt <= 0) {
      setPayError("Please enter a valid payment amount greater than 0.");
      return;
    }
    const ok = recordCustomerAccountPayment(
      receiveCustId,
      amt,
      receiveMethod,
      receiveDate,
      receiveNote.trim(),
      receiveRecNo.trim()
    );
    if (ok) {
      setReceiveMoneyOpen(false);
    }
  };

  // Unified Sales and Order Dispatches List (Orders themselves are NOT included as sales items)
  const unifiedSales = useMemo<UnifiedSaleItem[]>(() => {
    const safeSales = Array.isArray(sales) ? sales.filter(Boolean) : [];
    const safeOrders = Array.isArray(orders) ? orders.filter(Boolean) : [];
    const safePayments = Array.isArray(payments) ? payments.filter(Boolean) : [];

    const paymentsBySale = new Map<string, PaymentMethod[]>();
    for (let i = 0; i < safePayments.length; i++) {
      const p = safePayments[i];
      if (!p.sale_id || (Number(p.amount) || 0) <= 0) continue;
      const m = p.method;
      if (!m || !String(m).trim()) continue;
      const list = paymentsBySale.get(p.sale_id);
      if (list) {
        if (!list.includes(m)) list.push(m);
      } else {
        paymentsBySale.set(p.sale_id, [m]);
      }
    }

    // 1. Direct Sales and Dispatches recorded in sales array
    const directItems: UnifiedSaleItem[] = safeSales.map((s) => {
      const summary = getSalePaymentSummary(s.id);

      // Find if this sale was created from an order dispatch
      const linkedOrder = safeOrders.find(
        (o) =>
          Boolean(o.sale_invoice_no && s.invoice_no && o.sale_invoice_no === s.invoice_no) ||
          o.dispatches?.some(
            (d) =>
              d.created_sale_id === s.id ||
              Boolean(d.sale_invoice_no && s.invoice_no && d.sale_invoice_no === s.invoice_no)
          ) ||
          Boolean(s.notes && o.order_number && s.notes.includes(o.order_number))
      );

      const linkedDispatch = linkedOrder?.dispatches?.find(
        (d) =>
          d.created_sale_id === s.id ||
          Boolean(d.sale_invoice_no && s.invoice_no && d.sale_invoice_no === s.invoice_no)
      );

      const matchedItem = linkedOrder?.items?.find(
        (it) => it.hcb_type_id === (linkedDispatch?.hcb_type_id || s.hcb_type_id)
      );
      const remainingQty = linkedOrder
        ? matchedItem
          ? Math.max(0, (Number(matchedItem.quantity) || 0) - (Number(matchedItem.dispatched_quantity) || 0))
          : Math.max(0, (Number(linkedOrder.quantity) || 0) - (Number(linkedOrder.dispatched_quantity) || 0))
        : undefined;

      const isOrderDispatch = Boolean(linkedOrder || linkedDispatch);

      const saleItems: SaleItem[] =
        s.items && s.items.length > 0
          ? s.items
          : [
              {
                hcb_type_id: String(s.hcb_type_id || ""),
                quantity: Number(s.quantity) || 0,
                unit_price: Number(s.unit_price) || 0,
                machine_id: s.machine_id,
              },
            ];

      const matchedCust = customers.find(
        (c) =>
          (s.customer_id && c.id === s.customer_id) ||
          (s.customer_name && normalizeEntityKey(c.name) === normalizeEntityKey(s.customer_name))
      );

      const recordedMethods = paymentsBySale.get(s.id) || [];
      const resolvedMethods: PaymentMethod[] =
        recordedMethods.length > 0
          ? recordedMethods
          : summary.paid > 0 && linkedDispatch?.payment_method
          ? [linkedDispatch.payment_method]
          : [];
      const paymentMethodLabel = resolvedMethods.length > 0 ? resolvedMethods.join(" + ") : undefined;

      return {
        id: s.id,
        sourceType: isOrderDispatch ? "order_dispatch" : "direct",
        referenceNo:
          toGdnDocumentNumber(s.invoice_no) ||
          getCustomerInvoicePrefix(matchedCust?.name || s.customer_name, customers),
        fsNo: s.fs_no || linkedDispatch?.fs_no || undefined,
        orderNumber: linkedOrder?.order_number,
        tripNumber: linkedDispatch?.trip_number,
        date: String(s.date || ""),
        createdAt: s.created_at || linkedDispatch?.created_at,
        customerId: String(matchedCust?.id || s.customer_id || ""),
        customerName: String(matchedCust?.name || s.customer_name || "Customer"),
        customerPhone: matchedCust?.phone || s.customer_phone,
        customerTin: s.customer_tin || linkedOrder?.customer_tin || matchedCust?.tin,
        hcbTypeId: String(s.hcb_type_id || ""),
        items: saleItems,
        machineId: s.machine_id,
        quantity: Number(s.quantity) || 0,
        orderTotalQty: matchedItem ? matchedItem.quantity : linkedOrder?.quantity,
        remainingQty,
        unitPrice: Number(s.unit_price) || 0,
        totalPrice: Number(s.total_price) || 0,
        paidAmount: summary.paid,
        balance: summary.balance,
        paymentStatus: summary.status.toLowerCase() as "paid" | "partial" | "unpaid",
        paymentMethods: resolvedMethods,
        paymentMethodLabel,
        loadingStatus: s.loading_status,
        deliveryLocation: s.delivery_location || linkedOrder?.delivery_location,
        truckPlate: s.truck_plate || linkedDispatch?.truck_plate,
        driverName: s.driver_name || linkedDispatch?.driver_name,
        dispatcherName: s.dispatcher_name || linkedDispatch?.dispatcher_name || "Rozi",
        notes: s.notes,
        withVat: Boolean(s.with_vat ?? linkedDispatch?.with_vat ?? linkedOrder?.with_vat),
        hasTaxAttachment: Boolean(
          (s.with_vat ?? linkedDispatch?.with_vat ?? linkedOrder?.with_vat) &&
            (s.has_tax_attachment ?? linkedDispatch?.has_tax_attachment ?? linkedOrder?.has_tax_attachment) !== false
        ),
        withWht: Boolean(
          (s.with_vat ?? linkedDispatch?.with_vat ?? linkedOrder?.with_vat) &&
            (s.with_wht ?? linkedDispatch?.with_wht ?? linkedOrder?.with_wht)
        ),
        whtAmount: getSaleWhtAmount({
          total_price: s.total_price,
          with_vat: Boolean(s.with_vat ?? linkedDispatch?.with_vat ?? linkedOrder?.with_vat),
          with_wht: Boolean(s.with_wht ?? linkedDispatch?.with_wht ?? linkedOrder?.with_wht),
          wht_amount: s.wht_amount,
        }),
        grossTotal:
          (Number(s.total_price) || 0) +
          getSaleWhtAmount({
            total_price: s.total_price,
            with_vat: Boolean(s.with_vat ?? linkedDispatch?.with_vat ?? linkedOrder?.with_vat),
            with_wht: Boolean(s.with_wht ?? linkedDispatch?.with_wht ?? linkedOrder?.with_wht),
            wht_amount: s.wht_amount,
            tax_batch_id: s.tax_batch_id,
          }),
        taxInvoiceDate: s.tax_invoice_date,
        taxBatchId: s.tax_batch_id,
        rawSale: s,
        rawOrder: linkedOrder,
        rawDispatchId: linkedDispatch?.id,
      };
    });

    // 2. Any additional standalone order dispatches not in sales
    const standaloneDispatches: UnifiedSaleItem[] = [];
    safeOrders.forEach((o) => {
      const matchedCust = customers.find(
        (c) =>
          (o.customer_id && c.id === o.customer_id) ||
          (o.customer_name && normalizeEntityKey(c.name) === normalizeEntityKey(o.customer_name))
      );
      (o.dispatches || []).forEach((d) => {
        if (!d) return;
        const alreadyInSales = safeSales.some(
          (s) =>
            (d.created_sale_id && s.id === d.created_sale_id) ||
            (d.sale_invoice_no && s.invoice_no === d.sale_invoice_no)
        );
        if (!alreadyInSales) {
          const dispLines = normalizeDispatchLineItems(d, o);
          const tripQty = dispLines.reduce((sum, li) => sum + li.quantity, 0) || Number(d.quantity) || 0;
          const tripGrossTotal = dispLines.reduce((sum, li) => sum + li.quantity * li.unit_price, 0);
          const dispWithVat = Boolean(d.with_vat ?? o.with_vat);
          const dispWithWht = Boolean(dispWithVat && (d.with_wht ?? o.with_wht));
          const tripBreakdown = calculateSaleTaxBreakdown(tripGrossTotal, dispWithVat, dispWithWht);
          const tripTotal = tripBreakdown.netTotal;
          const unitPrice =
            dispLines.length === 1
              ? dispLines[0].unit_price
              : tripQty > 0
              ? Math.round((tripGrossTotal / tripQty) * 100) / 100
              : Number(d.unit_price || o.unit_price) || 34;
          const paid = Number(d.paid_amount) || 0;
          const bal = Math.max(0, tripTotal - paid);
          const itemHcbId = dispLines[0]?.hcb_type_id || d.hcb_type_id || o.hcb_type_id;
          const matchedItem = o.items?.find((it) => it.hcb_type_id === itemHcbId);
          const remainingQty = matchedItem
            ? Math.max(0, (Number(matchedItem.quantity) || 0) - (Number(matchedItem.dispatched_quantity) || 0))
            : Math.max(0, (Number(o.quantity) || 0) - (Number(o.dispatched_quantity) || 0));

          standaloneDispatches.push({
            id: d.id,
            sourceType: "order_dispatch",
            referenceNo:
              toGdnDocumentNumber(d.sale_invoice_no) ||
              `${getCustomerInvoicePrefix(matchedCust?.name || o.customer_name, customers)}-${String(d.trip_number || 1).padStart(3, "0")}`,
            fsNo: d.fs_no || undefined,
            orderNumber: o.order_number,
            tripNumber: d.trip_number,
            date: String(d.date || ""),
            createdAt: d.created_at,
            customerId: String(matchedCust?.id || o.customer_id || ""),
            customerName: String(matchedCust?.name || o.customer_name || "Customer"),
            customerPhone: matchedCust?.phone || o.customer_phone,
            customerTin: o.customer_tin || matchedCust?.tin,
            hcbTypeId: String(itemHcbId || ""),
            items: dispLines.map((li) => ({
              hcb_type_id: li.hcb_type_id,
              quantity: li.quantity,
              unit_price: li.unit_price,
              machine_id: li.machine_id,
            })),
            machineId: d.machine_id,
            quantity: tripQty,
            orderTotalQty: matchedItem ? matchedItem.quantity : o.quantity,
            remainingQty,
            unitPrice,
            totalPrice: tripTotal,
            paidAmount: paid,
            balance: bal,
            paymentStatus: bal <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid",
            paymentMethods: paid > 0 && d.payment_method ? [d.payment_method] : [],
            paymentMethodLabel: paid > 0 && d.payment_method ? d.payment_method : undefined,
            loadingStatus: d.loading_status,
            deliveryLocation: d.delivery_location || o.delivery_location,
            truckPlate: d.truck_plate,
            driverName: d.driver_name,
            dispatcherName: d.dispatcher_name || "Rozi",
            notes: d.notes,
            withVat: dispWithVat,
            hasTaxAttachment: Boolean(dispWithVat && (d.has_tax_attachment ?? o.has_tax_attachment) !== false),
            withWht: dispWithWht,
            whtAmount: tripBreakdown.whtAmount,
            grossTotal: tripBreakdown.grossTotal,
            taxInvoiceDate: d.tax_invoice_date,
            taxBatchId: d.tax_batch_id,
            rawOrder: o,
            rawDispatchId: d.id,
          });
        }
      });
    });

    // NOTICE: We do NOT include raw orders (e.g. 10,000 blocks). Only the dispatched part is shown!
    return [...directItems, ...standaloneDispatches].sort((a, b) =>
      compareByDate(a.date, b.date, "desc", a.createdAt, b.createdAt)
    );
  }, [sales, orders, payments, customers, getSalePaymentSummary]);

  const itemMatchesMachine = (item: UnifiedSaleItem, mId: string) => {
    const rows =
      item.items && item.items.length > 0 ? item.items : [{ machine_id: item.machineId }];
    return rows.some((r) => (r.machine_id || item.machineId) === mId);
  };

  const itemMatchesHcbType = (item: UnifiedSaleItem, hcbId: string) => {
    const rows =
      item.items && item.items.length > 0 ? item.items : [{ hcb_type_id: item.hcbTypeId }];
    return rows.some((r) => (r.hcb_type_id || item.hcbTypeId) === hcbId);
  };

  // Filtered List
  const filtered = useMemo(() => {
    return unifiedSales
      .filter((item) => {
        if (typeFilter !== "all" && item.sourceType !== typeFilter) return false;
        if (machineFilter !== "all" && !itemMatchesMachine(item, machineFilter)) return false;
        if (hcbTypeFilter !== "all" && !itemMatchesHcbType(item, hcbTypeFilter)) return false;
        if (statusFilter === "cash") {
          if (!item.paymentMethods.some((m) => isCashPaymentMethod(m))) return false;
        } else if (statusFilter === "transfer") {
          if (!item.paymentMethods.some((m) => isBankPaymentMethod(m))) return false;
        } else if (statusFilter !== "all" && item.paymentStatus !== statusFilter) {
          return false;
        }
        if (vatFilter === "with_vat" && !item.withVat) return false;
        if (vatFilter === "without_vat" && item.withVat) return false;

        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const matchRef = String(item.referenceNo || "").toLowerCase().includes(q);
          const matchFs = String(item.fsNo || "").toLowerCase().includes(q);
          const matchOrder = String(item.orderNumber || "").toLowerCase().includes(q);
          const matchCust = String(item.customerName || "").toLowerCase().includes(q);
          const matchPhone = String(item.customerPhone || "").toLowerCase().includes(q);
          const matchDate = String(item.date || "").toLowerCase().includes(q);
          const matchDriver = String(item.driverName || "").toLowerCase().includes(q);
          const matchPlate = String(item.truckPlate || "").toLowerCase().includes(q);
          const matchMethod = String(item.paymentMethodLabel || "").toLowerCase().includes(q);
          const matchBlockType =
            (item.items && item.items.length > 0
              ? item.items
              : [{ hcb_type_id: item.hcbTypeId }]
            ).some((it) => {
              const t = hcbTypes.find((x) => x.id === it.hcb_type_id);
              return (
                String(t?.code || "").toLowerCase().includes(q) ||
                String(t?.name || "").toLowerCase().includes(q)
              );
            });
          if (!matchRef && !matchFs && !matchOrder && !matchCust && !matchPhone && !matchDate && !matchDriver && !matchPlate && !matchMethod && !matchBlockType) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => compareByDate(a.date, b.date, dateSortOrder, a.createdAt, b.createdAt));
  }, [unifiedSales, typeFilter, machineFilter, hcbTypeFilter, statusFilter, vatFilter, search, hcbTypes, dateSortOrder]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const toSelectionTarget = (item: UnifiedSaleItem): DeliveryConversionTarget | null => {
    if (item.rawSale) {
      return {
        key: `sale:${item.rawSale.id}`,
        saleId: item.rawSale.id,
        orderId: item.rawOrder?.id,
        dispatchId: item.rawDispatchId,
      };
    }
    if (item.rawOrder && item.rawDispatchId) {
      return {
        key: `disp:${item.rawOrder.id}:${item.rawDispatchId}`,
        orderId: item.rawOrder.id,
        dispatchId: item.rawDispatchId,
      };
    }
    return null;
  };

  const toTaxConversionTarget = (item: UnifiedSaleItem): DeliveryConversionTarget | null => {
    if (!item.withVat) return null;
    if (item.quantity <= 0 && item.totalPrice <= 0) return null;
    return toSelectionTarget(item);
  };

  const selectedKeySet = useMemo(() => new Set(selectedSaleKeys), [selectedSaleKeys]);

  const pageSelectableKeys = useMemo(
    () =>
      paginatedItems
        .map((it) => toSelectionTarget(it)?.key)
        .filter((k): k is string => Boolean(k)),
    [paginatedItems]
  );

  const allPageSelected =
    pageSelectableKeys.length > 0 && pageSelectableKeys.every((k) => selectedKeySet.has(k));

  const selectedDeleteTargets = useMemo(
    () =>
      unifiedSales
        .map((it) => toSelectionTarget(it))
        .filter((t): t is DeliveryConversionTarget => Boolean(t && selectedKeySet.has(t.key))),
    [unifiedSales, selectedKeySet]
  );

  const selectedTaxTargets = useMemo(
    () =>
      unifiedSales
        .map((it) => toTaxConversionTarget(it))
        .filter((t): t is DeliveryConversionTarget => Boolean(t && selectedKeySet.has(t.key))),
    [unifiedSales, selectedKeySet]
  );

  const toggleSelectSaleKey = (key: string) => {
    setSelectedSaleKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleSelectPageAll = () => {
    if (allPageSelected) {
      const pageSet = new Set(pageSelectableKeys);
      setSelectedSaleKeys((prev) => prev.filter((k) => !pageSet.has(k)));
    } else {
      setSelectedSaleKeys((prev) => Array.from(new Set([...prev, ...pageSelectableKeys])));
    }
  };

  const openBulkConvertModal = (overrideTargets?: DeliveryConversionTarget[]) => {
    if (overrideTargets && overrideTargets.length > 0) {
      setConvertTargets(overrideTargets);
    } else {
      setConvertTargets(selectedTaxTargets);
    }
    setConvertModalOpen(true);
  };

  // Weekly totals map keyed by Sunday ISO date (Sunday – Saturday)
  const weeklyStatsMap = useMemo(() => {
    const map = new Map<
      string,
      { weekLabel: string; count: number; blocks: number; total: number; paid: number; balance: number }
    >();
    filtered.forEach((item) => {
      const week = getSundayToSaturdayWeek(item.date);
      const existing = map.get(week.sundayISO);
      if (existing) {
        existing.count += 1;
        existing.blocks += Number(item.quantity) || 0;
        existing.total += Number(item.totalPrice) || 0;
        existing.paid += Number(item.paidAmount) || 0;
        existing.balance += Number(item.balance) || 0;
      } else {
        map.set(week.sundayISO, {
          weekLabel: week.weekLabel,
          count: 1,
          blocks: Number(item.quantity) || 0,
          total: Number(item.totalPrice) || 0,
          paid: Number(item.paidAmount) || 0,
          balance: Number(item.balance) || 0,
        });
      }
    });
    return map;
  }, [filtered]);

  // Per-Filter Sums (always show total sum of every filter category)
  const filterTotals = useMemo(() => {
    const sumItems = (items: UnifiedSaleItem[]) =>
      items.reduce(
        (acc, i) => ({
          count: acc.count + 1,
          total: acc.total + i.totalPrice,
        }),
        { count: 0, total: 0 }
      );

    const byMachine: Record<string, { count: number; total: number }> = {};
    machines.forEach((m) => {
      byMachine[m.id] = sumItems(unifiedSales.filter((i) => itemMatchesMachine(i, m.id)));
    });

    const byHcbType: Record<string, { count: number; blocks: number; total: number }> = {};
    hcbTypes.forEach((t) => {
      const matching = unifiedSales.filter((i) => itemMatchesHcbType(i, t.id));
      const blocks = matching.reduce((sum, item) => {
        const rows =
          item.items && item.items.length > 0
            ? item.items
            : [{ hcb_type_id: item.hcbTypeId, quantity: item.quantity }];
        return (
          sum +
          rows
            .filter((r) => (r.hcb_type_id || item.hcbTypeId) === t.id)
            .reduce((s, r) => s + (Number(r.quantity) || 0), 0)
        );
      }, 0);
      byHcbType[t.id] = {
        ...sumItems(matching),
        blocks,
      };
    });

    return {
      all: sumItems(unifiedSales),
      direct: sumItems(unifiedSales.filter((i) => i.sourceType === "direct")),
      orderDispatch: sumItems(unifiedSales.filter((i) => i.sourceType === "order_dispatch")),
      withVat: sumItems(unifiedSales.filter((i) => i.withVat)),
      withoutVat: sumItems(unifiedSales.filter((i) => !i.withVat)),
      paid: sumItems(unifiedSales.filter((i) => i.paymentStatus === "paid")),
      partial: sumItems(unifiedSales.filter((i) => i.paymentStatus === "partial")),
      unpaid: sumItems(unifiedSales.filter((i) => i.paymentStatus === "unpaid")),
      cash: sumItems(unifiedSales.filter((i) => i.paymentMethods.some((m) => isCashPaymentMethod(m)))),
      transfer: sumItems(unifiedSales.filter((i) => i.paymentMethods.some((m) => isBankPaymentMethod(m)))),
      byMachine,
      byHcbType,
    };
  }, [unifiedSales, machines, hcbTypes]);

  const isFiltered =
    typeFilter !== "all" ||
    machineFilter !== "all" ||
    hcbTypeFilter !== "all" ||
    statusFilter !== "all" ||
    vatFilter !== "all" ||
    Boolean(search.trim());

  // Dynamic Summary Metrics (reflects the currently active filters)
  const summaryMetrics = useMemo(() => {
    const totalRev = filtered.reduce((acc, i) => acc + i.totalPrice, 0);
    const totalCollected = filtered.reduce((acc, i) => acc + i.paidAmount, 0);
    const totalOutstanding = filtered.reduce((acc, i) => acc + i.balance, 0);
    const withVatTotal = filtered.reduce((acc, i) => acc + (i.withVat ? i.totalPrice : 0), 0);
    const vatAmount = filtered.reduce(
      (acc, i) =>
        acc +
        getSaleVatAmount({
          total_price: i.totalPrice,
          with_vat: i.withVat,
          with_wht: i.withWht,
          wht_amount: i.whtAmount,
        }),
      0
    );
    const whtTotal = filtered.reduce((acc, i) => acc + (i.whtAmount || 0), 0);

    const typeMap: Record<string, { hcbTypeId: string; code: string; name: string; quantity: number; revenue: number }> = {};
    filtered.forEach((item) => {
      const rows =
        item.items && item.items.length > 0
          ? item.items
          : [{ hcb_type_id: item.hcbTypeId, quantity: item.quantity, unit_price: item.unitPrice }];
      const matchingRows =
        hcbTypeFilter !== "all"
          ? rows.filter((r) => (r.hcb_type_id || item.hcbTypeId) === hcbTypeFilter)
          : rows;
      matchingRows.forEach((r) => {
        const id = r.hcb_type_id || "unknown";
        const t = hcbTypes.find((x) => x.id === id);
        const code = t?.code || id || "HCB";
        const name = t?.name || code;
        const q = Number(r.quantity) || 0;
        const rev = q * (Number(r.unit_price) || 0);
        if (!typeMap[id]) {
          typeMap[id] = { hcbTypeId: id, code, name, quantity: 0, revenue: 0 };
        }
        typeMap[id].quantity += q;
        typeMap[id].revenue += rev;
      });
    });
    const blocksByType = Object.values(typeMap).sort((a, b) => b.quantity - a.quantity);
    const totalBlocksSold =
      hcbTypeFilter !== "all"
        ? blocksByType.reduce((acc, bt) => acc + bt.quantity, 0)
        : filtered.reduce((acc, i) => acc + i.quantity, 0);

    return {
      totalRev,
      totalCollected,
      totalOutstanding,
      totalBlocksSold,
      withVatTotal,
      vatAmount,
      whtTotal,
      blocksByType,
    };
  }, [filtered, hcbTypes, hcbTypeFilter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & Revenue Register"
        subtitle="Manage direct block sales and customer order invoices"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {vatFilter === "with_vat" && (
              <Button
                variant="outline"
                onClick={() => openBulkConvertModal()}
                className="whitespace-nowrap border-emerald-600/40 text-emerald-800 hover:bg-emerald-50"
              >
                Bulk Tax Changer (Inc-VAT)
              </Button>
            )}
            <Link
              to="/proforma"
              className="inline-flex items-center px-3 py-1.5 rounded border border-border bg-white hover:bg-slate-100 text-xs font-bold text-foreground transition"
            >
              Proforma Invoice
            </Link>
            <Button onClick={handleOpenAdd}>
              New Direct Sale
            </Button>
          </div>
        }
      />

      {/* KPI Summary Cards - High Contrast Grayscale (Updates for every active filter) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            {isFiltered ? "Filtered Sales Value" : "Total Sales Value"}
          </span>
          <p className="text-lg sm:text-xl font-black text-foreground tabular-nums">
            {formatCurrency(summaryMetrics.totalRev)}
          </p>
          <span className="text-[10px] text-muted-foreground font-semibold block">
            Across {filtered.length} {isFiltered ? "matching" : "total"} transaction records
          </span>
          {summaryMetrics.withVatTotal > 0 && (
            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold block">
              VAT Incl.: {formatCurrency(summaryMetrics.withVatTotal)}
            </span>
          )}
        </div>

        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Cash &amp; Transfers Collected
          </span>
          <p className="text-lg sm:text-xl font-black text-foreground tabular-nums">
            {formatCurrency(summaryMetrics.totalCollected)}
          </p>
          <span className="text-[10px] text-muted-foreground font-semibold">
            {summaryMetrics.totalRev > 0
              ? `${Math.round((summaryMetrics.totalCollected / summaryMetrics.totalRev) * 100)}% collection rate`
              : "0%"}
          </span>
        </div>

        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Customer Credit Receivables
          </span>
          <p className="text-lg sm:text-xl font-black text-foreground tabular-nums">
            {formatCurrency(summaryMetrics.totalOutstanding)}
          </p>
          <span className="text-[10px] text-muted-foreground font-semibold">
            Unpaid sales &amp; order balances
          </span>
        </div>

        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Blocks Dispatched / Sold by Type
          </span>
          {summaryMetrics.blocksByType.length > 1 ? (
            <div className="space-y-1 pt-0.5">
              {summaryMetrics.blocksByType.map((bt) => (
                <div key={bt.hcbTypeId} className="flex items-center justify-between text-xs">
                  <span className="font-bold text-foreground">{bt.code}</span>
                  <span className="font-black text-foreground tabular-nums">
                    {formatNumber(bt.quantity)} <span className="text-[10px] font-semibold text-muted-foreground">blks</span>
                  </span>
                </div>
              ))}
              <span className="text-[10px] text-muted-foreground font-semibold block pt-0.5 border-t border-border/50">
                All Types Total: {formatNumber(summaryMetrics.totalBlocksSold)} blocks
              </span>
            </div>
          ) : (
            <>
              <p className="text-lg sm:text-xl font-black text-foreground tabular-nums">
                {formatNumber(summaryMetrics.totalBlocksSold)}{" "}
                <span className="text-xs font-semibold text-muted-foreground">blocks</span>
              </p>
              <span className="text-[10px] text-muted-foreground font-semibold">
                {summaryMetrics.blocksByType[0]
                  ? `${summaryMetrics.blocksByType[0].code} · Direct sales & order shipments`
                  : "Direct sales & order shipments"}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Customer Account Collections Strip */}
      <div className="fiseha-card p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xs sm:text-sm font-black text-foreground">Customer Account Collections</h3>
          <p className="text-[11px] text-muted-foreground">
            Record payments against outstanding customer balances
          </p>
        </div>
        <Button
          onClick={handleOpenReceiveMoney}
          className="bg-slate-900 hover:bg-black text-white dark:bg-slate-100 dark:text-slate-900 font-bold shadow-xs shrink-0"
        >
          Receive Payment
        </Button>
      </div>

      {/* Search and Filters */}
      <div className="fiseha-card p-3.5 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Type Filter Tabs with Total Sum */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded w-full xl:w-fit">
            <button
              type="button"
              onClick={() => {
                setTypeFilter("all");
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded text-xs font-bold transition cursor-pointer ${
                typeFilter === "all"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              All ({filterTotals.all.count} · {formatCurrency(filterTotals.all.total)})
            </button>
            <button
              type="button"
              onClick={() => {
                setTypeFilter("direct");
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded text-xs font-bold transition cursor-pointer ${
                typeFilter === "direct"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Direct Sales ({filterTotals.direct.count} · {formatCurrency(filterTotals.direct.total)})
            </button>
            <button
              type="button"
              onClick={() => {
                setTypeFilter("order_dispatch");
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded text-xs font-bold transition cursor-pointer ${
                typeFilter === "order_dispatch"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Order Dispatches ({filterTotals.orderDispatch.count} · {formatCurrency(filterTotals.orderDispatch.total)})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">VAT:</span>
              <select
                value={vatFilter}
                onChange={(e) => {
                  setVatFilter(e.target.value as "all" | "with_vat" | "without_vat");
                  setCurrentPage(1);
                }}
                className="fiseha-input h-10 sm:h-9 text-sm sm:text-xs w-full sm:w-52"
              >
                <option value="all">
                  All VAT ({filterTotals.all.count} · {formatCurrency(filterTotals.all.total)})
                </option>
                <option value="with_vat">
                  Sold With VAT Included ({filterTotals.withVat.count} · {formatCurrency(filterTotals.withVat.total)})
                </option>
                <option value="without_vat">
                  Without VAT ({filterTotals.withoutVat.count} · {formatCurrency(filterTotals.withoutVat.total)})
                </option>
              </select>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Machine:</span>
              <select
                value={machineFilter}
                onChange={(e) => {
                  setMachineFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="fiseha-input h-10 sm:h-9 text-sm sm:text-xs w-full sm:w-44"
              >
                <option value="all">
                  All Machines ({filterTotals.all.count})
                </option>
                {machines.map((m) => {
                  const mStat = filterTotals.byMachine[m.id] || { count: 0, total: 0 };
                  return (
                    <option key={m.id} value={m.id}>
                      {m.code} - {m.name} ({mStat.count} · {formatCurrency(mStat.total)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Type:</span>
              <select
                value={hcbTypeFilter}
                onChange={(e) => {
                  setHcbTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="fiseha-input h-10 sm:h-9 text-sm sm:text-xs w-full sm:w-44"
              >
                <option value="all">
                  All HCB Types ({filterTotals.all.count})
                </option>
                {hcbTypes.map((t) => {
                  const tStat = filterTotals.byHcbType[t.id] || { count: 0, blocks: 0, total: 0 };
                  return (
                    <option key={t.id} value={t.id}>
                      {t.code} ({tStat.count} · {formatNumber(tStat.blocks)} blks)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Payment:</span>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="fiseha-input h-10 sm:h-9 text-sm sm:text-xs w-full sm:w-44"
              >
                <option value="all">
                  All Statuses ({filterTotals.all.count})
                </option>
                <option value="paid">
                  Paid ({filterTotals.paid.count} · {formatCurrency(filterTotals.paid.total)})
                </option>
                <option value="partial">
                  Partial ({filterTotals.partial.count} · {formatCurrency(filterTotals.partial.total)})
                </option>
                <option value="unpaid">
                  Unpaid ({filterTotals.unpaid.count} · {formatCurrency(filterTotals.unpaid.total)})
                </option>
                <option value="cash">
                  Cash ({filterTotals.cash.count} · {formatCurrency(filterTotals.cash.total)})
                </option>
                <option value="transfer">
                  Transfer ({filterTotals.transfer.count} · {formatCurrency(filterTotals.transfer.total)})
                </option>
              </select>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Date:</span>
              <select
                value={dateSortOrder}
                onChange={(e) => {
                  setDateSortOrder(e.target.value as DateSortOrder);
                  setCurrentPage(1);
                }}
                className="fiseha-input h-10 sm:h-9 text-sm sm:text-xs w-full sm:w-36"
              >
                <option value="desc">Newest First</option>
                <option value="asc">Oldest First</option>
              </select>
            </div>
          </div>
        </div>

        <div className="w-full">
          <input
            type="text"
            placeholder="Search invoice #, FS #, order #, customer name, date..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            className="fiseha-input h-9 text-xs"
          />
        </div>

        {/* Active Filter Total Sum Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-black text-foreground">
              {isFiltered ? `Active Filter Total (${filtered.length} records):` : `All Sales Total (${filtered.length} records):`}
            </span>
            <span className="text-muted-foreground">
              {summaryMetrics.blocksByType.length > 1 ? (
                <>
                  By Type:{" "}
                  <strong className="font-mono text-foreground">
                    {summaryMetrics.blocksByType
                      .map((bt) => `${bt.code}: ${formatNumber(bt.quantity)}`)
                      .join(" · ")}
                  </strong>
                </>
              ) : (
                <>
                  Qty: <strong className="font-mono text-foreground">{formatNumber(summaryMetrics.totalBlocksSold)} blks</strong>
                </>
              )}
            </span>
            <span className="text-muted-foreground">
              Total Sum: <strong className="font-mono text-foreground">{formatCurrency(summaryMetrics.totalRev)}</strong>
            </span>
            <span className="text-muted-foreground">
              Paid: <strong className="font-mono text-foreground">{formatCurrency(summaryMetrics.totalCollected)}</strong>
            </span>
            <span className="text-muted-foreground">
              Balance: <strong className="font-mono text-foreground">{formatCurrency(summaryMetrics.totalOutstanding)}</strong>
            </span>
            {summaryMetrics.withVatTotal > 0 && (
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                VAT Included Sum: <strong className="font-mono">{formatCurrency(summaryMetrics.withVatTotal)}</strong>
              </span>
            )}
            {summaryMetrics.whtTotal > 0 && (
              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                3% WHT Deducted: <strong className="font-mono">-{formatCurrency(summaryMetrics.whtTotal)}</strong>
              </span>
            )}
          </div>
          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter("all");
                setVatFilter("all");
                setMachineFilter("all");
                setHcbTypeFilter("all");
                setStatusFilter("all");
                setSearch("");
                setCurrentPage(1);
              }}
              className="px-2.5 py-1 rounded border border-border text-[11px] font-bold text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Bulk Selection Action Bar (Bulk Delete & VAT-only Bulk Tax Changer) */}
      {selectedSaleKeys.length > 0 && (
        <div className="fiseha-card p-3 border-slate-900 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2 py-0.5 rounded bg-white text-slate-950 font-black tabular-nums">
              {selectedDeleteTargets.length} selected
            </span>
            <span className="font-semibold">
              {vatFilter === "with_vat" && selectedTaxTargets.length > 0
                ? "Bulk delete selected invoices or attach Inc-VAT invoices to the Tax Ledger."
                : "Bulk delete selected sales invoices & restore stock."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedSaleKeys([])}
              className="px-2.5 py-1 rounded border border-white/30 text-xs font-bold text-white hover:bg-white/10 cursor-pointer"
            >
              Clear
            </button>
            {selectedDeleteTargets.length > 0 && (
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Bulk Delete Selected ({selectedDeleteTargets.length})
              </button>
            )}
            {vatFilter === "with_vat" && selectedTaxTargets.length > 0 && (
              <button
                type="button"
                onClick={() => openBulkConvertModal(selectedTaxTargets)}
                className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
              >
                Bulk Tax Changer ({selectedTaxTargets.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sales & Orders List */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No Sales or Orders Found"
          description="Create sales invoices or customer orders."
          action={
            <Button onClick={handleOpenAdd}>
              Create Sale
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="fiseha-card hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-slate-50/50 dark:bg-white/5 text-[11px] uppercase text-muted-foreground font-semibold">
                    <th className="px-2 py-2.5 text-center w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all sales on page"
                        checked={allPageSelected}
                        onChange={toggleSelectPageAll}
                        className="w-3.5 h-3.5 rounded accent-slate-900 cursor-pointer"
                      />
                    </th>
                    <th className="px-2 py-2.5 text-left">Invoice / Order #</th>
                    <th className="px-2 py-2.5 text-left">Date</th>
                    <th className="px-2 py-2.5 text-left">Customer</th>
                    <th className="px-2 py-2.5 text-left">Block Type</th>
                    <th className="px-2 py-2.5 text-right">Qty</th>
                    <th className="px-2 py-2.5 text-right">Unit Price</th>
                    <th className="px-2 py-2.5 text-right font-bold text-foreground">Total</th>
                    <th className="px-2 py-2.5 text-right text-foreground">Paid</th>
                    <th className="px-2 py-2.5 text-right text-foreground">Balance</th>
                    <th className="px-2 py-2.5 text-center">Status / Method</th>
                    <th className="px-2 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedItems.map((item, itemIdx) => {
                    const hcb = hcbTypes.find((t) => t.id === item.hcbTypeId);
                    const machine = item.machineId ? machines.find((m) => m.id === item.machineId) : null;
                    const week = getSundayToSaturdayWeek(item.date);
                    const prevWeek =
                      itemIdx > 0 ? getSundayToSaturdayWeek(paginatedItems[itemIdx - 1].date) : null;
                    const isNewWeek = itemIdx === 0 || prevWeek?.sundayISO !== week.sundayISO;
                    const weekStats = weeklyStatsMap.get(week.sundayISO);
                    const itemRows =
                      item.items && item.items.length > 0
                        ? item.items
                        : [
                            {
                              hcb_type_id: item.hcbTypeId,
                              quantity: item.quantity,
                              unit_price: item.unitPrice,
                            },
                          ];
                    const isMultiItem = itemRows.length > 1;
                    const rowSpanCount = itemRows.length;
                    const rowKey = `${item.sourceType}-${item.id}`;
                    const isRowHovered = hoveredSaleKey === rowKey;
                    const openDeliveryInvoice = () => {
                      const orderProgressByType = item.rawOrder
                        ? buildOrderProgressByType(
                            item.rawOrder,
                            hcbTypes,
                            itemRows.map((r) => r.hcb_type_id)
                          )
                        : undefined;
                      setActiveInvoice({
                        invoiceNo: item.referenceNo,
                        fsNo: item.fsNo,
                        orderNumber: item.orderNumber,
                        tripNumber: item.tripNumber,
                        date: item.date,
                        customerName: item.customerName,
                        customerPhone: item.customerPhone,
                        customerTin: item.customerTin,
                        deliveryLocation: item.deliveryLocation,
                        hcbTypeCode: hcb?.code,
                        hcbTypeName: hcb?.name,
                        hcbDescription: hcb?.description,
                        quantity: item.quantity,
                        unitPrice: item.unitPrice,
                        totalPrice: item.totalPrice,
                        grossTotal: item.grossTotal,
                        withVat: item.withVat,
                        withWht: item.withWht,
                        whtAmount: item.whtAmount,
                        items: itemRows.map((r) => {
                          const rHcb = hcbTypes.find((t) => t.id === r.hcb_type_id);
                          const rMach = machines.find((m) => m.id === (r.machine_id || item.machineId));
                          const q = Number(r.quantity) || 0;
                          const p = Number(r.unit_price) || 0;
                          return {
                            hcbTypeCode: rHcb?.code || "HCB",
                            hcbTypeName: rHcb?.name,
                            hcbDescription: rHcb?.description,
                            machineCode: rMach?.code || (r.machine_id || item.machineId)?.toUpperCase(),
                            quantity: q,
                            unitPrice: p,
                            totalPrice: q * p,
                          };
                        }),
                        remainingQty: item.remainingQty,
                        orderTotalQty: item.orderTotalQty,
                        orderProgressByType,
                        truckPlate: item.truckPlate,
                        driverName: item.driverName,
                        dispatcherName: item.dispatcherName,
                        notes: item.notes,
                      });
                    };

                    return (
                      <React.Fragment key={rowKey}>
                        {isNewWeek && (
                          <tr
                            className={`bg-slate-100 dark:bg-slate-800/80 ${
                              itemIdx > 0 ? "border-t-2 border-slate-900 dark:border-slate-300" : ""
                            }`}
                          >
                            <td colSpan={12} className="px-3 py-1.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                                  Week: {week.weekLabel}
                                </span>
                                {weekStats && (
                                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                                    {weekStats.count} {weekStats.count === 1 ? "sale" : "sales"} ·{" "}
                                    {formatNumber(weekStats.blocks)} blocks ·{" "}
                                    {formatCurrency(weekStats.total)}
                                    {weekStats.balance > 0 ? ` · Bal: ${formatCurrency(weekStats.balance)}` : ""}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                        {itemRows.map((rowItem, rowIdx) => {
                          const rHcb = hcbTypes.find((t) => t.id === rowItem.hcb_type_id);
                          const rowQty = Number(rowItem.quantity) || 0;
                          const rowPrice = Number(rowItem.unit_price) || 0;
                          const rowTotal = rowQty * rowPrice;
                          const isFirstSubRow = rowIdx === 0;
                          const subRowBorderClass =
                            isMultiItem && !isFirstSubRow ? "border-t border-dashed border-border/60" : "";

                          return (
                            <tr
                              key={`${rowKey}-item-${rowIdx}`}
                              onMouseEnter={() => setHoveredSaleKey(rowKey)}
                              onMouseLeave={() => setHoveredSaleKey(null)}
                              className={`transition ${
                                isRowHovered ? "bg-slate-100/70 dark:bg-slate-800/60" : ""
                              }`}
                            >
                              {isFirstSubRow && (() => {
                                const selectTarget = toSelectionTarget(item);
                                const isChecked = Boolean(selectTarget && selectedKeySet.has(selectTarget.key));
                                return (
                                <>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 text-center ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    {selectTarget && (
                                      <input
                                        type="checkbox"
                                        aria-label={`Select ${item.referenceNo}`}
                                        checked={isChecked}
                                        onChange={() => toggleSelectSaleKey(selectTarget.key)}
                                        className="w-3.5 h-3.5 rounded accent-slate-900 cursor-pointer"
                                      />
                                    )}
                                  </td>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 font-black text-slate-950 dark:text-slate-100 max-w-[140px] ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="text-xs sm:text-sm font-black font-mono tracking-tight">
                                        {item.referenceNo}
                                      </span>
                                      {item.sourceType === "order_dispatch" ? (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
                                          {item.orderNumber ? `Dispatch (${item.orderNumber})` : "Dispatch"}
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                          Direct
                                        </span>
                                      )}
                                    </div>
                                    {(item.withVat || (item.withWht && item.whtAmount > 0)) && (
                                      <div className="flex flex-wrap items-center gap-1 mt-1">
                                        {item.withVat && (
                                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                                            VAT Incl.
                                          </span>
                                        )}
                                        {item.withVat && !item.hasTaxAttachment && (
                                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                            No Attachment
                                          </span>
                                        )}
                                        {item.withWht && item.whtAmount > 0 && (
                                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                            -3% WHT
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {item.fsNo?.trim() && (
                                      <span className="block mt-1 text-[10px] font-mono font-bold text-slate-700 dark:text-slate-300">
                                        FS #: {item.fsNo.trim()}
                                      </span>
                                    )}
                                    {item.taxInvoiceDate && item.taxInvoiceDate !== item.date && (
                                      <span className="block mt-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                        Tax: {formatShortDateWithDay(item.taxInvoiceDate)}
                                      </span>
                                    )}
                                    {isMultiItem && (
                                      <span className="block mt-1 text-[10px] font-bold text-muted-foreground">
                                        {itemRows.length} Block Types
                                      </span>
                                    )}
                                  </td>
                                  <td
                                    rowSpan={rowSpanCount}
                                    title={formatDateWithDay(item.date)}
                                    className={`px-2 py-2.5 whitespace-nowrap text-xs text-muted-foreground ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    <div className="font-medium text-foreground">{formatShortDateWithDay(item.date)}</div>
                                    {formatTime(item.createdAt) && (
                                      <span className="block text-[10px] font-mono text-muted-foreground/80">
                                        {formatTime(item.createdAt)}
                                      </span>
                                    )}
                                  </td>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 font-semibold text-foreground max-w-[140px] whitespace-normal break-words leading-snug ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    <div>{item.customerName}</div>
                                    {item.customerPhone && (
                                      <span className="block text-[10px] font-normal text-muted-foreground whitespace-nowrap">{item.customerPhone}</span>
                                    )}
                                  </td>
                                </>
                                );
                              })()}

                              {/* Per-Type Block Type */}
                              <td className={`px-2 py-2.5 max-w-[135px] whitespace-normal leading-snug ${subRowBorderClass}`}>
                                {(() => {
                                  const rowMach =
                                    machines.find((m) => m.id === (rowItem.machine_id || item.machineId)) || machine;
                                  return (
                                    <>
                                      <span className="font-bold text-foreground">
                                        {rHcb?.code || "HCB"}
                                      </span>
                                      {rowMach && (
                                        <span className="block text-[10px] text-muted-foreground">
                                          Machine {rowMach.code}
                                        </span>
                                      )}
                                    </>
                                  );
                                })()}
                                {isFirstSubRow && (
                                  <>
                                    {item.loadingStatus && (
                                      <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                        {item.loadingStatus}
                                      </span>
                                    )}
                                    {(item.driverName || item.truckPlate) && (
                                      <span className="block text-[10px] text-muted-foreground mt-0.5 break-words">
                                        {[item.driverName, item.truckPlate].filter(Boolean).join(" · ")}
                                      </span>
                                    )}
                                  </>
                                )}
                              </td>

                              {/* Per-Type Qty */}
                              <td className={`px-2 py-2.5 text-right tabular-nums whitespace-nowrap ${subRowBorderClass}`}>
                                <div className="font-bold text-foreground">{formatNumber(rowQty)}</div>
                                {(() => {
                                  const orderItemForRow = item.rawOrder?.items?.find(
                                    (it) => it.hcb_type_id === rowItem.hcb_type_id
                                  );
                                  const rowRem = orderItemForRow
                                    ? Math.max(
                                        0,
                                        (Number(orderItemForRow.quantity) || 0) -
                                          (Number(orderItemForRow.dispatched_quantity) || 0)
                                      )
                                    : isFirstSubRow
                                    ? item.remainingQty
                                    : undefined;
                                  if (rowRem !== undefined && rowRem > 0) {
                                    return (
                                      <span className="block text-[10px] text-muted-foreground font-normal">
                                        {formatNumber(rowRem)} rem.
                                      </span>
                                    );
                                  }
                                  if (rowRem === 0) {
                                    return (
                                      <span className="block text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                                        0 rem. (done)
                                      </span>
                                    );
                                  }
                                  return null;
                                })()}
                              </td>

                              {/* Per-Type Unit Price */}
                              <td className={`px-2 py-2.5 text-right tabular-nums whitespace-nowrap text-muted-foreground ${subRowBorderClass}`}>
                                {formatCurrency(rowPrice)}
                              </td>

                              {/* Per-Type Line Total */}
                              <td className={`px-2 py-2.5 text-right tabular-nums whitespace-nowrap font-black text-foreground ${subRowBorderClass}`}>
                                {!isMultiItem ? (
                                  <>
                                    <div>{formatCurrency(item.totalPrice)}</div>
                                    {item.withWht && item.whtAmount > 0 && (
                                      <span className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                        Gross {formatCurrency(item.grossTotal)} − {formatCurrency(item.whtAmount)}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <div>{formatCurrency(rowTotal)}</div>
                                    {isFirstSubRow && item.withWht && item.whtAmount > 0 && (
                                      <span className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                        Net {formatCurrency(item.totalPrice)} (−{formatCurrency(item.whtAmount)})
                                      </span>
                                    )}
                                  </>
                                )}
                              </td>

                              {isFirstSubRow && (
                                <>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 text-right tabular-nums whitespace-nowrap font-bold text-foreground ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    {formatCurrency(item.paidAmount)}
                                  </td>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 text-right tabular-nums whitespace-nowrap font-bold text-foreground ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    {formatCurrency(item.balance)}
                                  </td>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 text-center ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    <div className="inline-flex flex-col items-center gap-1">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          item.paymentStatus === "paid"
                                            ? "bg-slate-100 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100"
                                            : item.paymentStatus === "partial"
                                            ? "bg-slate-200 text-slate-900 border-slate-400 dark:bg-slate-800 dark:text-slate-300"
                                            : "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                                        }`}
                                      >
                                        {item.paymentStatus === "paid"
                                          ? "Paid"
                                          : item.paymentStatus === "partial"
                                          ? "Partial"
                                          : "Unpaid"}
                                      </span>
                                      {item.paymentMethodLabel && (
                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold border border-slate-300 bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 max-w-[110px] whitespace-normal leading-tight text-center">
                                          {item.paymentMethodLabel}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td
                                    rowSpan={rowSpanCount}
                                    className={`px-2 py-2.5 text-right whitespace-nowrap ${
                                      isMultiItem ? "align-top" : ""
                                    }`}
                                  >
                                    <div className="flex items-center justify-end gap-1">
                                      {vatFilter === "with_vat" && item.withVat && toTaxConversionTarget(item) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const t = toTaxConversionTarget(item);
                                            if (t) openBulkConvertModal([t]);
                                          }}
                                          className="px-1.5 py-1 rounded border border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold transition cursor-pointer"
                                          title="Attach Official FS # & Post Inc-VAT Sale to Tax Ledger"
                                        >
                                          To Tax
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEdit(item)}
                                        className="px-1.5 py-1 rounded border border-border text-[11px] font-bold text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                        title="Edit Sale / Dispatch Record"
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={openDeliveryInvoice}
                                        className="px-1.5 py-1 rounded bg-slate-900 hover:bg-black text-white text-[11px] font-bold transition cursor-pointer"
                                        title="Print Goods Delivery Note"
                                      >
                                        GDN
                                      </button>
                                      {(item.rawSale || (item.rawOrder && item.rawDispatchId)) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteTarget({
                                              saleId: item.rawSale?.id,
                                              orderId: item.rawOrder?.id,
                                              dispatchId: item.rawDispatchId,
                                              referenceNo: item.referenceNo,
                                              isDispatch: item.sourceType === "order_dispatch",
                                            })
                                          }
                                          className="px-1.5 py-1 rounded border border-border text-[11px] font-bold text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                          title={
                                            item.sourceType === "order_dispatch"
                                              ? "Delete Dispatched Sale, Restore Stock & Update Order"
                                              : "Delete Invoice & Restore Stock"
                                          }
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-xs font-black text-foreground">
                    <td colSpan={5} className="px-2 py-2.5 uppercase tracking-wider">
                      <div>{isFiltered ? `Filtered Total (${filtered.length} records)` : `Total All Sales (${filtered.length} records)`}</div>
                      {summaryMetrics.blocksByType.length > 1 && (
                        <div className="text-[11px] font-bold normal-case tracking-normal text-muted-foreground mt-0.5">
                          {summaryMetrics.blocksByType
                            .map((bt) => `${bt.code}: ${formatNumber(bt.quantity)}`)
                            .join(" · ")}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatNumber(summaryMetrics.totalBlocksSold)}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground font-semibold">
                      —
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatCurrency(summaryMetrics.totalRev)}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatCurrency(summaryMetrics.totalCollected)}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">
                      {formatCurrency(summaryMetrics.totalOutstanding)}
                    </td>
                    <td colSpan={2} className="px-2 py-2.5 text-right text-[11px] font-semibold text-muted-foreground">
                      {summaryMetrics.withVatTotal > 0 ? `VAT Incl.: ${formatCurrency(summaryMetrics.withVatTotal)}` : ""}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Mobile & Tablet Card List */}
          <div className="space-y-3 lg:hidden">
            {paginatedItems.map((item, itemIdx) => {
              const hcb = hcbTypes.find((t) => t.id === item.hcbTypeId);
              const machine = item.machineId ? machines.find((m) => m.id === item.machineId) : null;
              const week = getSundayToSaturdayWeek(item.date);
              const prevWeek =
                itemIdx > 0 ? getSundayToSaturdayWeek(paginatedItems[itemIdx - 1].date) : null;
              const isNewWeek = itemIdx === 0 || prevWeek?.sundayISO !== week.sundayISO;
              const weekStats = weeklyStatsMap.get(week.sundayISO);
              const itemRows =
                item.items && item.items.length > 0
                  ? item.items
                  : [
                      {
                        hcb_type_id: item.hcbTypeId,
                        quantity: item.quantity,
                        unit_price: item.unitPrice,
                      },
                    ];
              const isMultiItem = itemRows.length > 1;
              return (
                <React.Fragment key={`mobile-${item.sourceType}-${item.id}`}>
                  {isNewWeek && (
                    <div
                      className={`px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 flex flex-wrap items-center justify-between gap-1.5 text-xs ${
                        itemIdx > 0 ? "mt-3 border-t-2 border-t-slate-900 dark:border-t-slate-300" : ""
                      }`}
                    >
                      <span className="font-black text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                        Week: {week.weekLabel}
                      </span>
                      {weekStats && (
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                          {formatNumber(weekStats.blocks)} blocks · {formatCurrency(weekStats.total)}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="fiseha-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {toSelectionTarget(item) && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.referenceNo}`}
                            checked={selectedKeySet.has(toSelectionTarget(item)!.key)}
                            onChange={() => toggleSelectSaleKey(toSelectionTarget(item)!.key)}
                            className="w-4 h-4 rounded accent-slate-900 cursor-pointer"
                          />
                        )}
                        <span className="font-mono font-black text-base text-slate-950 dark:text-slate-100">{item.referenceNo}</span>
                        {item.sourceType === "order_dispatch" ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-900 text-white">
                            {item.orderNumber ? `Dispatch (${item.orderNumber})` : "Dispatch"}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            Direct
                          </span>
                        )}
                        {item.withVat && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">
                            VAT Incl.
                          </span>
                        )}
                        {item.withVat && !item.hasTaxAttachment && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            No Attachment
                          </span>
                        )}
                        {item.withWht && item.whtAmount > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-700 border border-amber-500/30">
                            -3% WHT
                          </span>
                        )}
                        {item.fsNo?.trim() && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                            FS #{item.fsNo.trim()}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-foreground mt-1">{item.customerName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDateWithDay(item.date)}
                        {formatTime(item.createdAt) ? ` · ${formatTime(item.createdAt)}` : ""}
                        {item.customerPhone ? ` · ${item.customerPhone}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          item.paymentStatus === "paid"
                            ? "bg-slate-100 text-slate-900 border-slate-300"
                            : item.paymentStatus === "partial"
                            ? "bg-slate-200 text-slate-900 border-slate-400"
                            : "bg-slate-900 text-white border-slate-900"
                        }`}
                      >
                        {item.paymentStatus === "paid" ? "Paid" : item.paymentStatus === "partial" ? "Partial" : "Unpaid"}
                      </span>
                      {item.paymentMethodLabel && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold border border-slate-300 bg-slate-50 text-slate-700">
                          {item.paymentMethodLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    {!isMultiItem && (
                      <span className="font-bold text-foreground">{hcb?.code || "HCB"}</span>
                    )}
                    {machine && <span>{isMultiItem ? "" : "· "}Machine {machine.code}</span>}
                    {item.loadingStatus && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700">
                        {item.loadingStatus}
                      </span>
                    )}
                    {(item.driverName || item.truckPlate) && (
                      <span>· {[item.driverName, item.truckPlate].filter(Boolean).join(" / ")}</span>
                    )}
                  </div>

                  {isMultiItem ? (
                    <div className="space-y-2 pt-2 border-t border-border/60">
                      <div className="rounded-lg border border-border/70 overflow-hidden text-xs">
                        <table className="w-full">
                          <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-muted-foreground font-bold">
                            <tr>
                              <th className="px-2.5 py-1.5 text-left">Type</th>
                              <th className="px-2.5 py-1.5 text-right">Qty</th>
                              <th className="px-2.5 py-1.5 text-right">Price</th>
                              <th className="px-2.5 py-1.5 text-right">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {itemRows.map((rowItem, idx) => {
                              const rHcb = hcbTypes.find((t) => t.id === rowItem.hcb_type_id);
                              const rMach = machines.find((m) => m.id === (rowItem.machine_id || item.machineId));
                              const rowQty = Number(rowItem.quantity) || 0;
                              const rowPrice = Number(rowItem.unit_price) || 0;
                              return (
                                <tr key={idx}>
                                  <td className="px-2.5 py-1.5 font-bold text-foreground">
                                    <span>{rHcb?.code || "HCB"}</span>
                                    {rMach && (
                                      <span className="block text-[10px] font-normal text-muted-foreground">
                                        Machine {rMach.code}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-bold tabular-nums">
                                    {formatNumber(rowQty)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right text-muted-foreground tabular-nums">
                                    {formatCurrency(rowPrice)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-black tabular-nums text-foreground">
                                    {formatCurrency(rowQty * rowPrice)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-center pt-1">
                        <div>
                          <p className="text-[10px] uppercase font-bold text-muted-foreground">Paid</p>
                          <p className="text-xs font-bold text-emerald-700 tabular-nums">
                            {formatCurrency(item.paidAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase font-bold text-muted-foreground">Balance</p>
                          <p className="text-xs font-bold text-rose-700 tabular-nums">
                            {formatCurrency(item.balance)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2 text-center pt-2 border-t border-border/60">
                      <div>
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Qty</p>
                        <p className="text-xs font-black text-foreground tabular-nums">{formatNumber(item.quantity)}</p>
                        {item.remainingQty !== undefined && item.remainingQty > 0 ? (
                          <span className="block text-[9px] text-muted-foreground">
                            {formatNumber(item.remainingQty)} rem.
                          </span>
                        ) : item.remainingQty === 0 ? (
                          <span className="block text-[9px] text-emerald-700 font-semibold">0 rem.</span>
                        ) : null}
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Total</p>
                        <p className="text-xs font-black text-foreground tabular-nums">{formatCurrency(item.totalPrice)}</p>
                        {item.withWht && item.whtAmount > 0 && (
                          <span className="block text-[9px] font-semibold text-amber-700">
                            −{formatCurrency(item.whtAmount)} WHT
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Paid</p>
                        <p className="text-xs font-bold text-emerald-700 tabular-nums">{formatCurrency(item.paidAmount)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Balance</p>
                        <p className="text-xs font-bold text-rose-700 tabular-nums">{formatCurrency(item.balance)}</p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/60">
                    {vatFilter === "with_vat" && item.withVat && toTaxConversionTarget(item) && (
                      <button
                        type="button"
                        onClick={() => {
                          const t = toTaxConversionTarget(item);
                          if (t) openBulkConvertModal([t]);
                        }}
                        className="px-2.5 py-1 rounded border border-emerald-600/40 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition cursor-pointer"
                      >
                        To Tax
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(item)}
                      className="px-2.5 py-1 rounded border border-border text-xs font-bold text-foreground hover:bg-slate-100 transition cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const orderProgressByType = item.rawOrder
                          ? buildOrderProgressByType(
                              item.rawOrder,
                              hcbTypes,
                              itemRows.map((r) => r.hcb_type_id)
                            )
                          : undefined;
                        setActiveInvoice({
                          invoiceNo: item.referenceNo,
                          fsNo: item.fsNo,
                          orderNumber: item.orderNumber,
                          tripNumber: item.tripNumber,
                          date: item.date,
                          customerName: item.customerName,
                          customerPhone: item.customerPhone,
                          customerTin: item.customerTin,
                          deliveryLocation: item.deliveryLocation,
                          hcbTypeCode: hcb?.code,
                          hcbTypeName: hcb?.name,
                          hcbDescription: hcb?.description,
                          quantity: item.quantity,
                          unitPrice: item.unitPrice,
                          totalPrice: item.totalPrice,
                          grossTotal: item.grossTotal,
                          withVat: item.withVat,
                          withWht: item.withWht,
                          whtAmount: item.whtAmount,
                          items: itemRows.map((r) => {
                            const rHcb = hcbTypes.find((t) => t.id === r.hcb_type_id);
                            const rMach = machines.find((m) => m.id === (r.machine_id || item.machineId));
                            const q = Number(r.quantity) || 0;
                            const p = Number(r.unit_price) || 0;
                            return {
                              hcbTypeCode: rHcb?.code || "HCB",
                              hcbTypeName: rHcb?.name,
                              hcbDescription: rHcb?.description,
                              machineCode: rMach?.code || (r.machine_id || item.machineId)?.toUpperCase(),
                              quantity: q,
                              unitPrice: p,
                              totalPrice: q * p,
                            };
                          }),
                          remainingQty: item.remainingQty,
                          orderTotalQty: item.orderTotalQty,
                          orderProgressByType,
                          truckPlate: item.truckPlate,
                          driverName: item.driverName,
                          dispatcherName: item.dispatcherName,
                          notes: item.notes,
                        });
                      }}
                      className="px-2.5 py-1 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold transition cursor-pointer"
                    >
                      Goods Delivery Note
                    </button>
                    {(item.rawSale || (item.rawOrder && item.rawDispatchId)) && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            saleId: item.rawSale?.id,
                            orderId: item.rawOrder?.id,
                            dispatchId: item.rawDispatchId,
                            referenceNo: item.referenceNo,
                            isDispatch: item.sourceType === "order_dispatch",
                          })
                        }
                        className="px-2.5 py-1 rounded border border-border text-xs font-bold text-foreground hover:bg-slate-100 transition cursor-pointer"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
                </React.Fragment>
              );
            })}

            {/* Mobile Filtered Total Card */}
            <div className="fiseha-card p-3.5 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-foreground">
                <span>{isFiltered ? `Filtered Total (${filtered.length} records)` : `Total (${filtered.length} records)`}</span>
                {summaryMetrics.withVatTotal > 0 && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    VAT Incl.: {formatCurrency(summaryMetrics.withVatTotal)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2 text-center pt-1.5 border-t border-border/60">
                <div>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Qty</p>
                  <p className="text-xs font-black text-foreground tabular-nums">{formatNumber(summaryMetrics.totalBlocksSold)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Total</p>
                  <p className="text-xs font-black text-foreground tabular-nums">{formatCurrency(summaryMetrics.totalRev)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Paid</p>
                  <p className="text-xs font-black text-foreground tabular-nums">{formatCurrency(summaryMetrics.totalCollected)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Balance</p>
                  <p className="text-xs font-black text-foreground tabular-nums">{formatCurrency(summaryMetrics.totalOutstanding)}</p>
                </div>
              </div>
            </div>
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            totalItems={filtered.length}
            pageSize={pageSize}
          />
        </>
      )}

      {/* New Direct Sale Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-4 bg-black/60">
          <div className="glass-popup w-full max-w-xl my-auto max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded border border-slate-400 text-foreground overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border bg-slate-50 dark:bg-slate-800/50">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black">
                    {editingDispatchTarget
                      ? `Edit Dispatch Sale (${editingDispatchTarget.orderNumber} Trip #${editingDispatchTarget.tripNumber})`
                      : editingSaleId
                      ? "Edit Sale Invoice"
                      : "Record Direct Counter Sale"}
                  </h3>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-bold">
                    {draftRecovered ? "Draft Restored" : "Auto-Saved"}
                  </span>
                </div>
                {editingDispatchTarget && (
                  <p className="text-[11px] text-muted-foreground">
                    Changes sync automatically with Order {editingDispatchTarget.orderNumber}, yard stock, and customer payments.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closeSaleModal}
                className="px-2.5 py-1 rounded border border-border text-xs font-bold text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleCreateSaleSubmit} className="p-4 overflow-y-auto space-y-3.5 text-xs">
              {formError && (
                <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-900 font-bold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fiseha-label">Invoice Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="Auto (GDN-001, or exception e.g. SAN-001)"
                    value={formData.invoice_no}
                    onChange={(e) => {
                      setInvoiceManuallyEdited(Boolean(e.target.value.trim()));
                      setFormData({ ...formData, invoice_no: e.target.value });
                    }}
                    className="fiseha-input font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="fiseha-label">FS No # (Commercial Inv)</label>
                  <input
                    type="text"
                    placeholder="Optional e.g. FS-000001"
                    value={formData.fs_no}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({
                        ...formData,
                        fs_no: val,
                        has_tax_attachment: formData.with_vat ? Boolean(val.trim()) : formData.has_tax_attachment,
                      });
                    }}
                    className="fiseha-input font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="fiseha-label">Sale Date *</label>
                <EthiopianDateInput
                  value={formData.date}
                  onChange={(d) => setFormData({ ...formData, date: d })}
                />
              </div>

              {editingDispatchTarget ? (
                <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-border flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Order Customer</span>
                    <span className="font-bold text-foreground">{formData.customer_name}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold font-mono">
                    {editingDispatchTarget.orderNumber}
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="fiseha-label">Customer Profile (Quick Select)</label>
                    <select
                      value={formData.customer_id}
                      onChange={(e) => handleCustomerChange(e.target.value)}
                      className="fiseha-input font-bold"
                    >
                      <option value="">-- Select Customer Profile --</option>
                      <option value="new">+ Walk-in / Type Customer Name Below</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-1">
                      <label className="fiseha-label">Customer / Company Name *</label>
                      <AutocompleteInput<SavedCustomerSuggestion>
                        required
                        placeholder="Type 1-2 letters..."
                        value={formData.customer_name}
                        items={savedCustomerSuggestions}
                        getPrimaryLabel={(s) => s.name}
                        getSearchText={(s) =>
                          `${s.name} ${s.phone} ${s.tin} ${s.truck_plate} ${s.address} ${s.driver_name}`
                        }
                        getMetaChips={(s) => [
                          { label: "Tel", value: s.phone },
                          { label: "TIN", value: s.tin },
                          { label: "Plate", value: s.truck_plate },
                          { label: "Site", value: s.address },
                        ]}
                        onChange={(val) =>
                          setFormData((prev) => ({
                            ...prev,
                            invoice_no:
                              !editingSaleId && !editingDispatchTarget && !invoiceManuallyEdited
                                ? val.trim()
                                  ? getNextCustomerInvoiceNumber(allKnownSaleCodes, val, 3, customers)
                                  : ""
                                : prev.invoice_no,
                            customer_id: "new",
                            customer_name: val,
                          }))
                        }
                        onSelect={applyCustomerSuggestion}
                        className="fiseha-input font-semibold"
                      />
                    </div>
                    <div>
                      <label className="fiseha-label">Phone Number</label>
                      <input
                        type="text"
                        placeholder="0911..."
                        value={formData.customer_phone}
                        onChange={(e) => setFormData({ ...formData, customer_phone: e.target.value })}
                        className="fiseha-input font-mono"
                      />
                    </div>
                    <div>
                      <label className="fiseha-label">Customer TIN</label>
                      <input
                        type="text"
                        placeholder="TIN No. (Optional)"
                        value={formData.customer_tin}
                        onChange={(e) => setFormData({ ...formData, customer_tin: e.target.value })}
                        className="fiseha-input font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Multi-Item HCB Block Rows (1 to 4 types per invoice, each with Source Machine Line) */}
              <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-border/60">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="fiseha-label mb-0">Block Types Sold (1–4 Items) *</label>
                    <span className="text-[10px] text-muted-foreground">
                      {formData.items.length} of 4 items added
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSaleItem}
                    disabled={formData.items.length >= 4}
                    title={
                      formData.items.length >= 4
                        ? "Maximum 4 items allowed per sales invoice"
                        : "Add another HCB block item"
                    }
                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-black disabled:opacity-40 disabled:cursor-not-allowed text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    {formData.items.length >= 4 ? "Max 4 Items" : "+ Add Type"}
                  </button>
                </div>

                <div className="space-y-2">
                  {(() => {
                    const fallbackMach = formData.machine_id || "";
                    const requestedByKey = new Map<string, number>();
                    formData.items.forEach((it) => {
                      const mId = it.machine_id || fallbackMach;
                      const key = `${mId}|${it.hcb_type_id}`;
                      requestedByKey.set(key, (requestedByKey.get(key) || 0) + (Number(it.quantity) || 0));
                    });

                    return formData.items.map((item, idx) => {
                      const itemMachineId = item.machine_id || fallbackMach;
                      const itemMachineObj = machines.find((m) => m.id === itemMachineId);
                      const avail = itemMachineId ? getAvailableStockForType(itemMachineId, item.hcb_type_id) : 0;
                      const qtyNum = Number(item.quantity) || 0;
                      const totalForKey = requestedByKey.get(`${itemMachineId}|${item.hcb_type_id}`) || 0;
                      const priceNum = Number(item.unit_price) || 0;
                      const lineTotal = qtyNum * priceNum;
                      const exceedsStock = Boolean(item.hcb_type_id && itemMachineId) && totalForKey > avail;

                      return (
                        <div
                          key={idx}
                          className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-border space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase text-muted-foreground">
                              Item #{idx + 1}
                            </span>
                            {formData.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSaleItem(idx)}
                                title="Remove block item"
                                className="px-2 py-0.5 rounded border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 text-[10px] font-bold cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-4">
                              <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-0.5">
                                #{idx + 1} HCB Type *
                              </label>
                              <select
                                required
                                value={item.hcb_type_id}
                                onChange={(e) => handleUpdateSaleItem(idx, { hcb_type_id: e.target.value })}
                                className="fiseha-input font-bold"
                              >
                                <option value="">-- Select HCB Type --</option>
                                {hcbTypes.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.code} ({t.name})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-3">
                              <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-0.5">
                                Source Machine Line *
                              </label>
                              <select
                                required
                                value={itemMachineId}
                                onChange={(e) => handleUpdateSaleItem(idx, { machine_id: e.target.value })}
                                className="fiseha-input font-bold"
                              >
                                <option value="">-- Select Machine --</option>
                                {machines.map((m) => {
                                  const mAvail = getAvailableStockForType(m.id, item.hcb_type_id);
                                  return (
                                    <option key={m.id} value={m.id}>
                                      {item.hcb_type_id
                                        ? `${m.code} (${mAvail.toLocaleString()})`
                                        : m.code}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-0.5">
                                Qty Sold *
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="1"
                                required
                                placeholder="e.g. 500"
                                value={item.quantity}
                                onChange={(e) =>
                                  handleUpdateSaleItem(idx, {
                                    quantity: e.target.value === "" ? "" : Number(e.target.value),
                                  })
                                }
                                className="fiseha-input font-mono font-bold"
                              />
                            </div>

                            <div className="sm:col-span-3">
                              <label className="text-[10px] font-bold uppercase text-muted-foreground block mb-0.5">
                                Unit Price *
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                required
                                value={item.unit_price}
                                onChange={(e) =>
                                  handleUpdateSaleItem(idx, {
                                    unit_price: e.target.value === "" ? "" : Number(e.target.value),
                                  })
                                }
                                className="fiseha-input font-mono font-bold"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] pt-1 border-t border-border/50">
                            <span
                              className={`font-semibold ${
                                exceedsStock
                                  ? "text-red-600 dark:text-red-400 font-bold"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {item.hcb_type_id ? (
                                <>
                                  Yard Stock ({itemMachineObj?.code || itemMachineId}):{" "}
                                  <strong className="font-mono">{avail.toLocaleString()}</strong> available
                                  {exceedsStock ? " (Insufficient!)" : ""}
                                </>
                              ) : (
                                "Select an HCB type to check yard stock"
                              )}
                            </span>
                            <span className="text-muted-foreground font-mono">
                              Line Subtotal:{" "}
                              <strong className="text-foreground">{formatCurrency(lineTotal)}</strong>
                            </span>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Includes VAT, Tax Attachment & Optional 3% WHT Deduction */}
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-800/40 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formData.with_vat}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      const autoFs = checked ? (formData.fs_no.trim() || suggestedFsNo) : formData.fs_no;
                      setFormData({
                        ...formData,
                        with_vat: checked,
                        fs_no: autoFs,
                        has_tax_attachment: checked ? Boolean(autoFs.trim()) : false,
                        with_wht: checked ? formData.with_wht : false,
                      });
                    }}
                    className="h-4 w-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                  />
                  <span className="font-bold text-foreground">Includes VAT (15%)</span>
                  <span className="text-[11px] text-muted-foreground ml-auto">
                    Sale price includes 15% VAT
                  </span>
                </label>

                {formData.with_vat && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="fiseha-label mb-0">FS No (Tax Ledger Attachment)</label>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            fs_no: suggestedFsNo,
                            has_tax_attachment: true,
                          })
                        }
                        className="text-[10px] font-bold text-slate-700 underline hover:text-slate-950 cursor-pointer"
                      >
                        Use Next ({suggestedFsNo})
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. FS-000001"
                      value={formData.fs_no}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData({
                          ...formData,
                          fs_no: val,
                          has_tax_attachment: Boolean(val.trim()),
                        });
                      }}
                      className="fiseha-input font-mono font-bold"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {formData.fs_no.trim() ? `Posts to Tax Ledger with FS No ${formData.fs_no.trim()}` : "Leave empty for sales register only (no tax ledger post)"}
                    </p>
                  </div>
                )}

                {formData.with_vat && (() => {
                  const isWhtEligible = isBeforeVatWhtEligible(liveGrossTotal, formData.with_vat);
                  return (
                    <label
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border select-none ${
                        isWhtEligible
                          ? "border-amber-500/30 bg-amber-500/5 dark:bg-amber-950/20 cursor-pointer"
                          : "border-border bg-slate-100/70 dark:bg-slate-800/30 opacity-75 cursor-not-allowed"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!isWhtEligible}
                        checked={isWhtEligible && formData.with_wht}
                        onChange={(e) => setFormData({ ...formData, with_wht: e.target.checked })}
                        className="h-4 w-4 rounded border-border text-primary focus:ring-primary cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span className="font-bold text-foreground">Deduct 3% WHT (Before VAT ≥ Br 20,000)</span>
                      <span className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-400 ml-auto">
                        {!isWhtEligible
                          ? `Requires Before VAT ≥ ${formatCurrency(WHT_BEFORE_VAT_THRESHOLD)}`
                          : liveGrossTotal > 0
                          ? `-${formatCurrency(calculateSaleTaxBreakdown(liveGrossTotal, true, true).whtAmount)}`
                          : "3% of (Total ÷ 1.15)"}
                      </span>
                    </label>
                  );
                })()}
              </div>

              <div className="p-3 rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-bold flex items-center justify-between">
                <div>
                  <span>
                    {formData.with_vat && formData.with_wht && liveTaxBreakdown.whtAmount > 0
                      ? "Net Payable Total:"
                      : "Total Invoice Value:"}
                  </span>
                  <span className="block text-[10px] font-normal opacity-85 mt-0.5">
                    {formData.items.length} type{formData.items.length > 1 ? "s" : ""} · {formatNumber(liveTotalQty)} blocks
                    {formData.with_vat && liveGrossTotal > 0
                      ? ` · Before VAT: ${formatCurrency(liveTaxBreakdown.beforeVat)} · VAT: ${formatCurrency(liveTaxBreakdown.vatAmount)}`
                      : ""}
                    {formData.with_vat && formData.with_wht && liveTaxBreakdown.whtAmount > 0
                      ? ` · Gross: ${formatCurrency(liveTaxBreakdown.grossTotal)} − 3% WHT: ${formatCurrency(liveTaxBreakdown.whtAmount)}`
                      : ""}
                  </span>
                </div>
                <span className="text-base font-mono font-black">{formatCurrency(liveTotalPrice)}</span>
              </div>

              <div>
                <label className="fiseha-label">Payment Terms *</label>
                <select
                  required
                  value={formData.payment_status}
                  onChange={(e) => setFormData({ ...formData, payment_status: e.target.value as any })}
                  className="fiseha-input font-bold"
                >
                  <option value="">-- Select Payment Terms --</option>
                  <option value="full">Paid in Full</option>
                  <option value="partial">Partial Payment</option>
                  <option value="unpaid">Unpaid / On Credit Account</option>
                </select>
              </div>

              {formData.payment_status === "partial" && (
                <div>
                  <label className="fiseha-label">Amount Paid Today (ETB) *</label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    max={liveTotalPrice}
                    required
                    value={formData.paid_amount}
                    onChange={(e) => setFormData({ ...formData, paid_amount: e.target.value as any })}
                    className="fiseha-input font-mono font-bold"
                  />
                </div>
              )}

              {formData.payment_status !== "unpaid" && (
                <div>
                  <label className="fiseha-label">Payment Method *</label>
                  <PaymentMethodSelect
                    required
                    value={formData.payment_method}
                    onChange={(method) => setFormData({ ...formData, payment_method: method })}
                    className="fiseha-input font-bold"
                  />
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    id="loaded_by_labour_checkbox"
                    checked={formData.loading_status === "Loaded by Labour"}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        loading_status: e.target.checked ? "Loaded by Labour" : "Not Loaded by Labour",
                      })
                    }
                    className="h-4 w-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                  />
                  <label htmlFor="loaded_by_labour_checkbox" className="text-xs font-bold text-foreground cursor-pointer">
                    Loaded by Labour
                  </label>
                </div>

                {/* Dispatcher, Delivery Site, Loader, Driver, and Truck Plate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="fiseha-label">Dispatcher Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Rozi"
                      value={formData.dispatcher_name}
                      onChange={(e) => setFormData({ ...formData, dispatcher_name: e.target.value })}
                      className="fiseha-input"
                    />
                  </div>
                  <div>
                    <label className="fiseha-label">Delivery Site (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. Bole Site or Factory Gate"
                      value={formData.delivery_location}
                      onChange={(e) => setFormData({ ...formData, delivery_location: e.target.value })}
                      className="fiseha-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div>
                    <LoadedByField
                      label="Loaded By (Optional)"
                      placeholder="e.g. Abebe Crew"
                      value={formData.loaded_by}
                      onChange={(val) => setFormData({ ...formData, loaded_by: val })}
                      disabled={formData.loading_status !== "Loaded by Labour"}
                      inputClassName="fiseha-input disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="fiseha-label">Driver Name (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. Tadesse M."
                      value={formData.driver_name}
                      onChange={(e) => setFormData({ ...formData, driver_name: e.target.value })}
                      className="fiseha-input"
                    />
                  </div>
                  <div>
                    <label className="fiseha-label">Truck Plate (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. 3-AA-84920"
                      value={formData.truck_plate}
                      onChange={(e) => setFormData({ ...formData, truck_plate: e.target.value })}
                      className="fiseha-input font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-end gap-2 border-t border-border">
                <Button
                  variant="outline"
                  type="button"
                  onClick={closeSaleModal}
                >
                  Cancel
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => handleCreateSaleSubmit(undefined, false)}
                >
                  Save Only
                </Button>
                <Button type="submit" className="bg-slate-900 text-white font-bold">
                  Save &amp; Print
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receive Money Modal */}
      {receiveMoneyOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-4 bg-black/60">
          <div className="glass-popup w-full max-w-md my-auto max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded border border-slate-400 text-foreground overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border bg-slate-50 dark:bg-slate-800/50">
              <h3 className="text-base font-black">Receive Customer Payment</h3>
              <button
                type="button"
                onClick={() => setReceiveMoneyOpen(false)}
                className="px-2.5 py-1 rounded border border-border text-xs font-bold text-foreground hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveReceiveMoney} className="p-4 space-y-3.5 text-xs">
              {payError && (
                <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-900 font-bold">
                  {payError}
                </div>
              )}

              <div>
                <label className="fiseha-label">Customer Account *</label>
                <select
                  required
                  value={receiveCustId}
                  onChange={(e) => setReceiveCustId(e.target.value)}
                  className="fiseha-input font-bold"
                >
                  <option value="">-- Select Customer --</option>
                  {customersWithStats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {selectedReceiveCustomer && (
                <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl border border-border flex items-center justify-between">
                  <span className="font-bold text-muted-foreground">Current Account Outstanding:</span>
                  <span className="font-mono font-black text-foreground">
                    {formatCurrency(selectedReceiveCustomer.stats.balance)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fiseha-label">REC # (Receipt No.) *</label>
                  <input
                    type="text"
                    required
                    placeholder="REC-001"
                    value={receiveRecNo}
                    onChange={(e) => setReceiveRecNo(e.target.value)}
                    className="fiseha-input font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Payment Amount (ETB) *</label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    placeholder="e.g. 5000"
                    value={receiveAmount}
                    onChange={(e) => setReceiveAmount(e.target.value as any)}
                    className="fiseha-input font-mono font-bold text-base"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fiseha-label">Payment Method *</label>
                  <PaymentMethodSelect
                    required
                    value={receiveMethod}
                    onChange={(method) => setReceiveMethod(method)}
                    className="fiseha-input font-bold"
                  />
                </div>

                <div>
                  <label className="fiseha-label">Payment Date *</label>
                  <EthiopianDateInput value={receiveDate} onChange={setReceiveDate} />
                </div>
              </div>

              <div>
                <label className="fiseha-label">Payment Note / Bank Ref</label>
                <input
                  type="text"
                  placeholder="e.g. CBE Transfer Ref #928371"
                  value={receiveNote}
                  onChange={(e) => setReceiveNote(e.target.value)}
                  className="fiseha-input"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-border">
                <Button variant="outline" type="button" onClick={() => setReceiveMoneyOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-slate-900 text-white font-bold">
                  Confirm Payment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={deleteTarget?.isDispatch ? "Delete Dispatched Sale?" : "Delete Sales Invoice?"}
        description={
          deleteTarget?.isDispatch
            ? `Deleting dispatched invoice ${deleteTarget.referenceNo} will restore the blocks back to your yard stock, remove its payment receipts, and return the quantity to the parent order's remaining balance.`
            : "Deleting this invoice will restore the sold blocks back to your yard stock and remove all associated payment receipts."
        }
        confirmLabel="Delete & Restore Stock"
        onConfirm={() => {
          if (deleteTarget) {
            if (deleteTarget.saleId) {
              deleteSale(deleteTarget.saleId);
            } else if (deleteTarget.orderId && deleteTarget.dispatchId) {
              deleteOrderDispatch(deleteTarget.orderId, deleteTarget.dispatchId);
            }
            setDeleteTarget(null);
          }
        }}
      />

      {/* Bulk Delete Confirmation Dialog */}
      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${selectedDeleteTargets.length} Selected Sales?`}
        description={`Deleting ${selectedDeleteTargets.length} selected sales/dispatch invoices will restore their blocks back to yard stock, remove their payment receipts, and update any parent customer orders. This action cannot be undone.`}
        confirmLabel={`Delete ${selectedDeleteTargets.length} Invoices`}
        onConfirm={() => {
          if (selectedDeleteTargets.length > 0) {
            const ok = deleteSalesBulk(selectedDeleteTargets);
            if (ok) {
              setSelectedSaleKeys([]);
              setBulkDeleteOpen(false);
            }
          }
        }}
      />

      {/* Printable Delivery Invoice Modal */}
      {activeInvoice && (
        <DeliveryInvoiceModal
          data={activeInvoice}
          onClose={() => setActiveInvoice(null)}
        />
      )}

      {/* Bulk / Single Delivery-to-Tax-Sale Conversion Modal */}
      <ConvertToTaxSaleModal
        open={convertModalOpen}
        onClose={() => setConvertModalOpen(false)}
        initialTargets={convertTargets}
        onSuccess={() => setSelectedSaleKeys([])}
      />
    </div>
  );
}
