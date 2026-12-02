import { formatCurrency, formatNumber } from "../../lib/format";

interface ChartDataPoint {
  date: string;
  label: string;
  blocks: number;
  revenue: number;
  expenses: number;
}

interface DashboardChartsProps {
  data: ChartDataPoint[];
}

export function DashboardCharts({ data }: DashboardChartsProps) {
  const totalBlocks = data.reduce((sum, d) => sum + (Number(d.blocks) || 0), 0);
  const totalRevenue = data.reduce((sum, d) => sum + (Number(d.revenue) || 0), 0);
  const totalExpenses = data.reduce((sum, d) => sum + (Number(d.expenses) || 0), 0);

  return (
    <div className="fiseha-card p-4">
      <div className="mb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-200 pb-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">Last 7 Days Summary</h3>
          <p className="text-[11px] text-muted-foreground">
            Daily blocks produced, sales revenue, and expenses (lightweight table view)
          </p>
        </div>
        <div className="text-xs font-bold text-slate-700">
          7-Day Blocks: {formatNumber(totalBlocks)}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 uppercase text-[11px]">
              <th className="px-3 py-2 text-left font-bold">Day</th>
              <th className="px-3 py-2 text-right font-bold">Blocks Produced</th>
              <th className="px-3 py-2 text-right font-bold">Revenue</th>
              <th className="px-3 py-2 text-right font-bold">Expenses</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {data.map((row) => (
              <tr key={row.date} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-semibold text-foreground">
                  {row.label} <span className="text-[11px] text-muted-foreground font-normal">({row.date})</span>
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold text-foreground">
                  {formatNumber(row.blocks)}
                </td>
                <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">
                  {formatCurrency(row.revenue)}
                </td>
                <td className="px-3 py-2 text-right font-mono font-semibold text-rose-700">
                  {formatCurrency(row.expenses)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold">
              <td className="px-3 py-2">7-Day Total</td>
              <td className="px-3 py-2 text-right font-mono">{formatNumber(totalBlocks)}</td>
              <td className="px-3 py-2 text-right font-mono text-emerald-700">{formatCurrency(totalRevenue)}</td>
              <td className="px-3 py-2 text-right font-mono text-rose-700">{formatCurrency(totalExpenses)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
