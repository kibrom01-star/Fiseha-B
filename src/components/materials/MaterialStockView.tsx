import React, { useState, useMemo } from "react";
import { useData } from "../../context/DataContext";
import { PageHeader } from "../common/PageHeader";
import { Badge } from "../common/Badge";
import { Button } from "../common/Button";
import { bagsToQuintal } from "../../lib/constants";
import { formatNumber, formatDate, todayISO } from "../../lib/format";
import type { CementTransaction } from "../../types";
import { compareByDate, type DateSortOrder } from "../../lib/dateSort";

export function MaterialStockView() {
  const {
    cementStockBags,
    getCementStock,
    machines,
    cementStatus,
    company,
    cementTransactions,
    materialPurchases,
    pumicePurchases = [],
    addCementPreStock,
  } = useData();
  const [filterType, setFilterType] = useState<string>("all");
  const [filterLocation, setFilterLocation] = useState<string>("all");
  const [dateSortOrder, setDateSortOrder] = useState<DateSortOrder>("desc");

  // Pre-stock Modal State
  const [preStockModalOpen, setPreStockModalOpen] = useState(false);
  const [preStockBags, setPreStockBags] = useState<number | "">("");
  const [preStockMachineId, setPreStockMachineId] = useState("");
  const [preStockDate, setPreStockDate] = useState(todayISO());
  const [preStockNotes, setPreStockNotes] = useState("");

  const handlePreStockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!preStockMachineId) return;
    const qty = Number(preStockBags);
    if (!qty || qty <= 0) return;
    const ok = addCementPreStock({
      machine_id: preStockMachineId,
      quantity_bags: qty,
      date: preStockDate,
      notes: preStockNotes.trim() || "Initial cement opening pre-stock",
    });
    if (ok) {
      setPreStockModalOpen(false);
      setPreStockBags("");
      setPreStockMachineId("");
      setPreStockNotes("");
    }
  };

  const validMachineIds = machines.map((m) => m.id);
  const fallbackMachineId = machines[0]?.id || "m-1";

  const getMachineLabel = (machineId?: string) => {
    if (!machineId) return machines[0]?.code || "M1";
    const found = machines.find((m) => m.id === machineId);
    if (found) return found.code;
    if (machineId === "m-1") return "M1";
    if (machineId === "m-2") return "M2";
    if (machineId === "m-3") return "M3";
    return machines[0]?.code || "M1";
  };

  const filteredTxs = useMemo(() => {
    return cementTransactions
      .filter((tx: CementTransaction) => {
        if (filterType !== "all" && tx.type !== filterType) return false;
        if (filterLocation !== "all") {
          const txLoc = tx.machine_id && validMachineIds.includes(tx.machine_id) ? tx.machine_id : fallbackMachineId;
          if (txLoc !== filterLocation) return false;
        }
        return true;
      })
      .sort((a, b) => compareByDate(a.date, b.date, dateSortOrder));
  }, [cementTransactions, filterType, filterLocation, validMachineIds, fallbackMachineId, dateSortOrder]);

  const pumiceTrucks = pumicePurchases.reduce(
    (acc, p) => acc + (Number(p.quantity_trucks) || 0),
    0
  );

  const aggregateTrucks = materialPurchases
    .filter((m) => m.material_name === "Aggregate")
    .reduce((acc, m) => acc + m.quantity, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Material Stock & Inventory"
        subtitle={`Real-time cement inventory balances across ${machines.map((m) => m.code).join(", ")} machine lines`}
        actions={
          <Button onClick={() => setPreStockModalOpen(true)} className="text-xs font-bold">
            + Add Cement Pre-Stock
          </Button>
        }
      />

      {/* Hero Cement Inventory Banner */}
      <div className="fiseha-card p-6 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Total Warehouse Cement
              </span>
              <Badge
                tone={
                  cementStatus === "normal"
                    ? "success"
                    : cementStatus === "low"
                    ? "warning"
                    : cementStatus === "critical"
                    ? "critical"
                    : "out"
                }
              >
                {cementStatus === "normal"
                  ? "Normal Yard Level"
                  : cementStatus === "low"
                  ? "Low Stock Alert"
                  : cementStatus === "critical"
                  ? "Critical Level"
                  : "Stock Depleted"}
              </Badge>
            </div>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="text-4xl font-black text-foreground tabular-nums">
                {formatNumber(cementStockBags)}
              </span>
              <span className="text-sm font-bold text-muted-foreground uppercase">Total Bags in Yard</span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Equivalent to <span className="font-bold text-foreground">{bagsToQuintal(cementStockBags)} Quintals</span> (Standard 50kg bags)
            </p>
          </div>

          {/* Threshold Specs */}
          <div className="flex gap-3 text-xs">
            <div className="fiseha-card p-3 bg-white/40 dark:bg-white/5 border border-white/20">
              <p className="text-muted-foreground font-semibold">Low Threshold</p>
              <p className="text-base font-black text-amber-600 mt-0.5">{company.cement_low_threshold} Bags</p>
            </div>
            <div className="fiseha-card p-3 bg-white/40 dark:bg-white/5 border border-white/20">
              <p className="text-muted-foreground font-semibold">Critical Level</p>
              <p className="text-base font-black text-red-600 mt-0.5">{company.cement_critical_threshold} Bags</p>
            </div>
          </div>
        </div>

        {/* Status bar */}
        <div className="mt-5 h-2.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              cementStatus === "out"
                ? "bg-red-600"
                : cementStatus === "critical"
                ? "bg-orange-500"
                : cementStatus === "low"
                ? "bg-amber-500"
                : "bg-emerald-500"
            }`}
            style={{ width: `${Math.min(100, (cementStockBags / 200) * 100)}%` }}
          />
        </div>
      </div>

      {/* Separate Cement Stock Cards Dynamically per Machine (M1, M2, M3 if added - NO Other) */}
      <div
        className={`grid grid-cols-1 gap-4 ${
          machines.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"
        }`}
      >
        {machines.map((m, idx) => {
          const machineBags = getCementStock(m.id);
          const isSelected = filterLocation === m.id;
          const colorStyle =
            idx === 0
              ? {
                  activeBorder: "border-blue-600 bg-blue-500/10",
                  hoverBorder: "border-transparent hover:border-blue-500/40",
                  titleText: "text-blue-600 dark:text-blue-400",
                  iconBox: "bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400",
                }
              : idx === 1
              ? {
                  activeBorder: "border-indigo-600 bg-indigo-500/10",
                  hoverBorder: "border-transparent hover:border-indigo-500/40",
                  titleText: "text-indigo-600 dark:text-indigo-400",
                  iconBox: "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400",
                }
              : {
                  activeBorder: "border-emerald-600 bg-emerald-500/10",
                  hoverBorder: "border-transparent hover:border-emerald-500/40",
                  titleText: "text-emerald-600 dark:text-emerald-400",
                  iconBox: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400",
                };

          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setFilterLocation(isSelected ? "all" : m.id)}
              className={`fiseha-card p-5 text-left transition cursor-pointer border-2 ${
                isSelected ? colorStyle.activeBorder : colorStyle.hoverBorder
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className={`text-[11px] font-black uppercase tracking-wider ${colorStyle.titleText}`}>
                    {m.code} Cement Stock
                  </p>
                  <p className="text-2xl font-black text-foreground mt-1 tabular-nums">
                    {formatNumber(machineBags)}{" "}
                    <span className="text-xs font-bold text-muted-foreground uppercase">Bags</span>
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                    {bagsToQuintal(machineBags)} Quintals • {m.name}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Other Raw Materials Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="fiseha-card p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-muted-foreground">Pumice Delivered</p>
            <p className="text-2xl font-black text-foreground mt-1">
              {formatNumber(pumiceTrucks)} {pumiceTrucks === 1 ? "Truck" : "Trucks"}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              From {pumicePurchases.length} pumice purchase {pumicePurchases.length === 1 ? "record" : "records"}
            </p>
          </div>
        </div>
        <div className="fiseha-card p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-muted-foreground">Crushed Sand / Aggregate</p>
            <p className="text-2xl font-black text-foreground mt-1">{aggregateTrucks} Trucks</p>
          </div>
        </div>
      </div>

      {/* Cement Movement Ledger */}
      <div className="fiseha-card overflow-hidden">
        <div className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-foreground">Cement Stock Ledger (In / Out)</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
              className="fiseha-input h-10 sm:h-8 text-sm sm:text-xs w-full sm:w-36 py-1"
            >
              <option value="all">All Machines</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} Stock
                </option>
              ))}
            </select>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="fiseha-input h-10 sm:h-8 text-sm sm:text-xs w-full sm:w-44 py-1"
            >
              <option value="all">All Movements</option>
              <option value="Purchase">Purchases (+In)</option>
              <option value="Production Usage">Production (-Out)</option>
              <option value="Other Usage">Other Usage (-Out)</option>
            </select>
            <select
              value={dateSortOrder}
              onChange={(e) => setDateSortOrder(e.target.value as DateSortOrder)}
              className="fiseha-input h-10 sm:h-8 text-sm sm:text-xs w-full sm:w-36 py-1"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-50/50 dark:bg-white/5 text-xs uppercase text-muted-foreground font-semibold">
                <th className="px-4 py-2.5 text-left">Date</th>
                <th className="px-4 py-2.5 text-left">Machine</th>
                <th className="px-4 py-2.5 text-left">Movement Type</th>
                <th className="px-4 py-2.5 text-left">Details / Reference</th>
                <th className="px-4 py-2.5 text-right">Bags Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredTxs.map((tx: CementTransaction) => {
                const isPositive = tx.quantity_bags > 0;
                const locLabel = getMachineLabel(tx.machine_id);
                return (
                  <tr key={tx.id} className="hover:bg-white/40 dark:hover:bg-white/5 transition">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">{formatDate(tx.date)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs">
                      <span
                        className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold ${
                          locLabel === "M1"
                            ? "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                            : locLabel === "M2"
                            ? "bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300"
                            : "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300"
                        }`}
                      >
                        {locLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded px-2.5 py-0.5 text-xs font-bold ${
                          isPositive
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                            : tx.type === "Production Usage"
                            ? "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                            : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {isPositive ? "(+In) " : "(-Out) "}
                        {tx.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground">{tx.notes || "-"}</td>
                    <td
                      className={`px-4 py-3 text-right font-black tabular-nums ${
                        isPositive ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {isPositive ? `+${tx.quantity_bags}` : tx.quantity_bags} Bags
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Cement Pre-Stock Modal */}
      {preStockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="glass-popup w-full max-w-md bg-white rounded p-6 border border-slate-400 space-y-4 text-foreground">
            <div className="flex items-center justify-between pb-3 border-b border-slate-300">
              <h3 className="text-base font-black text-foreground">Add Cement Pre-Stock (Opening)</h3>
              <button
                type="button"
                onClick={() => setPreStockModalOpen(false)}
                className="px-2 py-1 rounded border border-slate-300 text-xs font-bold text-foreground hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handlePreStockSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="fiseha-label">Cement Quantity (Bags)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={preStockBags}
                  onChange={(e) => setPreStockBags(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="e.g. 100"
                  className="fiseha-input"
                />
              </div>

              <div>
                <label className="fiseha-label">Machine Location *</label>
                <select
                  required
                  value={preStockMachineId}
                  onChange={(e) => setPreStockMachineId(e.target.value)}
                  className="fiseha-input font-bold"
                >
                  <option value="">-- Select Machine --</option>
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} - {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="fiseha-label">Date</label>
                <input
                  type="date"
                  required
                  value={preStockDate}
                  onChange={(e) => setPreStockDate(e.target.value)}
                  className="fiseha-input"
                />
              </div>

              <div>
                <label className="fiseha-label">Notes / Description</label>
                <textarea
                  rows={2}
                  value={preStockNotes}
                  onChange={(e) => setPreStockNotes(e.target.value)}
                  placeholder="Opening balance / leftover cement..."
                  className="fiseha-input w-full p-2.5 resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPreStockModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="bg-primary text-primary-foreground font-bold">
                  Save Pre-Stock
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
