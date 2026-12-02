import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useData } from "../../context/DataContext";
import { formatCurrency, formatNumber, formatDateWithDay, formatGregorianDateWithDay } from "../../lib/format";
import { amountInEnglishWords } from "../../lib/amountInWords";
import { normalizeLegacyHcbDescription, getCompanyPrintDetails } from "../../lib/constants";

export interface DeliveryInvoiceLineItem {
  hcbTypeCode?: string;
  hcbTypeName?: string;
  hcbDescription?: string;
  machineCode?: string;
  quantity: number;
  unitPrice?: number;
  totalPrice?: number;
}

export interface DeliveryInvoiceTypeProgress {
  hcbTypeCode: string;
  dispatchedQty: number;
  orderTotalQty: number;
  remainingQty: number;
}

export interface DeliveryInvoiceData {
  invoiceNo?: string;
  fsNo?: string;
  orderNumber?: string;
  tripNumber?: number;
  date: string;
  customerName: string;
  customerPhone?: string;
  customerTin?: string;
  deliveryLocation?: string;
  hcbTypeCode?: string;
  hcbTypeName?: string;
  hcbDescription?: string;
  quantity: number;
  unitPrice?: number;
  totalPrice?: number;
  items?: DeliveryInvoiceLineItem[];
  remainingQty?: number;
  orderTotalQty?: number;
  orderProgressByType?: DeliveryInvoiceTypeProgress[];
  truckPlate?: string;
  driverName?: string;
  dispatcherName?: string;
  loadedFrom?: string;
  notes?: string;
}

interface DeliveryInvoiceModalProps {
  data: DeliveryInvoiceData;
  onClose: () => void;
}

const THREE_COPY_LABELS = [
  "ORIGINAL — CUSTOMER COPY",
  "1ST COPY — ACCOUNTS COPY",
  "2ND COPY — PAD",
] as const;

const TWO_COPY_LABELS = [
  "ORIGINAL — CUSTOMER COPY",
  "1ST COPY — PAD",
] as const;

function formatProductDescription(code?: string, desc?: string): string {
  const resolvedDesc = normalizeLegacyHcbDescription(code, desc);
  const codeUpper = (code || "").toUpperCase();
  const isHcb24 = resolvedDesc.toUpperCase().includes("HCB 24") || codeUpper.includes("24");
  return isHcb24
    ? resolvedDesc || "HCB 24 CM"
    : `${code || "Standard HCB"}${resolvedDesc ? ` (${resolvedDesc})` : ""}`;
}

export function DeliveryInvoiceModal({ data, onClose }: DeliveryInvoiceModalProps) {
  const { company } = useData();
  const [printMode, setPrintMode] = useState<"three" | "two" | "single">("three");

  // Isolate printable modal during window.print()
  useEffect(() => {
    document.body.classList.add("modal-print-active");
    return () => {
      document.body.classList.remove("modal-print-active");
    };
  }, []);

  const lineItems: DeliveryInvoiceLineItem[] =
    data.items && data.items.length > 0
      ? data.items
      : [
          {
            hcbTypeCode: data.hcbTypeCode,
            hcbTypeName: data.hcbTypeName,
            hcbDescription: data.hcbDescription,
            quantity: data.quantity,
            unitPrice: data.unitPrice,
            totalPrice: data.totalPrice ?? data.quantity * (data.unitPrice ?? 0),
          },
        ];

  const totalQty =
    lineItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0) || data.quantity;
  const totalAmount =
    data.totalPrice ??
    lineItems.reduce(
      (sum, item) => sum + (item.totalPrice ?? (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0)),
      0
    );
  const copiesToRender: readonly string[] =
    printMode === "three"
      ? THREE_COPY_LABELS
      : printMode === "two"
      ? TWO_COPY_LABELS
      : ["ORIGINAL — CUSTOMER COPY"];

  const distributionNote =
    printMode === "three"
      ? "Original to Customer, 1st Copy to Accounts, 2nd Copy to Pad"
      : printMode === "two"
      ? "Original to Customer, 1st Copy to Pad"
      : "Original to Customer";

  const {
    name: companyName,
    phone: companyPhone,
    address: companyAddress,
    tin: companyTin,
  } = getCompanyPrintDetails(company);

  const derivedLoadedFrom = (() => {
    if (data.loadedFrom?.trim()) return data.loadedFrom.trim();
    const machineGroups = new Map<string, string[]>();
    lineItems.forEach((item) => {
      const code = item.machineCode?.trim();
      if (!code) return;
      const itemLabel = item.hcbTypeCode || "HCB";
      const list = machineGroups.get(code) || [];
      list.push(`${itemLabel}: ${formatNumber(item.quantity)}`);
      machineGroups.set(code, list);
    });
    if (machineGroups.size === 0) return "";
    if (machineGroups.size === 1) {
      return Array.from(machineGroups.keys())[0];
    }
    return Array.from(machineGroups.entries())
      .map(([mCode, details]) => `${mCode} (${details.join(", ")})`)
      .join(" · ");
  })();

  const renderInvoiceSheet = (copyLabel: string, index: number, totalCopies: number) => {
    const isLastCopy = index === totalCopies - 1;
    const showLoadedFrom = printMode === "single" || copyLabel.toUpperCase().includes("PAD");

    return (
      <div
        key={`${copyLabel}-${index}`}
        id={index === 0 ? "printable-document-sheet" : undefined}
        className={`printable-document-copy p-5 sm:p-6 bg-white text-slate-950 space-y-4 shadow-none ${
          !isLastCopy ? "printable-copy-break" : ""
        }`}
      >
        {/* Header: Centered Company Name, Phone & Address, TIN (Larger Print Typography, No Background Graphics) */}
        <div className="border-b-2 border-slate-900 pb-3 space-y-2.5">
          <div className="text-center space-y-1">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-950 uppercase tracking-tight font-serif">
              {companyName}
            </h1>
            <p className="text-sm sm:text-base text-slate-900 font-sans font-bold">
              Tel: {companyPhone} · {companyAddress}
            </p>
            {companyTin && (
              <p className="text-sm sm:text-base text-slate-950 font-mono font-black tracking-wide">
                TIN: {companyTin}
              </p>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-4 pt-2 border-t border-slate-400">
            <h2 className="text-sm sm:text-base font-black text-slate-950 font-sans tracking-wider uppercase">
              DELIVERY INVOICE
            </h2>
            <div className="text-right">
              <p className="text-xl sm:text-2xl font-black text-slate-950 font-mono tracking-tight leading-none">
                #{data.invoiceNo || "DEL-INV"}
              </p>
              {data.tripNumber && (
                <p className="text-xs text-slate-800 font-bold mt-1">
                  Trip #{data.tripNumber}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Document Info Grid */}
        <div className="grid grid-cols-2 gap-4 text-xs border-b border-slate-400 pb-3">
          <div className="space-y-1">
            <span className="text-[11px] uppercase font-bold text-slate-700 block">Deliver To / Customer:</span>
            <p className="text-base font-black text-slate-950">{data.customerName}</p>
            {data.customerPhone && (
              <p className="text-xs sm:text-sm text-slate-900 font-bold font-mono">Tel: {data.customerPhone}</p>
            )}
            {data.customerTin && (
              <p className="text-xs sm:text-sm text-slate-900 font-bold font-mono">TIN: {data.customerTin}</p>
            )}
            {data.deliveryLocation?.trim() && (
              <div className="pt-0.5">
                <span className="text-[11px] uppercase font-bold text-slate-700 block">Delivery Site / Address:</span>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  {data.deliveryLocation.trim()}
                </p>
              </div>
            )}
          </div>

          <div className="text-right space-y-1.5">
            <div>
              <span className="text-[11px] uppercase font-bold text-slate-700 block">Dispatch Date:</span>
              <p className="text-xs sm:text-sm font-bold text-slate-950">{formatGregorianDateWithDay(data.date)}</p>
              <p className="text-xs text-slate-800 font-semibold">EC: {formatDateWithDay(data.date)}</p>
            </div>
            {data.orderNumber && (
              <div className="mt-1">
                <span className="text-[11px] uppercase font-bold text-slate-700 block">Contract / Order Ref:</span>
                <p className="text-xs sm:text-sm font-mono font-bold text-slate-950">{data.orderNumber}</p>
              </div>
            )}
            {data.fsNo?.trim() && (
              <div className="mt-1">
                <span className="text-[11px] uppercase font-bold text-slate-700 block">Commercial Invoice (FS No #):</span>
                <p className="text-xs sm:text-sm font-mono font-bold text-slate-950">{data.fsNo.trim()}</p>
              </div>
            )}
          </div>
        </div>

        {/* Itemized Delivery Table (No Background Shading) */}
        <div className="space-y-2">
          <table className="w-full text-xs text-left border border-slate-900">
            <thead className="bg-white text-slate-950 font-black border-b-2 border-slate-900 uppercase text-[11px]">
              <tr>
                <th className="py-2 px-3 border-r border-slate-300">Item #</th>
                <th className="py-2 px-3 border-r border-slate-300">Product Description</th>
                <th className="py-2 px-3 text-right border-r border-slate-300">Dispatched Qty</th>
                <th className="py-2 px-3 text-right border-r border-slate-300">Unit Price</th>
                <th className="py-2 px-3 text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {lineItems.map((item, rowIdx) => {
                const lineDesc = formatProductDescription(item.hcbTypeCode, item.hcbDescription);
                const lineAmount =
                  item.totalPrice ?? (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
                return (
                  <tr key={`${item.hcbTypeCode || "item"}-${rowIdx}`}>
                    <td className="py-2 px-3 font-bold font-mono border-r border-slate-300">{rowIdx + 1}</td>
                    <td className="py-2 px-3 border-r border-slate-300">
                      <div className="font-bold text-slate-950">{lineDesc}</div>
                      {item.hcbTypeName && item.hcbTypeName !== item.hcbTypeCode && (
                        <div className="text-[11px] text-slate-700">{item.hcbTypeName}</div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-black tabular-nums text-slate-950 border-r border-slate-300">
                      {formatNumber(item.quantity)} blocks
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-900 font-semibold border-r border-slate-300">
                      {item.unitPrice ? formatCurrency(item.unitPrice) : "—"}
                    </td>
                    <td className="py-2 px-3 text-right font-black tabular-nums text-slate-950">
                      {lineAmount ? formatCurrency(lineAmount) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-white font-bold border-t-2 border-slate-900">
                <td colSpan={2} className="py-2 px-3 text-slate-900 uppercase text-[11px] border-r border-slate-300">
                  Total Dispatched Load ({lineItems.length} {lineItems.length === 1 ? "Item" : "Items"})
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-slate-950 font-black border-r border-slate-300">
                  {formatNumber(totalQty)} blocks
                </td>
                <td className="py-2 px-3 text-right text-slate-900 text-[11px] uppercase border-r border-slate-300">
                  Total:
                </td>
                <td className="py-2 px-3 text-right tabular-nums text-slate-950 font-black text-sm">
                  {totalAmount ? formatCurrency(totalAmount) : "—"}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Amount in Words */}
          <div className="px-3 py-2 border border-slate-900 bg-white text-xs flex flex-wrap items-baseline gap-1.5">
            <span className="text-[11px] uppercase font-bold text-slate-800">Amount in Words:</span>
            <span className="font-bold text-slate-950">
              {totalAmount > 0 ? amountInEnglishWords(totalAmount) : "—"}
            </span>
          </div>
        </div>

        {/* Order Progress Note if Applicable (Per HCB Block Type) */}
        {data.orderProgressByType && data.orderProgressByType.length > 0 ? (
          <div className="p-2.5 border border-slate-900 bg-white text-xs space-y-1.5">
            <span className="font-semibold text-slate-800 block">Contract Order Progress:</span>
            <div className="space-y-1">
              {data.orderProgressByType.map((prog, progIdx) => (
                <div
                  key={`${prog.hcbTypeCode}-${progIdx}`}
                  className="flex flex-wrap items-center justify-between gap-2 font-mono font-bold text-slate-950"
                >
                  <span>{prog.hcbTypeCode}</span>
                  <span>
                    {formatNumber(prog.dispatchedQty)} of {formatNumber(prog.orderTotalQty)} blocks {prog.hcbTypeCode}{" "}
                    {prog.remainingQty > 0 ? (
                      <span className="text-slate-700 font-normal">
                        ({formatNumber(prog.remainingQty)} blocks remaining)
                      </span>
                    ) : (
                      <span className="text-slate-950 font-bold">(Completed)</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          data.remainingQty !== undefined &&
          data.orderTotalQty !== undefined && (
            <div className="p-2.5 border border-slate-900 bg-white text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">Contract Order Progress:</span>
              <span className="font-mono font-bold text-slate-950">
                {formatNumber(Math.max(0, data.orderTotalQty - data.remainingQty))} of{" "}
                {formatNumber(data.orderTotalQty)} blocks
                {data.hcbTypeCode ? ` ${data.hcbTypeCode}` : ""}
                {data.remainingQty > 0 ? (
                  <span className="text-slate-700 ml-1.5 font-normal">
                    ({formatNumber(data.remainingQty)} blocks remaining)
                  </span>
                ) : (
                  <span className="text-slate-950 ml-1.5 font-bold">(Completed)</span>
                )}
              </span>
            </div>
          )
        )}

        {/* Transport & Haulage Logistics (No Background Shading) */}
        <div className="p-3 border border-slate-900 bg-white text-xs space-y-1.5">
          <span className="text-[11px] uppercase font-bold text-slate-700 block">
            Transport &amp; Dispatch Logistics
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <span className="text-[11px] text-slate-700 block">Truck License Plate:</span>
              <span className="font-mono font-bold text-slate-950">
                {data.truckPlate || "—"}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-700 block">Driver / Transporter:</span>
              <span className="font-semibold text-slate-950">
                {data.driverName || "—"}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-700 block">Plant Gate Dispatcher:</span>
              <span className="font-semibold text-slate-950">
                {data.dispatcherName || "Rozi"}
              </span>
            </div>
          </div>
          {(() => {
            const isDispatchInvoice = Boolean(data.orderNumber || data.tripNumber);
            const dispatchPrefix = isDispatchInvoice
              ? `Trip #${data.tripNumber || 1}${data.orderNumber ? ` for order ${data.orderNumber}` : ""}`
              : "";
            const rawNotes = (data.notes || "").trim();
            const cleanedExtraNotes = isDispatchInvoice
              ? rawNotes
                  .replace(/^Trip\s*#\d+\s+for\s+Order\s+[^\s.]+\.?\s*(?:Truck:\s*[^.]*\.\s*Driver:\s*[^.]*\.\s*)?/i, "")
                  .trim()
              : rawNotes;

            if (!dispatchPrefix && !cleanedExtraNotes) return null;

            return (
              <div className="pt-1 border-t border-slate-300 text-xs text-slate-800">
                <span className="font-bold text-slate-950">Trip Note: </span>
                {dispatchPrefix && (
                  <span className="font-semibold text-slate-950">{dispatchPrefix}</span>
                )}
                {cleanedExtraNotes && (
                  <span>{dispatchPrefix ? ` — ${cleanedExtraNotes}` : cleanedExtraNotes}</span>
                )}
              </div>
            );
          })()}
          {showLoadedFrom && (
            <div className="pt-1 border-t border-slate-300 text-xs text-slate-900">
              <span className="font-bold text-slate-950">Loaded From: </span>
              <span className="font-mono font-bold text-slate-950">
                {derivedLoadedFrom || "M1, M2 (________)"}
              </span>
            </div>
          )}
        </div>

        {/* Signatures Section: Factory Dispatcher, Transporter/Driver, Site Delivery Receiver */}
        <div className="pt-5 border-t border-slate-400 grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-5 text-[11px] text-slate-800 font-sans">
          <div>
            <p className="font-bold text-slate-950 uppercase">Dispatched By ({companyName})</p>
            <div className="h-10 border-b border-dashed border-slate-600 w-full mt-2" />
            <p className="text-[10px] text-slate-700 mt-1">Signature &amp; Date</p>
          </div>
          <div>
            <p className="font-bold text-slate-950 uppercase">Transporter / Driver</p>
            <div className="h-10 border-b border-dashed border-slate-600 w-full mt-2" />
            <p className="text-[10px] text-slate-700 mt-1">Signature &amp; Date</p>
          </div>
          <div>
            <p className="font-bold text-slate-950 uppercase">Site Delivery Receiver</p>
            <div className="h-5 border-b border-dashed border-slate-600 w-full mt-1" />
            <p className="text-[10px] text-slate-700 mt-0.5">Receiver Name</p>
            <div className="h-5 border-b border-dashed border-slate-600 w-full mt-1.5" />
            <p className="text-[10px] text-slate-700 mt-0.5">Signature &amp; Date</p>
          </div>
        </div>

        {/* Bottom Copy Name & Distribution Footer (Outlined label, no background fill) */}
        <div className="pt-2.5 border-t border-slate-400 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <p className="text-slate-800 font-semibold">
            <span className="font-bold text-slate-950">Dist:</span> {distributionNote}
          </p>
          <span className="px-2.5 py-0.5 border-2 border-slate-900 bg-white text-slate-950 font-black uppercase tracking-wider shrink-0">
            {copyLabel}
          </span>
        </div>
      </div>
    );
  };

  const modalContent = (
    <div className="print-modal-backdrop fixed inset-0 z-[9999] overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/60 print:bg-white print:p-0">
      <div className="print-modal-content glass-popup w-full max-w-2xl my-auto max-h-[92vh] flex flex-col bg-slate-100 text-slate-900 rounded border border-slate-400 overflow-hidden print:bg-white print:max-h-none print:border-none print:shadow-none print:w-full">
        {/* Modal Controls Bar (Hidden during Print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-300 bg-white shrink-0 print:hidden no-print">
          <div>
            <h3 className="text-sm font-black uppercase text-slate-900 tracking-tight">
              Delivery Invoice &amp; Gate Pass
            </h3>
            <p className="text-xs text-slate-600">
              {printMode === "three"
                ? "3 copies ready for printing (Original to Customer, 1st Copy to Accounts & 2nd Copy to Pad)"
                : printMode === "two"
                ? "2 copies ready for printing (Original to Customer & Copy to Pad)"
                : "1 copy ready for printing (Original to Customer)"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded border border-slate-300 bg-white overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setPrintMode("three")}
                className={`px-2.5 py-1.5 cursor-pointer transition ${
                  printMode === "three"
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                3 Copies
              </button>
              <button
                type="button"
                onClick={() => setPrintMode("two")}
                className={`px-2.5 py-1.5 cursor-pointer transition border-l border-slate-300 ${
                  printMode === "two"
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
                title="2 Copies (Customer & Pad)"
              >
                2 Copies (Customer &amp; Pad)
              </button>
              <button
                type="button"
                onClick={() => setPrintMode("single")}
                className={`px-2.5 py-1.5 cursor-pointer transition border-l border-slate-300 ${
                  printMode === "single"
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                1 Copy
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold transition cursor-pointer"
            >
              {printMode === "three"
                ? "Print 3 Copies"
                : printMode === "two"
                ? "Print 2 Copies"
                : "Print Delivery Invoice"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Printable Document Sheets */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6 print:p-0 print:space-y-0 print:overflow-visible">
          {copiesToRender.map((label, idx) => renderInvoiceSheet(label, idx, copiesToRender.length))}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
