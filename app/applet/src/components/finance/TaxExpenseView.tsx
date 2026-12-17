import { useState, useMemo } from "react";
import { useData } from "../../context/DataContext";
import { useLanguage } from "../../context/LanguageContext";
import { formatCurrency, getSaleVatAmount, getSaleWhtAmount } from "../../lib/format";
import { ETHIOPIAN_MONTHS, toEthiopianDate, ethiopianToISODate, getDaysInEthiopianMonth } from "../../lib/ethiopianCalendar";
import { Button } from "../common/Button";

export function TaxExpenseView() {
  const { t, lang } = useLanguage();
  const { sales = [], materialPurchases = [], pumicePurchases = [], expenses = [], labourPayments = [] } = useData();

  const currentEc = toEthiopianDate(new Date());
  const [selectedEcYear, setSelectedEcYear] = useState<number>(currentEc.year);
  const [selectedEcMonth, setSelectedEcMonth] = useState<number>(currentEc.month);

  const monthRange = useMemo(() => {
    const lastDay = getDaysInEthiopianMonth(selectedEcYear, selectedEcMonth);
    const start = ethiopianToISODate(selectedEcYear, selectedEcMonth, 1);
    const end = ethiopianToISODate(selectedEcYear, selectedEcMonth, lastDay);
    const mInfo = ETHIOPIAN_MONTHS[selectedEcMonth - 1] || ETHIOPIAN_MONTHS[0];
    return {
      start,
      end,
      label: `${lang === "am" ? mInfo.nameAm : mInfo.nameEn} ${selectedEcYear} E.C. (${start} – ${end})`,
    };
  }, [selectedEcYear, selectedEcMonth, lang]);

  const taxData = useMemo(() => {
    const { start, end } = monthRange;
    const inRange = (d?: string) => {
      if (!d) return false;
      const clean = d.split("T")[0];
      return clean >= start && clean <= end;
    };

    const monthSales = sales.filter((s: { date?: string }) => inRange(s.date));
    let totalSalesGross = 0;
    let salesVat15 = 0;
    let salesDeductible3 = 0;

    monthSales.forEach((s: any) => {
      const gross = Number(s.total_price) || 0;
      totalSalesGross += gross;
      if (s.with_vat) {
        salesVat15 += getSaleVatAmount(s);
      }
      if (s.with_wht) {
        salesDeductible3 += getSaleWhtAmount(s);
      }
    });

    const monthPurchases = materialPurchases.filter((m: { date?: string }) => inRange(m.date));
    const monthPumice = pumicePurchases.filter((p: { date?: string }) => inRange(p.date));
    let purchaseItemsTotal = 0;
    monthPurchases.forEach((m: any) => {
      purchaseItemsTotal += Number(m.total_price) || 0;
    });
    monthPumice.forEach((p: any) => {
      purchaseItemsTotal += Number(p.total_price) || 0;
    });

    let pensionsTotal = 0;
    let payable3Total = 0;
    const monthLabour = labourPayments.filter((l: any) => inRange(l.week_start || l.date));
    monthLabour.forEach((l: any) => {
      if (l.items && l.items.length > 0) {
        l.items.forEach((item: any) => {
          const typeLower = (item.type || "").toLowerCase();
          const total = Number(item.total) || (Number(item.quantity) || 0) * (Number(item.rate) || 0);
          if (typeLower.includes("pension") || typeLower.includes("пенсион")) {
            pensionsTotal += total;
          } else if (typeLower.includes("payable") || typeLower.includes("3%")) {
            payable3Total += total;
          }
        });
      }
    });

    const monthExpenses = expenses.filter((e: { date?: string }) => inRange(e.date));
    monthExpenses.forEach((e: any) => {
      const typeLower = (e.expense_type || "").toLowerCase();
      const titleLower = (e.title || "").toLowerCase();
      const price = Number(e.price) || 0;
      if (typeLower.includes("pension") || titleLower.includes("pension")) {
        pensionsTotal += price;
      } else if (typeLower.includes("payable") || typeLower.includes("3% tax") || titleLower.includes("3% payable")) {
        payable3Total += price;
      }
    });

    const totalTaxExpenseAmount = salesVat15 + salesDeductible3 + pensionsTotal + payable3Total + purchaseItemsTotal;

    return {
      totalSalesGross,
      salesVat15,
      salesDeductible3,
      pensionsTotal,
      payable3Total,
      purchaseItemsTotal,
      totalTaxExpenseAmount,
      salesCount: monthSales.length,
      purchaseCount: monthPurchases.length + monthPumice.length,
    };
  }, [monthRange, sales, materialPurchases, pumicePurchases, expenses, labourPayments]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4 print:space-y-2 printable-document">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded border border-slate-300 print:hidden">
        <div>
          <h2 className="text-base sm:text-lg font-black uppercase text-slate-900">
            {t("Tax in Expense Report (Monthly)", "የግብር እና ታክስ ወጪ ሪፖርት (በወር)")}
          </h2>
          <p className="text-xs text-slate-600">
            {t(
              "Monthly tax obligations, 15% VAT, 3% deductible WHT, pensions, 3% payable tax, and material purchases.",
              "ወርሃዊ የግብር ግዴታዎች፣ 15% ተእታ (VAT)፣ 3% ተቀናሽ (WHT)፣ የፔንሽን አስተዋጽኦ፣ 3% ከፍያ ግብር እና የጥሬ ዕቃ ግዢዎች።"
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedEcMonth}
            onChange={(e) => setSelectedEcMonth(Number(e.target.value))}
            className="fiseha-input h-9 text-xs w-36 font-bold"
          >
            {ETHIOPIAN_MONTHS.map((m: { nameAm: string; nameEn: string }, idx: number) => (
              <option key={idx + 1} value={idx + 1}>
                {lang === "am" ? m.nameAm : m.nameEn}
              </option>
            ))}
          </select>
          <select
            value={selectedEcYear}
            onChange={(e) => setSelectedEcYear(Number(e.target.value))}
            className="fiseha-input h-9 text-xs w-28 font-bold"
          >
            {[selectedEcYear - 2, selectedEcYear - 1, selectedEcYear, selectedEcYear + 1].map((yr: number) => (
              <option key={yr} value={yr}>
                {yr} E.C.
              </option>
            ))}
          </select>
          <Button onClick={handlePrint} variant="outline" className="h-9 text-xs font-bold">
            {t("Print / PDF", "አትም / ፒዲኤፍ")}
          </Button>
        </div>
      </div>

      {/* Report Sheet */}
      <div className="fiseha-card p-5 sm:p-6 bg-white border border-slate-900 space-y-5 print:border-none print:p-0">
        <div className="border-b-2 border-slate-900 pb-3 text-center space-y-1">
          <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight font-serif text-slate-950">
            {t("FISEHA BIRHANE HCB FACTORY", "ፊሰሃ ብርሃኔ የኮንክሪት ብሎክ ፋብሪካ")}
          </h1>
          <p className="text-sm font-bold uppercase tracking-wide text-slate-800">
            {t("Monthly Tax & Expense Breakdown", "ወርሃዊ የግብር እና ወጪ ማጠቃለያ ሪፖርት")}
          </p>
          <p className="text-xs font-mono font-bold text-slate-700">{monthRange.label}</p>
        </div>

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:grid-cols-3">
          <div className="p-3.5 rounded border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-bold uppercase text-slate-600">
              {t("Total Tax & Expense Sum", "አጠቃላይ የግብር እና ወጪ ድምር")}
            </span>
            <p className="text-xl font-mono font-black text-slate-950 mt-1">
              {formatCurrency(taxData.totalTaxExpenseAmount)}
            </p>
            <span className="text-[10px] text-slate-500">{t("Combined monthly tax/purchase obligations", "የወሩ አጠቃላይ ግብር እና ግዢዎች")}</span>
          </div>

          <div className="p-3.5 rounded border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-bold uppercase text-slate-600">
              {t("Total Sales Gross", "አጠቃላይ የሽያጭ መጠን")}
            </span>
            <p className="text-xl font-mono font-black text-slate-900 mt-1">
              {formatCurrency(taxData.totalSalesGross)}
            </p>
            <span className="text-[10px] text-slate-500">{taxData.salesCount} {t("invoices recorded", "ደረሰኞች ተመዝግበዋል")}</span>
          </div>

          <div className="p-3.5 rounded border border-slate-300 bg-slate-50">
            <span className="text-[10px] font-bold uppercase text-slate-600">
              {t("Material Purchases", "የጥሬ ዕቃ ግዢዎች")}
            </span>
            <p className="text-xl font-mono font-black text-slate-900 mt-1">
              {formatCurrency(taxData.purchaseItemsTotal)}
            </p>
            <span className="text-[10px] text-slate-500">{taxData.purchaseCount} {t("deliveries", "ማድረሻዎች")}</span>
          </div>
        </div>

        {/* Detailed Tax Itemization Table */}
        <div className="overflow-x-auto border border-slate-900 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 border-b border-slate-900 uppercase font-black tracking-wider text-[10px] text-slate-800">
              <tr>
                <th className="p-2.5 border-r border-slate-300">{t("Tax & Expense Component", "የግብር እና ወጪ ዓይነት")}</th>
                <th className="p-2.5 border-r border-slate-300">{t("Basis / Description", "መግለጫ / መሰረት")}</th>
                <th className="p-2.5 text-right">{t("Amount (ETB)", "መጠን (ብር)")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 font-medium">
              <tr className="hover:bg-slate-50">
                <td className="p-2.5 font-bold border-r border-slate-300">
                  {t("Sales 15% VAT Included", "የሽያጭ 15% ተእታ (VAT)")}
                </td>
                <td className="p-2.5 border-r border-slate-300 text-slate-600">
                  {t("Calculated from VAT-registered sales in month", "በወሩ ውስጥ ከተመዘገቡ የVAT ሽያጮች የተሰላ")}
                </td>
                <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                  {formatCurrency(taxData.salesVat15)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-2.5 font-bold border-r border-slate-300">
                  {t("3% Deductible WHT", "3% ተቀናሽ ግብር (WHT)")}
                </td>
                <td className="p-2.5 border-r border-slate-300 text-slate-600">
                  {t("Deductible withholding tax on eligible sales", "በብቁ ሽያጮች ላይ የሚቀነስ የውዝፍ ግብር")}
                </td>
                <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                  {formatCurrency(taxData.salesDeductible3)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-2.5 font-bold border-r border-slate-300">
                  {t("Pensions Contribution", "የፔንሽን አስተዋጽኦ (Pensions)")}
                </td>
                <td className="p-2.5 border-r border-slate-300 text-slate-600">
                  {t("Staff pension fund contributions recorded in month", "በወሩ የተመዘገቡ የሰራተኞች የፔንሽን አስተዋጽኦዎች")}
                </td>
                <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                  {formatCurrency(taxData.pensionsTotal)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-2.5 font-bold border-r border-slate-300">
                  {t("3% Payable Tax", "3% ሊከፈል የሚገባው ግብር (3% Payable)")}
                </td>
                <td className="p-2.5 border-r border-slate-300 text-slate-600">
                  {t("Withholding or payable tax liabilities", "ሊከፈሉ የሚገቡ የግብር ግዴታዎች")}
                </td>
                <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                  {formatCurrency(taxData.payable3Total)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="p-2.5 font-bold border-r border-slate-300">
                  {t("Material Purchase Items", "የጥሬ ዕቃ ግዢዎች (Purchase Items)")}
                </td>
                <td className="p-2.5 border-r border-slate-300 text-slate-600">
                  {t("Total material and pumice purchase deliveries in month", "በወሩ ውስጥ የገቡ አጠቃላይ የጥሬ ዕቃ እና ፑምሚስ ግዢዎች")}
                </td>
                <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                  {formatCurrency(taxData.purchaseItemsTotal)}
                </td>
              </tr>
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-900 font-black">
              <tr>
                <td colSpan={2} className="p-3 text-slate-950 uppercase">
                  {t("TOTAL TAX IN EXPENSE", "አጠቃላይ በወጪ ውስጥ ያለ ግብር እና ግዢ ድምር")}
                </td>
                <td className="p-3 text-right font-mono text-sm text-slate-950">
                  {formatCurrency(taxData.totalTaxExpenseAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
