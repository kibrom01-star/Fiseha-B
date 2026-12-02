import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useData } from "../../context/DataContext";
import type { ProformaInvoice } from "../../types";
import {
  formatCurrency,
  formatNumber,
  formatDateWithDay,
  formatGregorianDateWithDay,
  copyReceiptText,
} from "../../lib/format";
import { normalizeLegacyHcbDescription, getCompanyPrintDetails } from "../../lib/constants";

interface ProformaInvoiceModalProps {
  data: ProformaInvoice;
  onClose: () => void;
}

export function ProformaInvoiceModal({ data, onClose }: ProformaInvoiceModalProps) {
  const { company } = useData();
  const {
    name: companyName,
    phone: companyPhone,
    address: companyAddress,
    tin: companyTin,
  } = getCompanyPrintDetails(company);

  useEffect(() => {
    document.body.classList.add("modal-print-active");
    return () => {
      document.body.classList.remove("modal-print-active");
    };
  }, []);

  const transportText =
    data.transport_terms === "included"
      ? "Quoted prices include transportation costs."
      : data.transport_terms === "excluded"
      ? "Quoted prices exclude transportation costs."
      : null;

  const handleCopyText = () => {
    const lines = [
      `${companyName.toUpperCase()} — PROFORMA INVOICE #${data.proforma_no}`,
      `Tel: ${companyPhone} · ${companyAddress}`,
      companyTin ? `TIN: ${companyTin}` : null,
      `Date: ${formatGregorianDateWithDay(data.date)} (EC: ${formatDateWithDay(data.date)})`,
      data.valid_until
        ? `Valid Until: ${formatGregorianDateWithDay(data.valid_until)} (EC: ${formatDateWithDay(data.valid_until)})`
        : null,
      `Customer: ${data.customer_name}${data.customer_phone ? ` (${data.customer_phone})` : ""}`,
      data.customer_tin ? `TIN: ${data.customer_tin}` : null,
      data.delivery_location ? `Delivery Site: ${data.delivery_location}` : null,
      `----------------------------------------`,
      ...data.items.map((item, idx) => {
        const normalized = normalizeLegacyHcbDescription(undefined, item.description);
        const displayDesc =
          normalized !== item.description.trim() && /^(10×20×40|15×20×40|20×20×40|HCB 24 CM)$/i.test(normalized)
            ? normalized.toUpperCase().includes("HCB 24")
              ? normalized
              : `HCB ${normalized.slice(0, 2)} (${normalized})`
            : item.description;
        return `${idx + 1}. ${displayDesc} | Qty: ${formatNumber(item.quantity)} ${item.unit} | Unit: ${formatCurrency(item.unit_price)} | VAT 15%: ${formatCurrency(item.vat_amount)} | Total Inc. VAT: ${formatCurrency(item.total_inc_vat)}`;
      }),
      `----------------------------------------`,
      `Subtotal (Before VAT): ${formatCurrency(data.subtotal_excl_vat)}`,
      `VAT (15%): ${formatCurrency(data.total_vat_15)}`,
      `Total Amount (Incl. 15% VAT): ${formatCurrency(data.grand_total_inc_vat)}`,
      transportText ? `Transport Terms: ${transportText}` : null,
      data.payment_method ? `Payment Method: ${data.payment_method}` : null,
      data.account_number ? `Account Number: ${data.account_number}` : null,
      data.payment_terms ? `Payment Terms: ${data.payment_terms}` : null,
      data.notes ? `Notes: ${data.notes}` : null,
      `Tel: ${companyPhone}`,
    ]
      .filter(Boolean)
      .join("\n");
    copyReceiptText(lines);
  };

  const modalContent = (
    <div className="print-modal-backdrop fixed inset-0 z-[9999] overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/60 print:bg-white print:p-0">
      <div className="print-modal-content glass-popup w-full max-w-3xl my-auto max-h-[92vh] flex flex-col bg-white text-slate-900 rounded border border-slate-400 overflow-hidden print:max-h-none print:border-none print:shadow-none print:w-full">
        {/* Controls Bar (Hidden during print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-300 bg-slate-100 shrink-0 print:hidden no-print">
          <div>
            <h3 className="text-sm font-black uppercase text-slate-900 tracking-tight">
              Proforma Invoice / Customer Offer
            </h3>
            <p className="text-xs text-slate-600">
              Formal quotation with Unit Price, 15% VAT, and Total Including VAT
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyText}
              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-200 cursor-pointer"
            >
              Copy Offer
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold transition cursor-pointer"
            >
              Print Proforma Invoice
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

        {/* Printable Document Sheet */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 print:p-4 print:overflow-visible">
          <div
            id="printable-document-sheet"
            className="printable-document p-6 bg-white text-slate-900 space-y-4 print:m-0 print:p-0 shadow-none"
          >
            {/* Header: Centered Company Name, Phone & Address, TIN (Larger Print Fonts, No Background Graphics) */}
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
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 font-sans block">
                    PRICE QUOTATION / OFFER
                  </span>
                  <h2 className="text-sm sm:text-base font-black text-slate-950 font-sans tracking-wider uppercase">
                    PROFORMA INVOICE
                  </h2>
                </div>
                <p className="text-xl sm:text-2xl font-black text-slate-950 font-mono tracking-tight leading-none">
                  #{data.proforma_no}
                </p>
              </div>
            </div>

            {/* Customer & Date Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-b border-slate-400 pb-3">
              <div className="space-y-1">
                <span className="text-[11px] uppercase font-bold text-slate-700 block">
                  Offer To / Customer:
                </span>
                <p className="text-base font-black text-slate-950">{data.customer_name}</p>
                {data.customer_phone && (
                  <p className="text-xs sm:text-sm text-slate-900 font-bold font-mono">
                    Tel: {data.customer_phone}
                  </p>
                )}
                {data.customer_tin && (
                  <p className="text-xs sm:text-sm text-slate-900 font-bold font-mono">
                    TIN: {data.customer_tin}
                  </p>
                )}
                {data.delivery_location && (
                  <p className="text-xs sm:text-sm text-slate-900 font-semibold pt-0.5">
                    <span className="font-bold">Delivery Site:</span> {data.delivery_location}
                  </p>
                )}
              </div>

              <div className="sm:text-right space-y-1.5">
                <div>
                  <span className="text-[11px] uppercase font-bold text-slate-700 block">
                    Proforma Date:
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-slate-950">{formatGregorianDateWithDay(data.date)}</p>
                  <p className="text-xs text-slate-800 font-semibold">EC: {formatDateWithDay(data.date)}</p>
                </div>
                {data.valid_until && (
                  <div>
                    <span className="text-[11px] uppercase font-bold text-slate-700 block">
                      Offer Valid Until:
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-slate-950">
                      {formatGregorianDateWithDay(data.valid_until)}
                      {data.validity_days ? ` (${data.validity_days} days)` : ""}
                    </p>
                    <p className="text-xs text-slate-800 font-semibold">
                      EC: {formatDateWithDay(data.valid_until)}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Line Items Table: Description, Qty, Unit Price, VAT 15%, Total Inc. VAT + At least 2 empty rows */}
            <div>
              <table className="w-full text-xs text-left border border-slate-900">
                <thead className="bg-white text-slate-950 font-black border-b-2 border-slate-900 uppercase text-[11px]">
                  <tr>
                    <th className="py-2 px-2.5 border-r border-slate-300">#</th>
                    <th className="py-2 px-2.5 border-r border-slate-300">Description</th>
                    <th className="py-2 px-2.5 text-center border-r border-slate-300">Unit</th>
                    <th className="py-2 px-2.5 text-right border-r border-slate-300">Qty</th>
                    <th className="py-2 px-2.5 text-right border-r border-slate-300">Unit Price</th>
                    <th className="py-2 px-2.5 text-right border-r border-slate-300">VAT (15%)</th>
                    <th className="py-2 px-2.5 text-right">Total (Inc. VAT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {data.items.map((item, idx) => {
                    const normalized = normalizeLegacyHcbDescription(undefined, item.description);
                    const displayDesc =
                      normalized !== item.description.trim() &&
                      /^(10×20×40|15×20×40|20×20×40|HCB 24 CM)$/i.test(normalized)
                        ? normalized.toUpperCase().includes("HCB 24")
                          ? normalized
                          : `HCB ${normalized.slice(0, 2)} (${normalized})`
                        : item.description;
                    return (
                      <tr key={item.id || idx}>
                        <td className="py-2.5 px-2.5 font-mono font-bold text-slate-900 border-r border-slate-300">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-2.5 font-bold text-slate-950 border-r border-slate-300">
                          {displayDesc}
                        </td>
                        <td className="py-2.5 px-2.5 text-center text-slate-900 border-r border-slate-300">
                          {item.unit || "Pcs"}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-bold tabular-nums text-slate-950 border-r border-slate-300">
                          {formatNumber(item.quantity)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-900 font-semibold border-r border-slate-300">
                          {formatCurrency(item.unit_price)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-900 font-semibold border-r border-slate-300">
                          {formatCurrency(item.vat_amount)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-black tabular-nums text-slate-950">
                          {formatCurrency(item.total_inc_vat)}
                        </td>
                      </tr>
                    );
                  })}
                  {/* 1 empty row in Proforma table */}
                  {[0].map((emptyIdx) => (
                    <tr key={`empty-row-${emptyIdx}`} className="h-9">
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5">&nbsp;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Breakdown Box (No Background Shading) */}
            <div className="flex justify-end">
              <div className="w-full sm:w-80 border border-slate-900 overflow-hidden text-xs bg-white">
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-300 bg-white">
                  <span className="font-semibold text-slate-800">Subtotal (Before VAT):</span>
                  <span className="font-bold tabular-nums text-slate-950">
                    {formatCurrency(data.subtotal_excl_vat)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-900 bg-white">
                  <span className="font-semibold text-slate-800">VAT (15%):</span>
                  <span className="font-bold tabular-nums text-slate-950">
                    {formatCurrency(data.total_vat_15)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5 bg-white text-slate-950">
                  <span className="font-black uppercase text-[11px]">
                    Total Amount (Inc. VAT):
                  </span>
                  <span className="font-black tabular-nums text-sm">
                    {formatCurrency(data.grand_total_inc_vat)}
                  </span>
                </div>
              </div>
            </div>

            {/* Terms & Notes (No Background Shading) */}
            {(transportText || data.payment_method || data.account_number || data.payment_terms || data.notes) && (
              <div className="p-3 border border-slate-900 bg-white text-xs space-y-1">
                {transportText && (
                  <div>
                    <span className="font-bold text-slate-950">Transport Terms: </span>
                    <span className="text-slate-900 font-medium">{transportText}</span>
                  </div>
                )}
                {data.payment_method && (
                  <div>
                    <span className="font-bold text-slate-950">Payment Method: </span>
                    <span className="text-slate-900 font-semibold">{data.payment_method}</span>
                  </div>
                )}
                {data.account_number && (
                  <div>
                    <span className="font-bold text-slate-950">Account Number: </span>
                    <span className="text-slate-950 font-mono font-bold">{data.account_number}</span>
                  </div>
                )}
                {data.payment_terms && (
                  <div>
                    <span className="font-bold text-slate-950">Payment Terms: </span>
                    <span className="text-slate-900">{data.payment_terms}</span>
                  </div>
                )}
                {data.notes && (
                  <div>
                    <span className="font-bold text-slate-950">Notes: </span>
                    <span className="text-slate-900">{data.notes}</span>
                  </div>
                )}
              </div>
            )}

            {/* Signature Footer (Prepared By only — no customer signature) */}
            <div className="pt-6 border-t-2 border-slate-900 flex justify-start text-[11px] text-slate-800 font-sans">
              <div className="w-60">
                <p className="font-bold text-slate-950 uppercase">Prepared By ({companyName})</p>
                <div className="h-10 border-b border-dashed border-slate-600 w-full mt-2" />
                <p className="text-[10px] text-slate-700 mt-1">Authorized Signature &amp; Stamp</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
