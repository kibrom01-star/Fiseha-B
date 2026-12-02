import { useState, useMemo } from "react";
import { useData } from "../../context/DataContext";
import { formatCurrency, formatNumber, isoDate, todayISO } from "../../lib/format";
import { EthiopianDateInput } from "../common/EthiopianDateInput";

export function FinancialSummaryView() {
  const {
    payments,
    materialPurchases,
    pumicePurchases = [],
    productions,
    labourPayments,
    expenses,
    cementOtherUses = [],
    machines,
    hcbTypes,
  } = useData();

  // Range preset helpers for Totals
  const getPresetRange = (preset: "week" | "month" | "year") => {
    const now = new Date();
    const to = todayISO();
    if (preset === "week") {
      const sunday = new Date(now);
      sunday.setDate(now.getDate() - now.getDay());
      return {
        from: isoDate(sunday),
        to,
      };
    }
    if (preset === "month") {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      return {
        from: firstDay.toISOString().split("T")[0],
        to,
      };
    }
    const firstDayYear = new Date(now.getFullYear(), 0, 1);
    return {
      from: firstDayYear.toISOString().split("T")[0],
      to,
    };
  };

  const [activePreset, setActivePreset] = useState<"week" | "month" | "year">("month");
  const [dateRange, setDateRange] = useState(() => getPresetRange("month"));

  const handleSelectPreset = (preset: "week" | "month" | "year") => {
    setActivePreset(preset);
    setDateRange(getPresetRange(preset));
  };

  // Date filtering logic
  const isInRange = (dStr?: string) => {
    if (!dStr) return false;
    return dStr >= dateRange.from && dStr <= dateRange.to;
  };

  const filteredPayments = useMemo(() => payments.filter((p) => isInRange(p.date)), [payments, dateRange]);
  const filteredPurchases = useMemo(
    () => materialPurchases.filter((m) => isInRange(m.date)),
    [materialPurchases, dateRange]
  );
  const filteredPumice = useMemo(
    () => (pumicePurchases || []).filter((p) => isInRange(p.date)),
    [pumicePurchases, dateRange]
  );
  const filteredProductions = useMemo(
    () => productions.filter((p) => isInRange(p.date)),
    [productions, dateRange]
  );
  const filteredLabour = useMemo(
    () => labourPayments.filter((l) => isInRange(l.date)),
    [labourPayments, dateRange]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isInRange(e.date)),
    [expenses, dateRange]
  );
  const filteredCementOther = useMemo(
    () => (cementOtherUses || []).filter((c) => isInRange(c.date)),
    [cementOtherUses, dateRange]
  );

  // Labour Summary Breakdown
  const labourSummaryDetailed = useMemo(() => {
    let totalProducePanel = 0;
    let totalOperators = 0;
    let totalLoading = 0;
    let totalUnloading = 0;
    let totalOthers = 0;
    let grandTotalLabour = 0;

    filteredLabour.forEach((p) => {
      const amt = Number(p.total_amount) || 0;
      grandTotalLabour += amt;

      if (p.items && p.items.length > 0) {
        p.items.forEach((item) => {
          const itemTotal = Number(item.total) || (Number(item.quantity) || 0) * (Number(item.rate) || 0);
          const typeLower = (item.type || "").toLowerCase();
          if (typeLower.includes("produce") || (typeLower.includes("panel") && !typeLower.includes("guy"))) {
            totalProducePanel += itemTotal;
          } else if (typeLower.includes("operator") || typeLower.includes("mixer")) {
            totalOperators += itemTotal;
          } else if (typeLower.includes("loading") && !typeLower.includes("unloading")) {
            totalLoading += itemTotal;
          } else if (typeLower.includes("unloading")) {
            totalUnloading += itemTotal;
          } else {
            totalOthers += itemTotal;
          }
        });
      } else {
        const typeLower = (p.labour_rate_type || "").toLowerCase();
        if (typeLower.includes("produce") || (typeLower.includes("panel") && !typeLower.includes("guy"))) {
          totalProducePanel += amt;
        } else if (typeLower.includes("operator") || typeLower.includes("mixer")) {
          totalOperators += amt;
        } else if (typeLower.includes("loading") && !typeLower.includes("unloading")) {
          totalLoading += amt;
        } else if (typeLower.includes("unloading")) {
          totalUnloading += amt;
        } else {
          totalOthers += amt;
        }
      }
    });

    return {
      grandTotalLabour,
      totalProducePanel,
      totalOperators,
      totalLoading,
      totalUnloading,
      totalOthers,
    };
  }, [filteredLabour]);

  // -------------------------------------------------------------
  // TOTALS REPORT: Purchased, Produced, Expense & Other Calculations
  // -------------------------------------------------------------
  const totalPurchasedSummary = useMemo(() => {
    // 1. Regular Material Purchases (Cement, Aggregate, Chemical, etc.)
    const regCost = filteredPurchases.reduce((sum, m) => sum + (Number(m.total_price) || 0), 0);
    const regPaid = filteredPurchases.reduce(
      (sum, m) =>
        sum +
        (m.paid_amount !== undefined
          ? Number(m.paid_amount)
          : m.payment_status === "Paid"
          ? Number(m.total_price) || 0
          : 0),
      0
    );
    const regBalance = Math.max(0, regCost - regPaid);

    // 2. Pumice Purchases (Trucks/Trips)
    const pumCost = filteredPumice.reduce((sum, p) => sum + (Number(p.total_price) || 0), 0);
    const pumPaid = filteredPumice.reduce(
      (sum, p) =>
        sum +
        (p.paid_amount !== undefined
          ? Number(p.paid_amount)
          : p.payment_status === "Paid"
          ? Number(p.total_price) || 0
          : 0),
      0
    );
    const pumBalance = Math.max(0, pumCost - pumPaid);
    const pumiceTrucks = filteredPumice.reduce((sum, p) => sum + (Number(p.quantity_trucks) || 1), 0);

    const totalCost = regCost + pumCost;
    const totalPaid = regPaid + pumPaid;
    const totalBalance = regBalance + pumBalance;
    const totalDeliveries = filteredPurchases.length + filteredPumice.length;

    // Categorized Material Breakdown
    const cementPurchases = filteredPurchases.filter((m) => (m.material_name || "").toLowerCase().includes("cement"));
    const cementBags = cementPurchases.reduce((sum, m) => {
      const q = Number(m.quantity) || 0;
      return sum + (m.unit === "Quintals" ? q * 2 : q);
    }, 0);
    const cementCost = cementPurchases.reduce((sum, m) => sum + (Number(m.total_price) || 0), 0);
    const cementPaid = cementPurchases.reduce((sum, m) => sum + (Number(m.paid_amount) || (m.payment_status === "Paid" ? Number(m.total_price) || 0 : 0)), 0);

    const aggregatePurchases = filteredPurchases.filter((m) => {
      const n = (m.material_name || "").toLowerCase();
      return n.includes("aggregate") || n.includes("01") || n.includes("02") || n.includes("sand");
    });
    const aggCost = aggregatePurchases.reduce((sum, m) => sum + (Number(m.total_price) || 0), 0);
    const aggPaid = aggregatePurchases.reduce((sum, m) => sum + (Number(m.paid_amount) || (m.payment_status === "Paid" ? Number(m.total_price) || 0 : 0)), 0);

    const chemicalPurchases = filteredPurchases.filter((m) => {
      const n = (m.material_name || "").toLowerCase();
      return n.includes("chemical") || n.includes("additive");
    });
    const chemCost = chemicalPurchases.reduce((sum, m) => sum + (Number(m.total_price) || 0), 0);
    const chemPaid = chemicalPurchases.reduce((sum, m) => sum + (Number(m.paid_amount) || (m.payment_status === "Paid" ? Number(m.total_price) || 0 : 0)), 0);

    const otherPurchases = filteredPurchases.filter((m) => {
      const n = (m.material_name || "").toLowerCase();
      return (
        !n.includes("cement") &&
        !n.includes("aggregate") &&
        !n.includes("01") &&
        !n.includes("02") &&
        !n.includes("sand") &&
        !n.includes("chemical") &&
        !n.includes("additive")
      );
    });
    const otherCost = otherPurchases.reduce((sum, m) => sum + (Number(m.total_price) || 0), 0);
    const otherPaid = otherPurchases.reduce((sum, m) => sum + (Number(m.paid_amount) || (m.payment_status === "Paid" ? Number(m.total_price) || 0 : 0)), 0);

    return {
      regCost,
      regPaid,
      regBalance,
      pumCost,
      pumPaid,
      pumBalance,
      pumiceTrucks,
      totalCost,
      totalPaid,
      totalBalance,
      totalDeliveries,
      materials: [
        {
          name: "Cement",
          qtyLabel: `${formatNumber(cementBags)} Bags (${(cementBags / 2).toFixed(1)} Qtl)`,
          records: cementPurchases.length,
          cost: cementCost,
          paid: cementPaid,
          balance: Math.max(0, cementCost - cementPaid),
        },
        {
          name: "Pumice",
          qtyLabel: `${formatNumber(pumiceTrucks)} ${pumiceTrucks === 1 ? "Trip" : "Trips"}`,
          records: filteredPumice.length,
          cost: pumCost,
          paid: pumPaid,
          balance: pumBalance,
        },
        {
          name: "Aggregates & Sand",
          qtyLabel: `${formatNumber(aggregatePurchases.reduce((s, m) => s + (Number(m.quantity) || 0), 0))} units`,
          records: aggregatePurchases.length,
          cost: aggCost,
          paid: aggPaid,
          balance: Math.max(0, aggCost - aggPaid),
        },
        {
          name: "Chemicals & Additives",
          qtyLabel: `${formatNumber(chemicalPurchases.reduce((s, m) => s + (Number(m.quantity) || 0), 0))} units`,
          records: chemicalPurchases.length,
          cost: chemCost,
          paid: chemPaid,
          balance: Math.max(0, chemCost - chemPaid),
        },
        ...(otherPurchases.length > 0
          ? [
              {
                name: "Other Raw Materials",
                qtyLabel: `${otherPurchases.length} deliveries`,
                records: otherPurchases.length,
                cost: otherCost,
                paid: otherPaid,
                balance: Math.max(0, otherCost - otherPaid),
              },
            ]
          : []),
      ],
    };
  }, [filteredPurchases, filteredPumice]);

  const totalProducedSummary = useMemo(() => {
    const totalGood = filteredProductions.reduce((sum, p) => sum + (Number(p.good_blocks) || 0), 0);
    const totalBroken = filteredProductions.reduce((sum, p) => sum + (Number(p.broken_blocks) || 0), 0);
    const totalBlocksCount = filteredProductions.reduce((sum, p) => sum + (Number(p.total_blocks) || 0), 0);
    const totalPanelsCount = filteredProductions.reduce((sum, p) => sum + (Number(p.total_panels) || 0), 0);
    const cementBagsCount = filteredProductions.reduce((sum, p) => sum + (Number(p.cement_bags_used) || 0), 0);

    const breakageRate = totalBlocksCount > 0 ? ((totalBroken / totalBlocksCount) * 100).toFixed(1) : "0.0";
    const avgBlocksPerBag = cementBagsCount > 0 ? (totalGood / cementBagsCount).toFixed(1) : "0.0";

    // Breakdown by HCB Type
    const byType = hcbTypes.map((t) => {
      const typeProds = filteredProductions.filter((p) => p.hcb_type_id === t.id);
      const good = typeProds.reduce((sum, p) => sum + (Number(p.good_blocks) || 0), 0);
      const broken = typeProds.reduce((sum, p) => sum + (Number(p.broken_blocks) || 0), 0);
      const panels = typeProds.reduce((sum, p) => sum + (Number(p.total_panels) || 0), 0);
      const cement = typeProds.reduce((sum, p) => sum + (Number(p.cement_bags_used) || 0), 0);
      const estValue = good * (t.default_price || 34);
      const sharePct = totalGood > 0 ? ((good / totalGood) * 100).toFixed(1) : "0.0";
      const blkPerBag = cement > 0 ? (good / cement).toFixed(1) : "0.0";

      return {
        type: t,
        good,
        broken,
        panels,
        cement,
        estValue,
        sharePct,
        blkPerBag,
        batches: typeProds.length,
      };
    });

    // Breakdown by Machine Line
    const byMachine = machines.map((m) => {
      const machProds = filteredProductions.filter((p) => p.machine_id === m.id);
      const good = machProds.reduce((sum, p) => sum + (Number(p.good_blocks) || 0), 0);
      const broken = machProds.reduce((sum, p) => sum + (Number(p.broken_blocks) || 0), 0);
      const panels = machProds.reduce((sum, p) => sum + (Number(p.total_panels) || 0), 0);
      const cement = machProds.reduce((sum, p) => sum + (Number(p.cement_bags_used) || 0), 0);
      const sharePct = totalGood > 0 ? ((good / totalGood) * 100).toFixed(1) : "0.0";

      return {
        machine: m,
        good,
        broken,
        panels,
        cement,
        sharePct,
        batches: machProds.length,
      };
    });

    const totalEstValue = byType.reduce((sum, item) => sum + item.estValue, 0);

    return {
      totalGood,
      totalBroken,
      totalBlocksCount,
      totalPanelsCount,
      cementBagsCount,
      breakageRate,
      avgBlocksPerBag,
      totalEstValue,
      byType,
      byMachine,
      batchesCount: filteredProductions.length,
    };
  }, [filteredProductions, hcbTypes, machines]);

  const totalExpenseSummary = useMemo(() => {
    const totalAmount = filteredExpenses.reduce((sum, e) => sum + (Number(e.price) || 0), 0);
    const count = filteredExpenses.length;
    const avg = count > 0 ? totalAmount / count : 0;

    const map = new Map<string, { count: number; total: number }>();
    filteredExpenses.forEach((e) => {
      const cat = e.expense_type || "Other";
      const cur = map.get(cat) || { count: 0, total: 0 };
      map.set(cat, {
        count: cur.count + 1,
        total: cur.total + (Number(e.price) || 0),
      });
    });

    const categories = Array.from(map.entries())
      .map(([name, data]) => ({
        name,
        count: data.count,
        total: data.total,
        sharePct: totalAmount > 0 ? ((data.total / totalAmount) * 100).toFixed(1) : "0.0",
      }))
      .sort((a, b) => b.total - a.total);

    const topExpenses = [...filteredExpenses]
      .sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0))
      .slice(0, 5);

    return {
      totalAmount,
      count,
      avg,
      categories,
      topExpenses,
    };
  }, [filteredExpenses]);

  const totalOtherSummary = useMemo(() => {
    const labourTotal = labourSummaryDetailed.grandTotalLabour;
    const cementOtherBags = filteredCementOther.reduce((sum, c) => sum + (Number(c.quantity_bags) || 0), 0);
    const estCementBagCost = 1100;
    const cementOtherEstCost = cementOtherBags * estCementBagCost;

    const materialPaid = totalPurchasedSummary.totalPaid;
    const expensesPaid = totalExpenseSummary.totalAmount;
    const totalOutflows = materialPaid + expensesPaid + labourTotal;

    const salesCash = filteredPayments
      .filter((p) => p.method === "Cash")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const salesTransfer = filteredPayments
      .filter((p) => p.method === "Transfer")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalInflow = salesCash + salesTransfer;

    const netOperatingBalance = totalInflow - totalOutflows;

    return {
      labourTotal,
      labourProducePanel: labourSummaryDetailed.totalProducePanel,
      labourOperators: labourSummaryDetailed.totalOperators,
      labourLoading: labourSummaryDetailed.totalLoading,
      labourUnloading: labourSummaryDetailed.totalUnloading,
      labourOthers: labourSummaryDetailed.totalOthers,
      cementOtherRecords: filteredCementOther.length,
      cementOtherBags,
      cementOtherEstCost,
      totalInflow,
      totalOutflows,
      materialPaid,
      expensesPaid,
      netOperatingBalance,
    };
  }, [
    labourSummaryDetailed,
    filteredCementOther,
    totalPurchasedSummary.totalPaid,
    totalExpenseSummary.totalAmount,
    filteredPayments,
  ]);

  return (
    <div className="space-y-6">
      {/* Top Header Row */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
            Factory & Financial Reports
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Totals report for purchased materials, factory production output, operating expenses, and labour payroll allocations.
          </p>
        </div>
      </div>

      {/* Shared Date Filter Card (FROM / TO) */}
      <div className="fiseha-card p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-white border border-slate-300">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 flex-1">
          <div className="flex-1 sm:max-w-xs">
            <EthiopianDateInput
              label="FROM"
              compact
              value={dateRange.from}
              onChange={(d) => setDateRange((prev) => ({ ...prev, from: d }))}
            />
          </div>
          <div className="flex-1 sm:max-w-xs">
            <EthiopianDateInput
              label="TO"
              compact
              value={dateRange.to}
              onChange={(d) => setDateRange((prev) => ({ ...prev, to: d }))}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleSelectPreset("week")}
            className={`px-3 py-1.5 text-xs font-bold rounded transition cursor-pointer ${
              activePreset === "week"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
          >
            This Week
          </button>
          <button
            onClick={() => handleSelectPreset("month")}
            className={`px-3 py-1.5 text-xs font-bold rounded transition cursor-pointer ${
              activePreset === "month"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
          >
            This Month
          </button>
          <button
            onClick={() => handleSelectPreset("year")}
            className={`px-3 py-1.5 text-xs font-bold rounded transition cursor-pointer ${
              activePreset === "year"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
          >
            This Year
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TOTAL PURCHASED, PRODUCED, EXPENSE & OTHER                                */}
      {/* ========================================================================= */}
      <div className="space-y-6">
          {/* 1. TOTAL PURCHASED SECTION */}
          <div className="fiseha-card p-5 space-y-4 bg-white border border-slate-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
              <div>
                <h3 className="text-base font-black text-foreground uppercase tracking-wide">
                  1. Total Purchased (Raw Materials & Pumice)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Cement, pumice deliveries, aggregates, sand, and chemical purchases within the selected date range.
                </p>
              </div>
              <div className="text-xs font-mono font-bold text-muted-foreground">
                {totalPurchasedSummary.totalDeliveries} Total Deliveries Recorded
              </div>
            </div>

            {/* 4 KPI Cards for Purchased */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded bg-slate-50 border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Total Purchased Value</span>
                <p className="text-xl font-mono font-black text-foreground mt-1">
                  {formatCurrency(totalPurchasedSummary.totalCost)}
                </p>
                <span className="text-[10px] text-muted-foreground">All raw materials combined</span>
              </div>

              <div className="p-3.5 rounded bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] uppercase font-bold text-emerald-800">Total Paid (Bank Transfer)</span>
                <p className="text-xl font-mono font-black text-emerald-700 mt-1">
                  {formatCurrency(totalPurchasedSummary.totalPaid)}
                </p>
                <span className="text-[10px] text-emerald-700">Settled supplier payments</span>
              </div>

              <div className="p-3.5 rounded bg-rose-50 border border-rose-200">
                <span className="text-[10px] uppercase font-bold text-rose-800">Outstanding Balance Due</span>
                <p className="text-xl font-mono font-black text-rose-700 mt-1">
                  {formatCurrency(totalPurchasedSummary.totalBalance)}
                </p>
                <span className="text-[10px] text-rose-700">Pending vendor / supplier credit</span>
              </div>

              <div className="p-3.5 rounded bg-blue-50 border border-blue-200">
                <span className="text-[10px] uppercase font-bold text-blue-800">Pumice Trip Deliveries</span>
                <p className="text-xl font-mono font-black text-blue-700 mt-1">
                  {formatNumber(totalPurchasedSummary.pumiceTrucks)} {totalPurchasedSummary.pumiceTrucks === 1 ? "Trip" : "Trips"}
                </p>
                <span className="text-[10px] text-blue-700">Measured in Trip units</span>
              </div>
            </div>

            {/* Materials Breakdown Table */}
            <div className="overflow-x-auto border rounded border-slate-300">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 uppercase font-black tracking-wider text-[10px] text-muted-foreground border-b border-border">
                  <tr>
                    <th className="p-3">Material Category</th>
                    <th className="p-3">Quantity & Deliveries</th>
                    <th className="p-3 text-right">Total Cost (ETB)</th>
                    <th className="p-3 text-right">Amount Paid (ETB)</th>
                    <th className="p-3 text-right">Balance Due (ETB)</th>
                    <th className="p-3 text-center">Payment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-medium">
                  {totalPurchasedSummary.materials.map((mat) => {
                    const status = mat.balance <= 0 ? "Fully Paid" : mat.paid > 0 ? "Partial" : "Credit";
                    return (
                      <tr key={mat.name} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-foreground">{mat.name}</td>
                        <td className="p-3 text-muted-foreground font-mono">
                          {mat.qtyLabel} ({mat.records} orders)
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-foreground">
                          {formatCurrency(mat.cost)}
                        </td>
                        <td className="p-3 text-right font-mono text-emerald-600 font-bold">
                          {formatCurrency(mat.paid)}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-600 font-bold">
                          {formatCurrency(mat.balance)}
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              status === "Fully Paid"
                                ? "bg-emerald-100 text-emerald-800"
                                : status === "Partial"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-100 font-bold border-t border-border">
                  <tr>
                    <td className="p-3 font-black text-foreground">PURCHASE TOTALS</td>
                    <td className="p-3 font-mono text-muted-foreground">
                      {totalPurchasedSummary.totalDeliveries} total records
                    </td>
                    <td className="p-3 text-right font-mono font-black text-foreground">
                      {formatCurrency(totalPurchasedSummary.totalCost)}
                    </td>
                    <td className="p-3 text-right font-mono font-black text-emerald-700">
                      {formatCurrency(totalPurchasedSummary.totalPaid)}
                    </td>
                    <td className="p-3 text-right font-mono font-black text-rose-700">
                      {formatCurrency(totalPurchasedSummary.totalBalance)}
                    </td>
                    <td className="p-3 text-center text-[10px] font-bold text-muted-foreground">
                      Bank Transfer Only
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* 2. TOTAL PRODUCED SECTION */}
          <div className="fiseha-card p-5 space-y-4 bg-white border border-slate-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
              <div>
                <h3 className="text-base font-black text-foreground uppercase tracking-wide">
                  2. Total Produced (Manufacturing & Machine Output)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Solid output breakdown across all HCB block types (HCB 10, HCB 15, HCB 20, HCB 24), panels pressed, and cement efficiency.
                </p>
              </div>
              <div className="text-xs font-mono font-bold text-muted-foreground">
                {totalProducedSummary.batchesCount} Production Batches Run
              </div>
            </div>

            {/* 4 KPI Cards for Produced */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded bg-slate-900 text-white">
                <span className="text-[10px] uppercase font-bold text-slate-300">Total Good Blocks</span>
                <p className="text-2xl font-mono font-black text-white mt-1">
                  {formatNumber(totalProducedSummary.totalGood)}
                </p>
                <span className="text-[10px] text-slate-300">Available for curing & sales</span>
              </div>

              <div className="p-3.5 rounded bg-rose-50 border border-rose-200">
                <span className="text-[10px] uppercase font-bold text-rose-800">Broken / Damaged Blocks</span>
                <p className="text-2xl font-mono font-black text-rose-700 mt-1">
                  {formatNumber(totalProducedSummary.totalBroken)}
                </p>
                <span className="text-[10px] text-rose-700 font-bold">{totalProducedSummary.breakageRate}% breakage rate</span>
              </div>

              <div className="p-3.5 rounded bg-slate-50 border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Total Panels Pressed</span>
                <p className="text-2xl font-mono font-black text-foreground mt-1">
                  {formatNumber(totalProducedSummary.totalPanelsCount)}
                </p>
                <span className="text-[10px] text-muted-foreground">Machine board cycles</span>
              </div>

              <div className="p-3.5 rounded bg-amber-50 border border-amber-200">
                <span className="text-[10px] uppercase font-bold text-amber-800">Cement Consumed</span>
                <p className="text-2xl font-mono font-black text-amber-800 mt-1">
                  {formatNumber(totalProducedSummary.cementBagsCount)} Bags
                </p>
                <span className="text-[10px] text-amber-800">
                  {(totalProducedSummary.cementBagsCount / 2).toFixed(1)} Qtl • {totalProducedSummary.avgBlocksPerBag} blk/bag
                </span>
              </div>
            </div>

            {/* Production by HCB Type Table */}
            <div>
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">
                Production Output by HCB Type
              </h4>
              <div className="overflow-x-auto border rounded border-slate-300">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 uppercase font-black tracking-wider text-[10px] text-muted-foreground border-b border-border">
                    <tr>
                      <th className="p-3">HCB Type</th>
                      <th className="p-3 text-right">Good Blocks</th>
                      <th className="p-3 text-right">Broken Blocks</th>
                      <th className="p-3 text-right">Panels</th>
                      <th className="p-3 text-right">Cement Bags</th>
                      <th className="p-3 text-right">Blocks / Bag</th>
                      <th className="p-3 text-right">Factory Share</th>
                      <th className="p-3 text-right">Est. Output Value (ETB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-medium">
                    {totalProducedSummary.byType.map((row) => (
                      <tr key={row.type.id} className="hover:bg-slate-50">
                        <td className="p-3">
                          <span className="font-bold text-foreground block">{row.type.name}</span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {row.type.code} • {row.type.blocks_per_panel} blk/panel
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-black text-foreground">
                          {formatNumber(row.good)}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-600 font-bold">
                          {formatNumber(row.broken)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {formatNumber(row.panels)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {formatNumber(row.cement)}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-foreground">
                          {row.blkPerBag}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {row.sharePct}%
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-emerald-700">
                          {formatCurrency(row.estValue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold border-t border-border">
                    <tr>
                      <td className="p-3 font-black text-foreground">PRODUCTION TOTALS</td>
                      <td className="p-3 text-right font-mono font-black text-foreground">
                        {formatNumber(totalProducedSummary.totalGood)}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-rose-700">
                        {formatNumber(totalProducedSummary.totalBroken)}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-muted-foreground">
                        {formatNumber(totalProducedSummary.totalPanelsCount)}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-muted-foreground">
                        {formatNumber(totalProducedSummary.cementBagsCount)}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-foreground">
                        {totalProducedSummary.avgBlocksPerBag}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-muted-foreground">
                        100%
                      </td>
                      <td className="p-3 text-right font-mono font-black text-emerald-700">
                        {formatCurrency(totalProducedSummary.totalEstValue)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Production by Machine Line Table */}
            <div>
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">
                Production by Machine Line
              </h4>
              <div className="overflow-x-auto border rounded border-slate-300">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 uppercase font-black tracking-wider text-[10px] text-muted-foreground border-b border-border">
                    <tr>
                      <th className="p-3">Machine</th>
                      <th className="p-3 text-right">Good Blocks</th>
                      <th className="p-3 text-right">Broken Blocks</th>
                      <th className="p-3 text-right">Panels Pressed</th>
                      <th className="p-3 text-right">Cement Used (Bags)</th>
                      <th className="p-3 text-right">Batches</th>
                      <th className="p-3 text-right">Share of Factory Output</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-medium">
                    {totalProducedSummary.byMachine.map((row) => (
                      <tr key={row.machine.id} className="hover:bg-slate-50">
                        <td className="p-3">
                          <span className="font-bold text-foreground">{row.machine.code}</span>
                          <span className="text-muted-foreground ml-2">({row.machine.name})</span>
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-foreground">
                          {formatNumber(row.good)}
                        </td>
                        <td className="p-3 text-right font-mono text-rose-600">
                          {formatNumber(row.broken)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {formatNumber(row.panels)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {formatNumber(row.cement)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {row.batches}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-foreground">
                          {row.sharePct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 3. TOTAL EXPENSE SECTION */}
          <div className="fiseha-card p-5 space-y-4 bg-white border border-slate-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
              <div>
                <h3 className="text-base font-black text-foreground uppercase tracking-wide">
                  3. Total Expense (Factory Overhead & Operations)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Generator fuel, machinery maintenance, utility bills, factory supplies, and general administrative overheads.
                </p>
              </div>
              <div className="text-xs font-mono font-bold text-muted-foreground">
                {totalExpenseSummary.count} Total Expense Entries
              </div>
            </div>

            {/* 3 KPI Cards for Expense */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded bg-rose-50 border border-rose-200">
                <span className="text-[10px] uppercase font-bold text-rose-800">Total Factory Expenses</span>
                <p className="text-2xl font-mono font-black text-rose-700 mt-1">
                  {formatCurrency(totalExpenseSummary.totalAmount)}
                </p>
                <span className="text-[10px] text-rose-700">Combined operational costs</span>
              </div>

              <div className="p-3.5 rounded bg-slate-50 border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Expense Entries</span>
                <p className="text-2xl font-mono font-black text-foreground mt-1">
                  {totalExpenseSummary.count}
                </p>
                <span className="text-[10px] text-muted-foreground">Categorized transactions</span>
              </div>

              <div className="p-3.5 rounded bg-slate-50 border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-muted-foreground">Average Expense / Entry</span>
                <p className="text-2xl font-mono font-black text-foreground mt-1">
                  {formatCurrency(totalExpenseSummary.avg)}
                </p>
                <span className="text-[10px] text-muted-foreground">Mean cost per voucher</span>
              </div>
            </div>

            {/* Expense Categories Breakdown Table */}
            <div>
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wide mb-2">
                Factory Expenses by Category
              </h4>
              <div className="overflow-x-auto border rounded border-slate-300">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 uppercase font-black tracking-wider text-[10px] text-muted-foreground border-b border-border">
                    <tr>
                      <th className="p-3">Expense Category</th>
                      <th className="p-3 text-right">Transactions</th>
                      <th className="p-3 text-right">Total Amount (ETB)</th>
                      <th className="p-3 text-right">Share of Total (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-medium">
                    {totalExpenseSummary.categories.map((cat) => (
                      <tr key={cat.name} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-foreground">{cat.name}</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">{cat.count}</td>
                        <td className="p-3 text-right font-mono font-black text-rose-700">
                          {formatCurrency(cat.total)}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-foreground">{cat.sharePct}%</td>
                      </tr>
                    ))}
                    {totalExpenseSummary.categories.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-muted-foreground">
                          No factory expenses recorded in the selected date range.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold border-t border-border">
                    <tr>
                      <td className="p-3 font-black text-foreground">TOTAL EXPENSES</td>
                      <td className="p-3 text-right font-mono font-black text-foreground">
                        {totalExpenseSummary.count}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-rose-700">
                        {formatCurrency(totalExpenseSummary.totalAmount)}
                      </td>
                      <td className="p-3 text-right font-mono font-black text-foreground">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          {/* 4. OTHER SECTION (Labour Payroll, Cement Other Use, & Operating Position) */}
          <div className="fiseha-card p-5 space-y-4 bg-white border border-slate-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
              <div>
                <h3 className="text-base font-black text-foreground uppercase tracking-wide">
                  4. Other (Labour Payroll, Cement Other Use & Factory Position)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Detailed labour allocations, cement used for non-production purposes, and total factory financial cash position.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Card A: Labour Payroll Breakdown */}
              <div className="p-4 rounded border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-xs font-black uppercase text-foreground">Labour & Payroll Paid</span>
                  <span className="text-sm font-mono font-black text-amber-700">
                    {formatCurrency(totalOtherSummary.labourTotal)}
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Produce / Press Panels:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatCurrency(totalOtherSummary.labourProducePanel)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Operators & Mixers:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatCurrency(totalOtherSummary.labourOperators)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Block Loading:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatCurrency(totalOtherSummary.labourLoading)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Material Unloading:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatCurrency(totalOtherSummary.labourUnloading)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Other Factory Labour:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatCurrency(totalOtherSummary.labourOthers)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Card B: Cement Other Usage */}
              <div className="p-4 rounded border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-xs font-black uppercase text-foreground">Cement Other Usage</span>
                  <span className="text-sm font-mono font-black text-foreground">
                    {formatNumber(totalOtherSummary.cementOtherBags)} Bags
                  </span>
                </div>
                <div className="space-y-1.5 text-xs text-muted-foreground">
                  <div className="flex justify-between">
                    <span>Total Bags Used:</span>
                    <span className="font-mono font-bold text-foreground">{formatNumber(totalOtherSummary.cementOtherBags)} Bags</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Equivalent in Quintals:</span>
                    <span className="font-mono font-bold text-foreground">{(totalOtherSummary.cementOtherBags / 2).toFixed(1)} Qtl</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Est. Cost Equivalent:</span>
                    <span className="font-mono font-bold text-amber-700">{formatCurrency(totalOtherSummary.cementOtherEstCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Records Logged:</span>
                    <span className="font-mono font-bold text-foreground">{totalOtherSummary.cementOtherRecords} events</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground pt-1 border-t border-slate-200">
                    Includes curing pool plastering, repairs, test cubes, and non-manufacturing use.
                  </p>
                </div>
              </div>

              {/* Card C: Net Factory Cash Position */}
              <div className="p-4 rounded border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-xs font-black uppercase text-foreground">Net Factory Position</span>
                  <span
                    className={`text-sm font-mono font-black ${
                      totalOtherSummary.netOperatingBalance >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {formatCurrency(totalOtherSummary.netOperatingBalance)}
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Total Inflow (Sales Received):</span>
                    <span className="font-mono font-bold text-emerald-700">
                      +{formatCurrency(totalOtherSummary.totalInflow)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Materials Settled:</span>
                    <span className="font-mono font-bold text-rose-600">
                      -{formatCurrency(totalOtherSummary.materialPaid)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Factory Expenses:</span>
                    <span className="font-mono font-bold text-rose-600">
                      -{formatCurrency(totalOtherSummary.expensesPaid)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Labour Payroll:</span>
                    <span className="font-mono font-bold text-rose-600">
                      -{formatCurrency(totalOtherSummary.labourTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 font-bold">
                    <span>Total Cash Outflows:</span>
                    <span className="font-mono text-rose-700">
                      -{formatCurrency(totalOtherSummary.totalOutflows)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
      </div>
    </div>
  );
}
