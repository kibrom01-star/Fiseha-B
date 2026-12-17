import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useData } from "../../context/DataContext";
import {
  formatCurrency,
  formatDateWithDay,
  formatNumber,
  formatTime,
  getNextCustomerInvoiceNumber,
  getNextFsNumber,
  getSaleNetRevenue,
  getSundayToSaturdayWeek,
  inRange,
  isoDate,
  todayISO,
} from "../../lib/format";
import { notifySuccess, notifyError } from "../../lib/notify";
import { EthiopianDateInput } from "../common/EthiopianDateInput";
import { ETHIOPIAN_MONTHS, formatEthiopianDate, toEthiopianDate } from "../../lib/ethiopianCalendar";
import { getEthiopianTaxPeriodRange } from "../../lib/taxLedger";
import { DeliveryInvoiceModal, type DeliveryInvoiceData } from "../operations/DeliveryInvoiceModal";
import { buildOrderProgressByType, projectOrderAfterDispatch } from "../../lib/invoiceProgress";
import { LoadedByField } from "../common/LoadedByField";
import { getLastLoadedBy } from "../../lib/loadedByHistory";
import { getNextTripNumber } from "../../lib/tripOrder";
import { compareByDate } from "../../lib/dateSort";
import { isBankPaymentMethod, isCashPaymentMethod } from "../../lib/bankAccounts";

export function Dashboard() {
  const navigate = useNavigate();
  const {
    company,
    sales,
    customers = [],
    expenseToday,
    outstandingTotal,
    goodBlocksToday,
    cementStockBags,
    cementStatus,
    sevenDayTrend,
    hcbTypes,
    machines,
    getHcbStock,
    hcbStockMatrix,
    productions,
    expenses,
    payments,
    orders,
    manualVatSales = [],
    dispatchOrderLoad,
    labourPayments = [],
    materialPurchases = [],
  } = useData();

  const suggestedFsNo = useMemo(
    () => getNextFsNumber(sales, orders, manualVatSales),
    [sales, orders, manualVatSales]
  );

  // Current formatted date (Ethiopian Calendar main system)
  const currentDateDisplay = useMemo(() => {
    const now = new Date();
    const weekday = now.toLocaleDateString("en-US", { weekday: "long" });
    return `${weekday}, ${formatEthiopianDate(now, "en")}`;
  }, []);

  // 1. MONTH'S REVENUE (Aligned to Ethiopian Calendar Month)
  const { monthRevenue, ecMonthLabel, prevEcMonthLabel, revenueChange } = useMemo(() => {
    const ecNow = toEthiopianDate(new Date());
    const currRange = getEthiopianTaxPeriodRange(ecNow.year, ecNow.month);
    const currMonthName = ETHIOPIAN_MONTHS[ecNow.month - 1]?.nameEn || `Month ${ecNow.month}`;

    const prevEcYear = ecNow.month === 1 ? ecNow.year - 1 : ecNow.year;
    const prevEcMonth = ecNow.month === 1 ? 12 : ecNow.month - 1;
    const prevRange = getEthiopianTaxPeriodRange(prevEcYear, prevEcMonth);
    const prevMonthName = ETHIOPIAN_MONTHS[prevEcMonth - 1]?.nameEn || `Month ${prevEcMonth}`;

    const mSales = sales.filter((s) => s.date && inRange(s.date.split("T")[0], currRange.startISO, currRange.endISO));
    const total = mSales.reduce((sum, s) => sum + getSaleNetRevenue(s), 0);

    const prevSales = sales.filter((s) => s.date && inRange(s.date.split("T")[0], prevRange.startISO, prevRange.endISO));
    const prevTotal = prevSales.reduce((sum, s) => sum + getSaleNetRevenue(s), 0);

    let changePct = 0;
    if (prevTotal > 0) {
      changePct = Number((((total - prevTotal) / prevTotal) * 100).toFixed(1));
    } else if (total > 0) {
      changePct = 100;
    } else {
      changePct = 0;
    }

    const isUp = changePct >= 0;
    return {
      monthRevenue: total,
      ecMonthLabel: `${currMonthName} ${ecNow.year}`,
      prevEcMonthLabel: `${prevMonthName} ${prevEcYear}`,
      revenueChange: {
        pct: `${changePct > 0 ? "+" : ""}${changePct}%`,
        isUp,
        isNeutral: changePct === 0,
      },
    };
  }, [sales]);

  // 2. GOOD BLOCKS
  const { blocksTodayDisplay } = useMemo(() => {
    const trend =
      sevenDayTrend && sevenDayTrend.length > 0
        ? sevenDayTrend.map((d) => d.blocks || 0)
        : [0, 0, 0, 0, 0, 0, 0];

    // Compare with yesterday or start of 7-day period
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yStr = isoDate(yesterday);
    const yesterdayBlocks = productions
      .filter((p) => p.date === yStr)
      .reduce((acc, p) => acc + (Number(p.good_blocks) || 0), 0);

    const currentBlocks = goodBlocksToday;
    let changePct = 0;
    if (yesterdayBlocks > 0) {
      changePct = Number((((currentBlocks - yesterdayBlocks) / yesterdayBlocks) * 100).toFixed(1));
    } else if (currentBlocks > 0) {
      changePct = 100;
    } else {
      changePct = 0;
    }

    const isUp = changePct >= 0;
    return {
      blocksTodayDisplay: currentBlocks,
      blocksChange: {
        pct: `${changePct > 0 ? "+" : ""}${changePct}%`,
        isUp,
        isNeutral: changePct === 0,
      },
      blocksTrendData: trend,
    };
  }, [goodBlocksToday, productions, sevenDayTrend]);

  // 3A. CASH RECEIVED THIS WEEK (Current Sun-Sat week only)
  const { cashWeekDisplay, cashChange } = useMemo(() => {
    const currentWeek = getSundayToSaturdayWeek(new Date());
    const prevWeekAnchor = new Date(currentWeek.sunday);
    prevWeekAnchor.setDate(prevWeekAnchor.getDate() - 7);
    const prevWeek = getSundayToSaturdayWeek(prevWeekAnchor);

    const weekTotal = payments
      .filter((p) => isCashPaymentMethod(p.method) && inRange(p.date, currentWeek.sundayISO, currentWeek.saturdayISO))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const prevWeekTotal = payments
      .filter((p) => isCashPaymentMethod(p.method) && inRange(p.date, prevWeek.sundayISO, prevWeek.saturdayISO))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    let changePct = 0;
    if (prevWeekTotal > 0) {
      changePct = Number((((weekTotal - prevWeekTotal) / prevWeekTotal) * 100).toFixed(1));
    } else if (weekTotal > 0) {
      changePct = 100;
    }
    const isUp = changePct >= 0;

    return {
      cashWeekDisplay: weekTotal,
      cashChange: {
        pct: `${changePct > 0 ? "+" : ""}${changePct}%`,
        isUp,
        isNeutral: changePct === 0,
      },
    };
  }, [payments]);

  // 3B. TRANSFER RECEIVED THIS WEEK (Current Sun-Sat week only)
  const { transferWeekDisplay, transferChange } = useMemo(() => {
    const currentWeek = getSundayToSaturdayWeek(new Date());
    const prevWeekAnchor = new Date(currentWeek.sunday);
    prevWeekAnchor.setDate(prevWeekAnchor.getDate() - 7);
    const prevWeek = getSundayToSaturdayWeek(prevWeekAnchor);

    const weekTotal = payments
      .filter((p) => isBankPaymentMethod(p.method) && inRange(p.date, currentWeek.sundayISO, currentWeek.saturdayISO))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const prevWeekTotal = payments
      .filter((p) => isBankPaymentMethod(p.method) && inRange(p.date, prevWeek.sundayISO, prevWeek.saturdayISO))
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    let changePct = 0;
    if (prevWeekTotal > 0) {
      changePct = Number((((weekTotal - prevWeekTotal) / prevWeekTotal) * 100).toFixed(1));
    } else if (weekTotal > 0) {
      changePct = 100;
    }
    const isUp = changePct >= 0;

    return {
      transferWeekDisplay: weekTotal,
      transferChange: {
        pct: `${changePct > 0 ? "+" : ""}${changePct}%`,
        isUp,
        isNeutral: changePct === 0,
      },
    };
  }, [payments]);

  // 4. EXPENSES TODAY
  const { expenseTodayDisplay, expenseChange } = useMemo(() => {
    const trend = (sevenDayTrend && sevenDayTrend.length > 0
      ? sevenDayTrend
      : [{ date: "d1" }, { date: "d2" }, { date: "d3" }, { date: "d4" }, { date: "d5" }, { date: "d6" }, { date: "d7" }]
    ).map((d) => {
      return expenses
        .filter((e) => e.date === d.date)
        .reduce((sum, e) => sum + (Number(e.price) || 0), 0);
    });

    const currentExpense = expenseToday;
    const first = trend[0] || 0;
    const last = trend[trend.length - 1] || 0;
    let changePct = 0;
    if (first > 0) {
      changePct = Number((((last - first) / first) * 100).toFixed(1));
    } else if (last > 0) {
      changePct = 100;
    } else {
      changePct = 0;
    }
    const isUp = changePct >= 0;

    return {
      expenseTodayDisplay: currentExpense,
      expenseChange: {
        pct: `${changePct > 0 ? "+" : ""}${changePct}%`,
        isUp,
        isNeutral: changePct === 0,
      },
    };
  }, [expenseToday, expenses, sevenDayTrend]);

  // 5. OUTSTANDING BALANCE
  const { outstandingDisplay, outstandingChange } = useMemo(() => {
    const trend = (sevenDayTrend && sevenDayTrend.length > 0
      ? sevenDayTrend
      : [{ date: "d1" }, { date: "d2" }, { date: "d3" }, { date: "d4" }, { date: "d5" }, { date: "d6" }, { date: "d7" }]
    ).map((d) => {
      const sUpTo = sales
        .filter((s) => s.date <= d.date)
        .reduce((sum, s) => sum + (Number(s.total_price) || 0), 0);
      const pUpTo = payments
        .filter((p) => p.date <= d.date)
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      return Math.max(0, sUpTo - pUpTo);
    });

    const currentOutstanding = outstandingTotal;
    const first = trend[0] || 0;
    const last = trend[trend.length - 1] || 0;
    let changePct = 0;
    if (first > 0) {
      changePct = Number((((last - first) / first) * 100).toFixed(1));
    } else if (last > 0) {
      changePct = 100;
    } else {
      changePct = 0;
    }
    const isUp = changePct >= 0;

    return {
      outstandingDisplay: currentOutstanding,
      outstandingChange: {
        pct: `${changePct > 0 ? "+" : ""}${changePct}%`,
        isUp,
        isNeutral: changePct === 0,
      },
    };
  }, [outstandingTotal, sales, payments, sevenDayTrend]);

  // Right-aligned stats (2x2 grid: Cash Received This Week, Transfer Received This Week, Expenses Today, Outstanding Balance)
  const rightStats = [
    {
      name: "Cash Received This Week",
      number: formatCurrency(cashWeekDisplay),
      change: cashChange.pct,
      isUp: cashChange.isUp,
      isNeutral: cashChange.isNeutral,
    },
    {
      name: "Transfer Received This Week",
      number: formatCurrency(transferWeekDisplay),
      change: transferChange.pct,
      isUp: transferChange.isUp,
      isNeutral: transferChange.isNeutral,
    },
    {
      name: "Expenses Today",
      number: formatCurrency(expenseTodayDisplay),
      change: expenseChange.pct,
      isUp: expenseChange.isUp,
      isNeutral: expenseChange.isNeutral,
    },
    {
      name: "Outstanding Balance",
      number: formatCurrency(outstandingDisplay),
      change: outstandingChange.pct,
      isUp: outstandingChange.isUp,
      isNeutral: outstandingChange.isNeutral,
    },
  ];

  // Quick Dispatch Modal State (supports 1 or multiple block types in 1 trip)
  interface DashboardDispatchLine {
    hcb_type_id: string;
    machine_id: string;
    quantity: number | "";
  }
  const [dashboardDispatchOpen, setDashboardDispatchOpen] = useState(false);
  const [dspOrderId, setDspOrderId] = useState<string>("");
  const [dspLines, setDspLines] = useState<DashboardDispatchLine[]>([]);
  const [dspDate, setDspDate] = useState<string>(todayISO());
  const [dspFsNo, setDspFsNo] = useState<string>("");
  const [dspTruckPlate, setDspTruckPlate] = useState<string>("");
  const [dspDriverName, setDspDriverName] = useState<string>("");
  const [dspDispatcherName, setDspDispatcherName] = useState<string>("Rozi");
  const [dspDeliveryLocation, setDspDeliveryLocation] = useState<string>("");
  const [dspLoadingStatus, setDspLoadingStatus] = useState<"Loaded by Labour" | "Not Loaded by Labour">("Not Loaded by Labour");
  const [dspLoadedBy, setDspLoadedBy] = useState<string>("");
  const [dspNotes, setDspNotes] = useState<string>("");
  const [activeInvoice, setActiveInvoice] = useState<DeliveryInvoiceData | null>(null);

  const readyOrdersForDispatch = useMemo(() => {
    return orders.filter((o) => {
      const remaining = Math.max(0, o.quantity - (o.dispatched_quantity || 0));
      return (o.status === "confirmed" || o.status === "partially_dispatched") && remaining > 0;
    });
  }, [orders]);

  const activeDspOrder = useMemo(() => {
    if (!dspOrderId) return null;
    return readyOrdersForDispatch.find((o) => o.id === dspOrderId) || null;
  }, [readyOrdersForDispatch, dspOrderId]);

  const initDashboardDispatchForOrder = (order: (typeof orders)[0] | null) => {
    if (!order) {
      setDspLines([]);
      return;
    }
    const orderItems = order.items && order.items.length > 0 ? order.items : null;
    const isMultiOrder = Boolean(orderItems && orderItems.length > 1);
    const targetHcbId = isMultiOrder ? "" : (orderItems?.[0]?.hcb_type_id || order.hcb_type_id);
    const rem = isMultiOrder
      ? 0
      : orderItems?.[0]
      ? Math.max(0, orderItems[0].quantity - (orderItems[0].dispatched_quantity || 0))
      : Math.max(0, order.quantity - (order.dispatched_quantity || 0));
    setDspLines([
      {
        hcb_type_id: targetHcbId,
        machine_id: "",
        quantity: rem > 0 ? rem : "",
      },
    ]);
    setDspDeliveryLocation(order.delivery_location || "");
    setDspFsNo(order.with_vat ? (order.fs_no?.trim() || suggestedFsNo) : "");
  };

  const resolvedDspLines: DashboardDispatchLine[] = useMemo(() => {
    if (!activeDspOrder) return [];
    if (dspLines.length > 0) return dspLines;
    const orderItems = activeDspOrder.items && activeDspOrder.items.length > 0 ? activeDspOrder.items : null;
    const isMultiOrder = Boolean(orderItems && orderItems.length > 1);
    const hcbId = isMultiOrder ? "" : (orderItems?.[0]?.hcb_type_id || activeDspOrder.hcb_type_id);
    const rem = isMultiOrder
      ? 0
      : orderItems?.[0]
      ? Math.max(0, orderItems[0].quantity - (orderItems[0].dispatched_quantity || 0))
      : Math.max(0, activeDspOrder.quantity - (activeDspOrder.dispatched_quantity || 0));
    return [
      {
        hcb_type_id: hcbId,
        machine_id: "",
        quantity: rem > 0 ? rem : ("" as const),
      },
    ];
  }, [activeDspOrder, dspLines]);

  const handleAddDspLine = () => {
    if (!activeDspOrder) return;
    const orderItems = activeDspOrder.items && activeDspOrder.items.length > 0 ? activeDspOrder.items : null;
    const isMultiOrder = Boolean(orderItems && orderItems.length > 1);
    const nextHcbId = isMultiOrder ? "" : (orderItems?.[0]?.hcb_type_id || activeDspOrder.hcb_type_id);
    const rem = isMultiOrder
      ? 0
      : orderItems?.[0]
      ? Math.max(0, orderItems[0].quantity - (orderItems[0].dispatched_quantity || 0))
      : Math.max(0, activeDspOrder.quantity - (activeDspOrder.dispatched_quantity || 0));
    setDspLines([
      ...resolvedDspLines,
      {
        hcb_type_id: nextHcbId,
        machine_id: "",
        quantity: rem > 0 ? rem : ("" as const),
      },
    ]);
  };

  const handleUpdateDspLine = (idx: number, patch: Partial<DashboardDispatchLine>) => {
    const base = resolvedDspLines;
    setDspLines(
      base.map((line, i) => {
        if (i !== idx) return line;
        const updated: DashboardDispatchLine = { ...line, ...patch };
        if (patch.hcb_type_id && patch.hcb_type_id !== line.hcb_type_id && activeDspOrder) {
          const matchedItem = activeDspOrder.items?.find((it) => it.hcb_type_id === patch.hcb_type_id);
          const rem = matchedItem
            ? Math.max(0, matchedItem.quantity - (matchedItem.dispatched_quantity || 0))
            : Math.max(0, activeDspOrder.quantity - (activeDspOrder.dispatched_quantity || 0));
          if (patch.quantity === undefined) updated.quantity = rem > 0 ? rem : "";
        }
        return updated;
      })
    );
  };

  const handleRemoveDspLine = (idx: number) => {
    const base = resolvedDspLines;
    if (base.length <= 1) return;
    setDspLines(base.filter((_, i) => i !== idx));
  };

  const handleDashboardDispatchSubmit = (e?: React.FormEvent, shouldPrint = true) => {
    e?.preventDefault();
    if (!activeDspOrder) {
      notifyError("Please select a customer order to dispatch.");
      return;
    }
    const isMultiOrder = Boolean(activeDspOrder.items && activeDspOrder.items.length > 1);
    if (isMultiOrder && resolvedDspLines.some((l) => Number(l.quantity) > 0 && !l.hcb_type_id)) {
      notifyError("Please select a block type for each trip load item.");
      return;
    }
    if (resolvedDspLines.some((l) => Number(l.quantity) > 0 && !l.machine_id)) {
      notifyError("Please select a Yard Stack machine for each trip load item.");
      return;
    }
    const validLines = resolvedDspLines
      .map((l) => ({
        hcb_type_id: isMultiOrder ? l.hcb_type_id : (l.hcb_type_id || activeDspOrder.hcb_type_id),
        machine_id: l.machine_id,
        quantity: Number(l.quantity) || 0,
      }))
      .filter((l) => l.hcb_type_id && l.machine_id && l.quantity > 0);

    if (validLines.length === 0) {
      notifyError("Please select a block type and enter a valid trip quantity.");
      return;
    }

    const totalQty = validLines.reduce((sum, l) => sum + l.quantity, 0);
    const primaryLine = validLines[0];
    const resolvedItems = validLines.map((l) => {
      const orderItem = activeDspOrder.items?.find((it) => it.hcb_type_id === l.hcb_type_id);
      return {
        hcb_type_id: l.hcb_type_id,
        machine_id: l.machine_id,
        quantity: l.quantity,
        unit_price: orderItem?.unit_price ?? activeDspOrder.unit_price,
      };
    });

    const nextTripNumber = getNextTripNumber(activeDspOrder.dispatches);
    const nextInvoiceNo = getNextCustomerInvoiceNumber(
      sales.map((s) => s.invoice_no),
      activeDspOrder.customer_name,
      3,
      customers
    );

    const ok = dispatchOrderLoad(activeDspOrder.id, {
      date: dspDate,
      machine_id: primaryLine.machine_id,
      hcb_type_id: primaryLine.hcb_type_id,
      quantity: totalQty,
      items: resolvedItems,
      truck_plate: dspTruckPlate.trim(),
      driver_name: dspDriverName.trim(),
      dispatcher_name: dspDispatcherName.trim() || "Rozi",
      delivery_location: dspDeliveryLocation.trim(),
      fs_no: dspFsNo.trim() || undefined,
      loading_status: dspLoadingStatus,
      loaded_by: dspLoadingStatus === "Loaded by Labour" ? dspLoadedBy.trim() : "",
      notes: dspNotes.trim(),
    });
    if (ok) {
      if (shouldPrint) {
        const projectedOrder = projectOrderAfterDispatch(activeDspOrder, resolvedItems);
        const orderProgressByType = buildOrderProgressByType(
          projectedOrder,
          hcbTypes,
          resolvedItems.map((it) => it.hcb_type_id)
        );
        const primaryHcb = hcbTypes.find((h) => h.id === primaryLine.hcb_type_id);
        const tripTotalAmount = resolvedItems.reduce(
          (sum, it) => sum + it.quantity * (Number(it.unit_price) || 0),
          0
        );
        const remainingQty = projectedOrder
          ? Math.max(0, (Number(projectedOrder.quantity) || 0) - (Number(projectedOrder.dispatched_quantity) || 0))
          : undefined;

        setActiveInvoice({
          invoiceNo: nextInvoiceNo,
          fsNo: dspFsNo.trim() || undefined,
          orderNumber: activeDspOrder.order_number,
          tripNumber: nextTripNumber,
          date: dspDate,
          customerName: activeDspOrder.customer_name,
          customerPhone: activeDspOrder.customer_phone,
          customerTin:
            activeDspOrder.customer_tin ||
            customers.find(
              (c) =>
                c.id === activeDspOrder.customer_id ||
                c.name.trim().toLowerCase() === activeDspOrder.customer_name.trim().toLowerCase()
            )?.tin,
          deliveryLocation: dspDeliveryLocation.trim() || activeDspOrder.delivery_location,
          hcbTypeCode: primaryHcb?.code,
          hcbTypeName: primaryHcb?.name,
          hcbDescription: primaryHcb?.description,
          quantity: totalQty,
          unitPrice: resolvedItems[0]?.unit_price || activeDspOrder.unit_price || 34,
          totalPrice: tripTotalAmount,
          items: resolvedItems.map((li) => {
            const t = hcbTypes.find((h) => h.id === li.hcb_type_id);
            const m = machines.find((x) => x.id === li.machine_id);
            const up = Number(li.unit_price) || 0;
            return {
              hcbTypeCode: t?.code || li.hcb_type_id,
              hcbTypeName: t?.name,
              hcbDescription: t?.description,
              machineCode: m?.code || li.machine_id?.toUpperCase(),
              quantity: li.quantity,
              unitPrice: up,
              totalPrice: li.quantity * up,
            };
          }),
          remainingQty,
          orderTotalQty: activeDspOrder.quantity,
          orderProgressByType,
          truckPlate: dspTruckPlate.trim() || undefined,
          driverName: dspDriverName.trim() || undefined,
          dispatcherName: dspDispatcherName.trim() || "Rozi",
          notes: dspNotes.trim() || undefined,
        });
      }
      notifySuccess(`Dispatched ${formatNumber(totalQty)} blocks for ${activeDspOrder.customer_name}.`);
      setDashboardDispatchOpen(false);
      setDspLines([]);
      setDspFsNo("");
      setDspTruckPlate("");
      setDspDriverName("");
      setDspDispatcherName("Rozi");
      setDspDeliveryLocation("");
      setDspNotes("");
    }
  };

  const quickActions: Array<{
    label: string;
    route?: string;
    onClick?: () => void;
  }> = [
    { label: "Production", route: "/production" },
    { label: "Sales", route: "/sales" },
    { label: "Proforma Invoice", route: "/proforma" },
    {
      label: "Dispatch",
      onClick: () => {
        setDspOrderId("");
        setDspFsNo("");
        setDspDispatcherName("Rozi");
        setDspLoadingStatus("Not Loaded by Labour");
        setDspLoadedBy("");
        initDashboardDispatchForOrder(null);
        setDashboardDispatchOpen(true);
      },
    },
    { label: "Orders", route: "/orders" },
    { label: "Dispatches List", route: "/dispatches" },
    { label: "Pumice Purchase", route: "/pumice-purchase" },
    { label: "Material Purchase", route: "/material-purchase" },
    { label: "Customer Ledger", route: "/customers" },
    { label: "Stock Ledger", route: "/hcb-stock" },
  ];

  // Outstanding Orders & Customer Ledger Summary
  const {
    activeOrdersCount,
    remainingOrderBlocks,
    customersWithDebtCount,
  } = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => o.status !== "delivered" && o.status !== "cancelled" && o.quantity > (o.dispatched_quantity || 0)
    );
    const remBlocks = activeOrders.reduce(
      (sum, o) => sum + Math.max(0, o.quantity - (o.dispatched_quantity || 0)),
      0
    );

    // Count distinct customers with unpaid sales balance
    const custBals = new Map<string, number>();
    sales.forEach((s) => {
      const key = s.customer_id || s.customer_name || s.invoice_no;
      const paid = payments
        .filter((p) => p.sale_id === s.id)
        .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
      const bal = Math.max(0, (Number(s.total_price) || 0) - paid);
      if (bal > 0) {
        custBals.set(key, (custBals.get(key) || 0) + bal);
      }
    });

    return {
      activeOrdersCount: activeOrders.length,
      remainingOrderBlocks: remBlocks,
      customersWithDebtCount: custBals.size,
    };
  }, [orders, sales, payments]);

  const recentSalesList = useMemo(() => {
    const dispatchSaleIds = new Set<string>();
    const dispatchInvoiceNos = new Set<string>();
    orders.forEach((o) => {
      if (o.created_sale_id) dispatchSaleIds.add(o.created_sale_id);
      (o.dispatches || []).forEach((d) => {
        if (d.created_sale_id) dispatchSaleIds.add(d.created_sale_id);
        if (d.sale_invoice_no) dispatchInvoiceNos.add(d.sale_invoice_no);
      });
    });

    return [...sales]
      .sort((a, b) => compareByDate(a.date, b.date, "desc", a.created_at, b.created_at))
      .slice(0, 8)
      .map((s) => {
        const paidAmount = payments
          .filter((p) => p.sale_id === s.id)
          .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
        const total = Number(s.total_price) || 0;
        const balance = Math.max(0, total - paidAmount);
        const status: "Paid" | "Partial" | "Unpaid" =
          balance <= 0.01 ? "Paid" : paidAmount > 0 ? "Partial" : "Unpaid";

        const lineItems =
          s.items && s.items.length > 0
            ? s.items.map((it) => {
                const t = hcbTypes.find((h) => h.id === it.hcb_type_id);
                return {
                  code: t?.code || it.hcb_type_id,
                  quantity: Number(it.quantity) || 0,
                };
              })
            : [
                {
                  code: hcbTypes.find((h) => h.id === s.hcb_type_id)?.code || s.hcb_type_id || "HCB",
                  quantity: Number(s.quantity) || 0,
                },
              ];

        const isDispatch = dispatchSaleIds.has(s.id) || dispatchInvoiceNos.has(s.invoice_no);

        return {
          id: s.id,
          invoiceNo: s.invoice_no,
          date: s.date,
          createdAt: s.created_at,
          customerName: s.customer_name || "Walk-in Customer",
          isDispatch,
          lineItems,
          totalQty: Number(s.quantity) || 0,
          totalAmount: total,
          paidAmount,
          balance,
          status,
        };
      });
  }, [sales, payments, hcbTypes, orders]);

  return (
    <div className="space-y-5">
      <div className="space-y-5">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-border/40 pb-2.5">
          <div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-foreground">
              {currentDateDisplay}
            </h1>
          </div>
        </div>

        {/* Cement Alert Notice if Low / Depleted */}
        {cementStatus !== "normal" && (
          <div className="flex items-center justify-between text-xs text-slate-900 bg-slate-100 p-2.5 rounded border border-slate-400 font-bold">
            <span>Notice: Cement Yard Stock is {cementStockBags} bags remaining.</span>
            <Link to="/material-purchase" className="underline hover:text-slate-900">
              Restock Now &gt;
            </Link>
          </div>
        )}

        {/* Quick Actions Bar - Compact Grid Tiles */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
              Quick Actions
            </h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {quickActions.map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={() => (a.onClick ? a.onClick() : navigate(a.route!))}
                className="fiseha-card py-1.5 px-2 rounded text-center bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
              >
                <span className="text-[11px] font-bold text-foreground whitespace-nowrap">{a.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Customer Ledger & Outstanding Orders Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            onClick={() => navigate("/customers")}
            className="fiseha-card p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50"
          >
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                Customer Ledger &amp; Receivables
              </span>
              <p className="text-base font-black text-foreground tabular-nums truncate mt-0.5">
                {formatCurrency(outstandingDisplay)}{" "}
                <span className="text-xs font-semibold text-muted-foreground">
                  ({customersWithDebtCount} active credit account{customersWithDebtCount === 1 ? "" : "s"})
                </span>
              </p>
            </div>
            <span className="text-xs font-bold text-slate-900 shrink-0 underline">
              Open Ledger &gt;
            </span>
          </div>

          <div
            onClick={() => navigate("/orders")}
            className="fiseha-card p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50"
          >
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                Outstanding Orders Queue
              </span>
              <p className="text-base font-black text-foreground tabular-nums truncate mt-0.5">
                {formatNumber(remainingOrderBlocks)} blocks{" "}
                <span className="text-xs font-semibold text-muted-foreground">
                  ({activeOrdersCount} open order{activeOrdersCount === 1 ? "" : "s"} to dispatch)
                </span>
              </p>
            </div>
            <span className="text-xs font-bold text-slate-900 shrink-0 underline">
              Fulfill Orders &gt;
            </span>
          </div>
        </div>

        {/* Main KPI Section */}
        <div className="grid grid-cols-12 gap-2.5 sm:gap-3 items-stretch">
          {/* Large Month's Revenue Card (Left) */}
          <div className="col-span-5 fiseha-card p-3 sm:p-4 flex flex-col justify-between">
            <div>
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {ecMonthLabel} Revenue (EC)
                </p>
                <p className="mt-1 text-base sm:text-2xl font-black tracking-tight text-foreground tabular-nums break-words">
                  {formatCurrency(monthRevenue)}
                </p>
              </div>

              <div className="mt-2 sm:mt-3 flex flex-col items-start gap-0.5">
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] sm:text-xs font-bold border ${
                    revenueChange.isNeutral
                      ? "bg-slate-100 text-slate-700 border-slate-300"
                      : revenueChange.isUp
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                      : "bg-rose-50 text-rose-800 border-rose-300"
                  }`}
                >
                  {revenueChange.pct}
                </span>
                <span className="text-[9px] sm:text-[10px] font-medium text-muted-foreground">
                  vs {prevEcMonthLabel}
                </span>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div className="flex items-center justify-between sm:justify-start gap-1.5 text-[10px] sm:text-xs">
                <span className="font-bold text-muted-foreground">Good Blocks:</span>
                <span className="font-black text-foreground tabular-nums">{formatNumber(blocksTodayDisplay)}</span>
              </div>
              <button
                onClick={() => navigate("/sales")}
                className="w-full sm:w-auto rounded bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1 text-[10px] sm:text-xs font-bold cursor-pointer"
              >
                Sales Invoices &gt;
              </button>
            </div>
          </div>

          {/* Right-aligned Stats Grid (col-span-7) */}
          <div className="col-span-7 grid grid-cols-2 gap-2.5">
            {rightStats.map((st) => (
              <div
                key={st.name}
                className="fiseha-card p-3 sm:p-3.5 flex flex-col justify-between min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-xs font-bold text-muted-foreground uppercase tracking-tight line-clamp-1">
                    {st.name}
                  </p>
                  <p className="mt-1 text-sm sm:text-lg font-black tracking-tight text-foreground tabular-nums truncate">
                    {st.number}
                  </p>
                </div>

                <div className="mt-2 flex flex-col items-start gap-0.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] sm:text-[11px] font-bold border ${
                      st.isNeutral
                        ? "bg-slate-100 text-slate-700 border-slate-300"
                        : st.isUp
                        ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                        : "bg-rose-50 text-rose-800 border-rose-300"
                    }`}
                  >
                    {st.change}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

      {/* Recent Sales Activity Card */}
      <div className="fiseha-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Sales Activity</p>
            <h3 className="text-base font-black text-foreground">Recent Sales</h3>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-muted-foreground font-semibold">
              Latest {recentSalesList.length} of {sales.length} invoices
            </span>
            <Link to="/sales" className="text-xs font-bold text-primary hover:underline">
              View All Sales &gt;
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-border text-[11px] uppercase text-muted-foreground font-semibold">
                <th className="px-2.5 py-2">Date &amp; Invoice</th>
                <th className="px-2.5 py-2">Customer</th>
                <th className="px-2.5 py-2">Block Types</th>
                <th className="px-2.5 py-2 text-right">Qty</th>
                <th className="px-2.5 py-2 text-right">Total</th>
                <th className="px-2.5 py-2 text-right">Balance</th>
                <th className="px-2.5 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {recentSalesList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    No sales recorded yet. Record a direct sale or dispatch an order to see activity here.
                  </td>
                </tr>
              ) : (
                recentSalesList.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => navigate("/sales")}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <div className="font-bold text-foreground">{formatDateWithDay(row.date)}</div>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {row.invoiceNo}
                        {formatTime(row.createdAt) ? ` · ${formatTime(row.createdAt)}` : ""}
                        {row.isDispatch ? " · Dispatch" : ""}
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5 font-bold text-foreground">
                      {row.customerName}
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {row.lineItems.map((li, idx) => (
                          <span
                            key={`${li.code}-${idx}`}
                            className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-[10px] font-bold text-foreground"
                          >
                            {li.code}: {formatNumber(li.quantity)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-bold tabular-nums text-foreground">
                      {formatNumber(row.totalQty)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-black tabular-nums text-foreground">
                      {formatCurrency(row.totalAmount)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-bold tabular-nums text-muted-foreground">
                      {row.balance > 0.01 ? (
                        <span className="text-rose-700">{formatCurrency(row.balance)}</span>
                      ) : (
                        <span className="text-emerald-700">Settled</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 text-right">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                          row.status === "Paid"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                            : row.status === "Partial"
                            ? "bg-amber-50 text-amber-800 border-amber-300"
                            : "bg-rose-50 text-rose-800 border-rose-300"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* HCB Finished Goods Stock Matrix */}
      <div className="fiseha-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-foreground">Finished Goods Stock Matrix</h3>
          </div>
          {/* Legend for red/green ranges */}
          <div className="flex items-center gap-3 text-xs">
            <span className="font-medium text-red-700">
              [Low &lt; 500]
            </span>
            <span className="font-medium text-emerald-700">
              [Healthy &ge; 500]
            </span>
            <Link
              to="/hcb-stock"
              className="text-xs font-bold text-primary hover:underline ml-2"
            >
              Full Ledger &gt;
            </Link>
          </div>
        </div>

        {/* Responsive Table with Red/Green stock ranges */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase text-muted-foreground font-semibold">
                <th className="px-3 py-2.5 text-left">HCB Type</th>
                <th className="px-3 py-2.5 text-left">Specs</th>
                {machines.map((m) => (
                  <th key={m.id} className="px-3 py-2.5 text-right">
                    {m.code}
                  </th>
                ))}
                <th className="px-3 py-2.5 text-right font-bold">Total Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {hcbTypes.map((t) => {
                const totalTypeStock = getHcbStock(undefined, t.id);
                const isTypeHealthy = totalTypeStock >= 500;
                return (
                  <tr key={t.id} className="hover:bg-black/[0.02] dark:hover:bg-white/5 transition">
                    <td className="px-3 py-3 font-bold text-foreground">{t.code}</td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">
                      {t.blocks_per_panel} blk/pnl
                    </td>
                    {machines.map((m) => {
                      const qty = hcbStockMatrix[`${m.id}|${t.id}`] || 0;
                      const isMachineHealthy = qty >= 250;
                      return (
                        <td
                          key={m.id}
                          className={`px-3 py-3 text-right font-semibold tabular-nums ${
                            qty === 0
                              ? "text-muted-foreground"
                              : isMachineHealthy
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {formatNumber(qty)}
                        </td>
                      );
                    })}
                    <td
                      className={`px-3 py-3 text-right font-black tabular-nums ${
                        isTypeHealthy
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatNumber(totalTypeStock)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-black/[0.02] dark:bg-white/[0.02] font-bold">
                <td className="px-3 py-2.5" colSpan={2}>
                  Total Blocks in Yard
                </td>
                {machines.map((m) => {
                  const mTotal = getHcbStock(m.id, undefined);
                  return (
                    <td
                      key={m.id}
                      className={`px-3 py-2.5 text-right tabular-nums ${
                        mTotal >= 500
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatNumber(mTotal)}
                    </td>
                  );
                })}
                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400 text-base font-black">
                  {formatNumber(getHcbStock())}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>

    {/* ========================================================================= */}
    {/* DASHBOARD QUICK DISPATCH MODAL (Smoothly scrollable, never stuck)         */}
    {/* ========================================================================= */}
    {dashboardDispatchOpen && (
      <div className="fixed inset-0 z-50 overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/50">
        <div className="w-full max-w-lg my-auto max-h-[92vh] flex flex-col bg-white rounded border border-slate-400 text-foreground overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-slate-300 shrink-0 bg-slate-100">
            <div>
              <h3 className="text-sm font-black uppercase text-foreground">Quick Yard Dispatch &amp; Gate Pass</h3>
              <p className="text-xs text-muted-foreground">
                Dispatch hollow blocks directly from Dashboard &amp; generate official PDF waybill
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDashboardDispatchOpen(false)}
              className="px-2 py-0.5 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
            >
              Close
            </button>
          </div>

          {readyOrdersForDispatch.length === 0 ? (
            <div className="p-5 text-center space-y-3 bg-slate-50 m-4 rounded border border-slate-300">
              <div>
                <h4 className="text-sm font-bold text-foreground">No Ready Orders to Dispatch</h4>
                <p className="text-xs text-muted-foreground mt-1">
                  All customer orders are either fully delivered, pending price quote, or cancelled.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setDashboardDispatchOpen(false);
                    navigate("/orders");
                  }}
                  className="px-4 py-1.5 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
                >
                  Go to Orders Page
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleDashboardDispatchSubmit} className="p-4 overflow-y-auto flex-1 space-y-3 text-xs">
              {/* Order Selection */}
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                  Customer Order to Dispatch *
                </label>
                <select
                  required
                  value={activeDspOrder?.id || ""}
                  onChange={(e) => {
                    const nextOrder = readyOrdersForDispatch.find((o) => o.id === e.target.value) || null;
                    setDspOrderId(e.target.value);
                    initDashboardDispatchForOrder(nextOrder);
                  }}
                  className="fiseha-input font-bold"
                >
                  <option value="">-- Select Customer Order --</option>
                  {readyOrdersForDispatch.map((o) => {
                    const remaining = Math.max(0, (o.quantity || 0) - (o.dispatched_quantity || 0));
                    return (
                      <option key={o.id} value={o.id}>
                        {o.order_number} · {o.customer_name} ({remaining.toLocaleString()} left of {(o.quantity || 0).toLocaleString()})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Active Order Summary by Type */}
              {activeDspOrder && (
                <div className="p-3 bg-slate-100 border border-slate-300 rounded space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground">
                      {activeDspOrder.customer_name}
                    </span>
                    <span className="font-mono font-bold text-foreground text-[11px]">
                      {Math.min(100, Math.round(((activeDspOrder.dispatched_quantity || 0) / (activeDspOrder.quantity || 1)) * 100))}% Loaded
                    </span>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-slate-300 text-[11px]">
                    {(activeDspOrder.items && activeDspOrder.items.length > 0
                      ? activeDspOrder.items
                      : [{ hcb_type_id: activeDspOrder.hcb_type_id, quantity: activeDspOrder.quantity, dispatched_quantity: activeDspOrder.dispatched_quantity || 0 }]
                    ).map((it) => {
                      const t = hcbTypes.find((h) => h.id === it.hcb_type_id);
                      const disp = Number(it.dispatched_quantity) || 0;
                      const rem = Math.max(0, (Number(it.quantity) || 0) - disp);
                      return (
                        <div key={it.hcb_type_id} className="flex items-center justify-between">
                          <span className="font-bold text-foreground">{t?.code || it.hcb_type_id}</span>
                          <span className="font-mono text-foreground">
                            <strong>{disp.toLocaleString()}</strong> / {it.quantity.toLocaleString()} ({rem.toLocaleString()} left)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dispatch Date & FS No # */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <EthiopianDateInput
                  label="Dispatch Date"
                  required
                  compact
                  value={dspDate}
                  onChange={setDspDate}
                />
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold text-muted-foreground uppercase">
                      FS No # (Commercial Inv)
                    </label>
                    {activeDspOrder?.with_vat && (
                      <button
                        type="button"
                        onClick={() => setDspFsNo(suggestedFsNo)}
                        className="text-[10px] font-bold text-slate-700 underline hover:text-slate-950 cursor-pointer"
                      >
                        Use Next ({suggestedFsNo})
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="Optional e.g. FS-000001"
                    value={dspFsNo}
                    onChange={(e) => setDspFsNo(e.target.value)}
                    className="fiseha-input font-mono font-bold"
                  />
                </div>
              </div>

              {/* Block Types in This Trip */}
              <div className="space-y-2 p-2.5 rounded bg-slate-50 border border-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase">
                    Block Types in This Trip ({resolvedDspLines.length}) *
                  </label>
                  {activeDspOrder?.items && activeDspOrder.items.length > 1 && resolvedDspLines.length < activeDspOrder.items.length && (
                    <button
                      type="button"
                      onClick={handleAddDspLine}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-black text-white text-[10px] font-bold cursor-pointer"
                    >
                      + Add Type to Trip
                    </button>
                  )}
                </div>

                {resolvedDspLines.map((line, idx) => {
                  const orderItems = activeDspOrder?.items && activeDspOrder.items.length > 0 ? activeDspOrder.items : null;
                  const isMultiOrder = Boolean(orderItems && orderItems.length > 1);
                  const matchedItem = orderItems?.find((it) => it.hcb_type_id === line.hcb_type_id);
                  const maxForType = matchedItem
                    ? Math.max(0, matchedItem.quantity - (matchedItem.dispatched_quantity || 0))
                    : Math.max(0, (activeDspOrder?.quantity || 0) - (activeDspOrder?.dispatched_quantity || 0));
                  const availStock = line.hcb_type_id ? getHcbStock(line.machine_id, line.hcb_type_id) : 0;
                  const tObj = hcbTypes.find((h) => h.id === line.hcb_type_id);

                  return (
                    <div key={idx} className="p-2 rounded bg-white border border-slate-300 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase text-muted-foreground">
                          Load Item #{idx + 1}
                        </span>
                        {resolvedDspLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDspLine(idx)}
                            className="text-[10px] text-rose-600 font-bold underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-0.5">
                            Block Type
                          </label>
                          {isMultiOrder && orderItems ? (
                            <select
                              required
                              value={line.hcb_type_id}
                              onChange={(e) => handleUpdateDspLine(idx, { hcb_type_id: e.target.value })}
                              className="fiseha-input font-bold"
                            >
                              <option value="">-- Select HCB Type --</option>
                              {orderItems.map((it) => {
                                const t = hcbTypes.find((h) => h.id === it.hcb_type_id);
                                const rem = Math.max(0, it.quantity - (it.dispatched_quantity || 0));
                                return (
                                  <option key={it.hcb_type_id} value={it.hcb_type_id} disabled={rem <= 0 && it.hcb_type_id !== line.hcb_type_id}>
                                    {t?.code || it.hcb_type_id} ({rem.toLocaleString()} left)
                                  </option>
                                );
                              })}
                            </select>
                          ) : (
                            <div className="fiseha-input font-bold bg-slate-50 flex items-center">
                              {tObj?.code || line.hcb_type_id}
                            </div>
                          )}
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-muted-foreground uppercase mb-0.5">
                            Yard Stack *
                          </label>
                          <select
                            required
                            value={line.machine_id}
                            onChange={(e) => handleUpdateDspLine(idx, { machine_id: e.target.value })}
                            className="fiseha-input"
                          >
                            <option value="">-- Select Machine --</option>
                            {machines.map((m) => {
                              const stock = activeDspOrder && line.hcb_type_id ? getHcbStock(m.id, line.hcb_type_id) : 0;
                              return (
                                <option key={m.id} value={m.id}>
                                  {line.hcb_type_id ? `${m.code} (${stock.toLocaleString()})` : m.code}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase">
                              Qty *
                            </label>
                            <button
                              type="button"
                              onClick={() => handleUpdateDspLine(idx, { quantity: maxForType })}
                              className="text-[10px] text-slate-900 underline font-bold cursor-pointer"
                            >
                              Fill ({maxForType.toLocaleString()})
                            </button>
                          </div>
                          <input
                            type="number"
                            min="1"
                            required
                            placeholder="e.g. 500"
                            value={line.quantity}
                            onChange={(e) =>
                              handleUpdateDspLine(idx, {
                                quantity: e.target.value === "" ? "" : Number(e.target.value),
                              })
                            }
                            className="fiseha-input font-mono font-bold text-sm"
                          />
                        </div>
                      </div>
                      <div className="text-[10px] text-muted-foreground flex justify-between">
                        <span>Yard Stock: <strong>{availStock.toLocaleString()} pcs</strong></span>
                        <span>Balance Left: <strong>{maxForType.toLocaleString()} pcs</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Dispatcher, Truck Plate & Driver Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="dashboard_dispatcher_name" className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                    Dispatcher Name
                  </label>
                  <input
                    type="text"
                    id="dashboard_dispatcher_name"
                    name="dispatcher_name"
                    placeholder="e.g. Rozi"
                    value={dspDispatcherName}
                    onChange={(e) => setDspDispatcherName(e.target.value)}
                    className="fiseha-input"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                    Truck License Plate
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 3-AA-84920"
                    value={dspTruckPlate}
                    onChange={(e) => setDspTruckPlate(e.target.value)}
                    className="fiseha-input font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                    Driver Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Abebe Tadesse"
                    value={dspDriverName}
                    onChange={(e) => setDspDriverName(e.target.value)}
                    className="fiseha-input"
                  />
                </div>
              </div>

              {/* Loading Status Checkbox */}
              <div className="p-2.5 rounded bg-slate-50 border border-slate-300 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="dashboard-dispatch-loaded-by-labour"
                    checked={dspLoadingStatus === "Loaded by Labour"}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setDspLoadingStatus(checked ? "Loaded by Labour" : "Not Loaded by Labour");
                      if (checked && !dspLoadedBy) {
                        setDspLoadedBy(getLastLoadedBy({ sales, orders }));
                      }
                    }}
                    className="h-4 w-4 rounded cursor-pointer"
                  />
                  <label
                    htmlFor="dashboard-dispatch-loaded-by-labour"
                    className="text-xs font-bold text-foreground cursor-pointer select-none flex-1"
                  >
                    Loaded by Plant Yard Labour
                    <span className="block text-[10px] text-muted-foreground font-normal">
                      Track labour loading in factory records
                    </span>
                  </label>
                </div>

                {dspLoadingStatus === "Loaded by Labour" && (
                  <div className="pt-2 border-t border-slate-300">
                    <LoadedByField
                      label="Loaded By (Crew)"
                      labelClassName="block text-[10px] font-bold text-muted-foreground uppercase mb-1"
                      placeholder="e.g. Abebe, Bekele & Team"
                      value={dspLoadedBy}
                      onChange={(val) => setDspLoadedBy(val)}
                      inputClassName="fiseha-input"
                    />
                  </div>
                )}
              </div>

              {/* Delivery Site & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                    Delivery Site (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder={activeDspOrder?.delivery_location || "e.g. Bole Site / Factory Gate"}
                    value={dspDeliveryLocation}
                    onChange={(e) => setDspDeliveryLocation(e.target.value)}
                    className="fiseha-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                    Dispatch Notes
                  </label>
                  <input
                    type="text"
                    placeholder={`e.g. Haul to ${dspDeliveryLocation || activeDspOrder?.delivery_location || "client site"}`}
                    value={dspNotes}
                    onChange={(e) => setDspNotes(e.target.value)}
                    className="fiseha-input"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-300 shrink-0">
                <button
                  type="button"
                  onClick={() => setDashboardDispatchOpen(false)}
                  className="px-3 py-2 rounded border border-slate-300 bg-white text-foreground font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDashboardDispatchSubmit(undefined, false)}
                  className="px-3.5 py-2 rounded border border-slate-300 bg-white text-foreground font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Dispatch Only
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded bg-slate-900 hover:bg-black text-white font-bold cursor-pointer"
                >
                  Save &amp; Print
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    )}

    {activeInvoice && (
      <DeliveryInvoiceModal
        data={activeInvoice}
        onClose={() => setActiveInvoice(null)}
      />
    )}

  </div>
);
}
