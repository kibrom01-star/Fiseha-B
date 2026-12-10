import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWeeklyReportCsv,
  computeWeekOverWeekComparison,
  computeWeeklyReport,
  shiftWeekStartISO,
} from "./weeklyReport";
import type {
  CustomerPayment,
  ExpenseRecord,
  HcbType,
  LabourPayment,
  Machine,
  MaterialPurchase,
  ProductionRecord,
  PumicePurchase,
  SaleRecord,
} from "../types";

const machines: Machine[] = [
  { id: "m-1", code: "M1", name: "Main Press", status: "active" },
  { id: "m-2", code: "M2", name: "Line 2", status: "active" },
];

const hcbTypes: HcbType[] = [
  { id: "hcb-15", code: "HCB 15", name: "15cm Hollow Block", blocks_per_panel: 6, default_price: 34 },
  { id: "hcb-20", code: "HCB 20", name: "20cm Hollow Block", blocks_per_panel: 4, default_price: 42 },
];

test("computeWeeklyReport calculates profit/loss, total cost per block, price profitability, and cost minimization", () => {
  const weekStart = "2026-11-22"; // Sunday
  const weekEnd = "2026-11-28"; // Saturday

  const productions: ProductionRecord[] = [
    {
      id: "pr-1",
      date: "2026-11-23",
      machine_id: "m-1",
      hcb_type_id: "hcb-20",
      cement_bags_used: 40,
      panels_per_cement_bag: 15,
      total_panels: 600,
      blocks_per_panel: 4,
      total_blocks: 2400,
      broken_blocks: 400,
      good_blocks: 2000,
      created_at: "2026-11-23T10:00:00Z",
    },
    // Outside week - must be excluded
    {
      id: "pr-out",
      date: "2026-11-29", // Next Sunday
      machine_id: "m-1",
      hcb_type_id: "hcb-20",
      cement_bags_used: 99,
      panels_per_cement_bag: 15,
      total_panels: 999,
      blocks_per_panel: 4,
      total_blocks: 3996,
      broken_blocks: 0,
      good_blocks: 3996,
      created_at: "2026-11-29T10:00:00Z",
    },
  ];

  const sales: SaleRecord[] = [
    {
      id: "s-1",
      invoice_no: "SAN-001",
      date: "2026-11-24",
      customer_id: "c-1",
      customer_name: "Sante Construction",
      machine_id: "m-1",
      hcb_type_id: "hcb-20",
      quantity: 1000,
      unit_price: 40,
      total_price: 40000,
      loading_status: "Loaded by Labour",
      site_delivery: false,
      created_at: "2026-11-24T10:00:00Z",
    },
    {
      id: "s-2",
      invoice_no: "MID-001",
      date: "2026-11-26",
      customer_id: "c-2",
      customer_name: "Midroc",
      machine_id: "m-1",
      hcb_type_id: "hcb-15",
      quantity: 1000,
      unit_price: 36,
      total_price: 36000,
      loading_status: "Not Loaded by Labour",
      site_delivery: false,
      created_at: "2026-11-26T10:00:00Z",
    },
    // Dummy 0-qty advance deposit placeholder should not affect blocks sold
    {
      id: "s-adv",
      invoice_no: "DEP-001",
      date: "2026-11-25",
      customer_id: "c-1",
      customer_name: "Sante Construction",
      machine_id: "m-1",
      hcb_type_id: "hcb-20",
      quantity: 0,
      unit_price: 0,
      total_price: 0,
      loading_status: "Not Loaded by Labour",
      site_delivery: false,
      created_at: "2026-11-25T10:00:00Z",
    },
  ];

  const payments: CustomerPayment[] = [
    {
      id: "pay-1",
      sale_id: "s-1",
      amount: 30000,
      method: "Transfer",
      date: "2026-11-24",
      created_at: "2026-11-24T10:00:00Z",
    },
    {
      id: "pay-2",
      sale_id: "s-2",
      amount: 20000,
      method: "Cash",
      date: "2026-11-26",
      created_at: "2026-11-26T10:00:00Z",
    },
  ];

  const materialPurchases: MaterialPurchase[] = [
    {
      id: "mp-1",
      date: "2026-11-22",
      material_name: "Cement",
      supplier_name: "Dangote",
      quantity: 10,
      unit: "Quintals", // 20 bags @ 1,000/bag = 20,000
      unit_price: 2000,
      total_price: 20000,
      payment_status: "Paid",
      paid_amount: 20000,
      payment_method: "Transfer",
      created_at: "2026-11-22T09:00:00Z",
    },
  ];

  const pumicePurchases: PumicePurchase[] = [
    {
      id: "pp-1",
      date: "2026-11-23",
      machine_id: "m-1",
      owner_name: "Abebe Quarry",
      supplier_driver_name: "Kebede",
      truck_plate_number: "ET-1234",
      quantity_trucks: 2,
      unit: "Trip",
      unit_price: 5000,
      total_price: 10000,
      payment_status: "Paid",
      paid_amount: 10000,
      payment_method: "Transfer",
      created_at: "2026-11-23T09:00:00Z",
    },
  ];

  const labourPayments: LabourPayment[] = [
    {
      id: "lp-1",
      date: "2026-11-29", // Settled next Sunday, but for week 2026-11-22..2026-11-28
      week_start: "2026-11-22",
      week_end: "2026-11-28",
      worker_name: "Weekly Payroll",
      labour_rate_id: "weekly",
      labour_rate_type: "Payroll",
      quantity_or_units: 1,
      unit_rate: 10000,
      total_amount: 10000,
      payment_method: "Cash",
      created_at: "2026-11-29T08:00:00Z",
      items: [
        { type: "Produce Panel", quantity: 600, rate: 10, total: 6000 },
        { type: "Machine Operator", quantity: 1, rate: 4000, total: 4000 },
      ],
    },
  ];

  const expenses: ExpenseRecord[] = [
    {
      id: "ex-1",
      date: "2026-11-25",
      expense_type: "Fuel",
      title: "Generator Diesel",
      price: 4000,
      paid_to: "NOC",
      payment_method: "Cash",
      created_at: "2026-11-25T09:00:00Z",
    },
  ];

  const report = computeWeeklyReport({
    weekStart,
    weekEnd,
    productions,
    sales,
    payments,
    expenses,
    materialPurchases,
    labourPayments,
    pumicePurchases,
    hcbTypes,
    machines,
  });

  // Revenue = 40,000 + 36,000 = 76,000
  // Costs = 20,000 (cement) + 10,000 (pumice) + 10,000 (labour) + 4,000 (expense) = 44,000
  // Net Profit = 32,000
  assert.equal(report.profitLoss.revenue, 76000);
  assert.equal(report.profitLoss.totalCosts, 44000);
  assert.equal(report.profitLoss.netProfitLoss, 32000);
  assert.equal(report.profitLoss.isProfit, true);

  // Unit economics
  assert.equal(report.unitEconomics.blocksPerPumiceTrip, 1000);
  assert.equal(report.unitEconomics.totalBlocksPerPumiceTrip, 1200);
  assert.equal(report.unitEconomics.cementBagsPerBlock, 0.02);
  assert.equal(report.unitEconomics.cementKgPerBlock, 1);
  assert.equal(report.unitEconomics.blocksPerCementBag, 50);
  assert.equal(report.unitEconomics.labourPerBlock, 5);
  assert.equal(report.unitEconomics.expensePerBlock, 2);
  assert.equal(report.unitEconomics.avgSellingPrice, 38);

  // Total Cost per Block & Selling Price Profitability:
  // Cement cost/bag = 20,000 / 20 bags = 1,000/bag
  // Consumed cement cost = 40 bags * 1,000 = 40,000 -> 40,000 / 2,000 = 20 Br/blk
  // Pumice = 10,000 / 2,000 = 5 Br/blk
  // Labour = 10,000 / 2,000 = 5 Br/blk
  // Expense = 4,000 / 2,000 = 2 Br/blk
  // Total Cost per Block = 20 + 5 + 5 + 2 = 32 Br/blk
  assert.equal(report.unitEconomics.effectiveCementCostPerBag, 1000);
  assert.equal(report.unitEconomics.cementCostPerBlock, 20);
  assert.equal(report.unitEconomics.pumiceCostPerBlock, 5);
  assert.equal(report.unitEconomics.totalCostPerBlock, 32);
  assert.equal(report.unitEconomics.avgSellingPrice, 38);
  assert.equal(report.unitEconomics.profitPerBlock, 6);
  assert.equal(report.unitEconomics.isSellingPriceProfitable, true);

  // Cost minimization
  assert.equal(report.costMinimization.topCostDriver?.label, "Cement Usage");
  assert.equal(report.costMinimization.breakageLossBlocks, 400);
  assert.equal(report.costMinimization.breakageWasteCost, 12800);
  assert.equal(report.costMinimization.topExpenseCategory?.category, "Fuel");
  assert.ok(report.costMinimization.tips.length >= 3);
});

test("computeWeeklyReport detects unprofitable selling price and suggests break-even fix", () => {
  const report = computeWeeklyReport({
    weekStart: "2026-11-22",
    weekEnd: "2026-11-28",
    productions: [
      {
        id: "pr-1",
        date: "2026-11-23",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        cement_bags_used: 50,
        panels_per_cement_bag: 10,
        total_panels: 500,
        blocks_per_panel: 4,
        total_blocks: 2000,
        broken_blocks: 0,
        good_blocks: 2000,
        created_at: "2026-11-23T10:00:00Z",
      },
    ],
    sales: [
      {
        id: "s-1",
        invoice_no: "SAN-001",
        date: "2026-11-24",
        customer_id: "c-1",
        customer_name: "Sante",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        quantity: 1000,
        unit_price: 25,
        total_price: 25000,
        loading_status: "Not Loaded by Labour",
        site_delivery: false,
        created_at: "2026-11-24T10:00:00Z",
      },
    ],
    payments: [],
    expenses: [
      {
        id: "ex-1",
        date: "2026-11-24",
        expense_type: "Rent",
        title: "Yard Rent",
        price: 10000,
        paid_to: "Landlord",
        payment_method: "Transfer",
        created_at: "2026-11-24T09:00:00Z",
      },
    ],
    materialPurchases: [
      {
        id: "mp-1",
        date: "2026-11-22",
        material_name: "Cement",
        supplier_name: "Dangote",
        quantity: 50,
        unit: "Bags",
        unit_price: 1000,
        total_price: 50000,
        payment_status: "Paid",
        paid_amount: 50000,
        payment_method: "Transfer",
        created_at: "2026-11-22T09:00:00Z",
      },
    ],
    labourPayments: [],
    pumicePurchases: [],
    hcbTypes,
    machines,
  });

  // Cement = 25 Br/blk + Expense = 5 Br/blk -> Total Cost/blk = 30 Br/blk vs Avg Selling Price = 25 Br/blk
  assert.equal(report.unitEconomics.totalCostPerBlock, 30);
  assert.equal(report.unitEconomics.avgSellingPrice, 25);
  assert.equal(report.unitEconomics.isSellingPriceProfitable, false);
  assert.equal(report.unitEconomics.profitPerBlock, -5);
  assert.equal(report.unitEconomics.breakEvenSellingPrice, 30);
  assert.ok(
    report.costMinimization.tips.some((t) => t.title.includes("Break-Even"))
  );
});

test("shiftWeekStartISO moves strictly Sunday to Saturday", () => {
  const prev = shiftWeekStartISO("2026-11-29", -1);
  assert.equal(prev.weekStart, "2026-11-22");
  assert.equal(prev.weekEnd, "2026-11-28");

  const next = shiftWeekStartISO("2026-11-22", 1);
  assert.equal(next.weekStart, "2026-11-29");
  assert.equal(next.weekEnd, "2026-12-05");
});

test("computeWeekOverWeekComparison detects improved vs worsened metrics and builds CSV", () => {
  const prevReport = computeWeeklyReport({
    weekStart: "2026-11-15",
    weekEnd: "2026-11-21",
    productions: [
      {
        id: "pr-prev",
        date: "2026-11-16",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        cement_bags_used: 50,
        panels_per_cement_bag: 10,
        total_panels: 500,
        blocks_per_panel: 4,
        total_blocks: 2000,
        broken_blocks: 200,
        good_blocks: 1800,
        created_at: "2026-11-16T10:00:00Z",
      },
    ],
    sales: [
      {
        id: "s-prev",
        invoice_no: "SAN-001",
        date: "2026-11-17",
        customer_id: "c-1",
        customer_name: "Sante",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        quantity: 1000,
        unit_price: 40,
        total_price: 40000,
        loading_status: "Not Loaded by Labour",
        site_delivery: false,
        created_at: "2026-11-17T10:00:00Z",
      },
    ],
    payments: [],
    expenses: [
      {
        id: "ex-prev",
        date: "2026-11-18",
        expense_type: "Fuel",
        title: "Diesel",
        price: 9000,
        paid_to: "NOC",
        payment_method: "Cash",
        created_at: "2026-11-18T10:00:00Z",
      },
    ],
    materialPurchases: [
      {
        id: "mp-prev",
        date: "2026-11-16",
        material_name: "Cement",
        supplier_name: "Dangote",
        quantity: 50,
        unit: "Bags",
        unit_price: 1000,
        total_price: 50000,
        payment_status: "Paid",
        paid_amount: 50000,
        payment_method: "Transfer",
        created_at: "2026-11-16T09:00:00Z",
      },
    ],
    labourPayments: [],
    pumicePurchases: [
      {
        id: "pp-prev",
        date: "2026-11-16",
        machine_id: "m-1",
        owner_name: "Quarry",
        supplier_driver_name: "Driver",
        truck_plate_number: "ET-1",
        quantity_trucks: 2,
        unit: "Trip",
        unit_price: 4500,
        total_price: 9000,
        payment_status: "Paid",
        paid_amount: 9000,
        payment_method: "Cash",
        created_at: "2026-11-16T09:00:00Z",
      },
    ],
    hcbTypes,
    machines,
  });

  // Current week: higher pumice yield (1100 vs 900), lower total cost/block, higher net profit (+10,000 vs -28,000)
  const currReport = computeWeeklyReport({
    weekStart: "2026-11-22",
    weekEnd: "2026-11-28",
    productions: [
      {
        id: "pr-curr",
        date: "2026-11-23",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        cement_bags_used: 40,
        panels_per_cement_bag: 15,
        total_panels: 600,
        blocks_per_panel: 4,
        total_blocks: 2400,
        broken_blocks: 200,
        good_blocks: 2200,
        created_at: "2026-11-23T10:00:00Z",
      },
    ],
    sales: [
      {
        id: "s-curr",
        invoice_no: "SAN-002",
        date: "2026-11-24",
        customer_id: "c-1",
        customer_name: "Sante",
        machine_id: "m-1",
        hcb_type_id: "hcb-20",
        quantity: 2000,
        unit_price: 42,
        total_price: 84000,
        loading_status: "Not Loaded by Labour",
        site_delivery: false,
        created_at: "2026-11-24T10:00:00Z",
      },
    ],
    payments: [],
    expenses: [
      {
        id: "ex-curr",
        date: "2026-11-25",
        expense_type: "Fuel",
        title: "Diesel",
        price: 5000,
        paid_to: "NOC",
        payment_method: "Cash",
        created_at: "2026-11-25T10:00:00Z",
      },
    ],
    materialPurchases: [
      {
        id: "mp-curr",
        date: "2026-11-22",
        material_name: "Cement",
        supplier_name: "Dangote",
        quantity: 40,
        unit: "Bags",
        unit_price: 1000,
        total_price: 40000,
        payment_status: "Paid",
        paid_amount: 40000,
        payment_method: "Transfer",
        created_at: "2026-11-22T09:00:00Z",
      },
    ],
    labourPayments: [],
    pumicePurchases: [
      {
        id: "pp-curr",
        date: "2026-11-23",
        machine_id: "m-1",
        owner_name: "Quarry",
        supplier_driver_name: "Driver",
        truck_plate_number: "ET-1",
        quantity_trucks: 2,
        unit: "Trip",
        unit_price: 4500,
        total_price: 9000,
        payment_status: "Paid",
        paid_amount: 9000,
        payment_method: "Cash",
        created_at: "2026-11-23T09:00:00Z",
      },
    ],
    hcbTypes,
    machines,
  });

  const wow = computeWeekOverWeekComparison(currReport, prevReport);
  assert.equal(wow.hasPreviousData, true);
  assert.equal(wow.byKey.blocksPerPumiceTrip.status, "improved");
  assert.equal(wow.byKey.blocksPerPumiceTrip.delta, 200);
  assert.equal(wow.byKey.totalCostPerBlock.status, "improved");
  assert.ok((wow.byKey.totalCostPerBlock.delta ?? 0) < 0);
  assert.equal(wow.byKey.netProfitLoss.status, "improved");
  assert.equal(wow.byKey.netProfitLoss.delta, 58000); // +30,000 vs -28,000

  const csv = buildWeeklyReportCsv(currReport, wow, "Fiseha Birhane");
  assert.ok(csv.startsWith("\uFEFFWEEKLY FACTORY REPORT,Fiseha Birhane"));
  assert.ok(csv.includes("3. WEEK-OVER-WEEK COMPARISON"));
  assert.ok(csv.includes("1 Trip Pumice Yield (Blocks / Trip)"));
  assert.ok(csv.includes("IMPROVED"));
});

test("getPeriodRangeForDate and shiftPeriodRange handle Ethiopian monthly, term, and yearly periods", async () => {
  const mod = await import("./weeklyReport");
  const month = mod.getPeriodRangeForDate("monthly", "2026-11-23"); // Hidar 2019 E.C.
  assert.equal(month.mode, "monthly");
  assert.ok(month.start <= "2026-11-23" && month.end >= "2026-11-23");
  const prevMonth = mod.shiftPeriodRange("monthly", month.start, -1);
  assert.ok(prevMonth.end < month.start);

  const term = mod.getPeriodRangeForDate("term", "2026-11-23"); // Term 1 of 2019 E.C.
  assert.equal(term.mode, "term");
  assert.ok(term.labelEn.startsWith("Term 1"));
  const nextTerm = mod.shiftPeriodRange("term", term.start, 1);
  assert.ok(nextTerm.labelEn.startsWith("Term 2"));
  assert.ok(nextTerm.start > term.end);

  const year = mod.getPeriodRangeForDate("yearly", "2026-11-23"); // 2019 E.C.
  assert.equal(year.mode, "yearly");
  assert.ok(year.labelEn.includes("2019"));
  const prevYear = mod.shiftPeriodRange("yearly", year.start, -1);
  assert.ok(prevYear.labelEn.includes("2018"));
  assert.ok(prevYear.end < year.start);
});

