import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { notifySuccess } from "./notify";
import { formatEthiopianDate } from "./ethiopianCalendar";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export async function copyReceiptText(message: string, toastMessage = "Receipt text copied to clipboard.") {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(message);
    }
  } catch (e) {
    console.error(e);
  }
  notifySuccess(toastMessage);
}

export function formatCurrency(amount: number | string | undefined | null, currency = "Br"): string {
  const val = Number(amount) || 0;
  const displayCurrency = !currency || currency === "ETB" ? "Br" : currency;
  const hasDecimals = Math.abs(val - Math.round(val)) > 0.005;
  return `${displayCurrency} ${val.toLocaleString("en-US", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function getSaleNetRevenue(sale: { total_price?: number; with_vat?: boolean }): number {
  return Number(sale.total_price) || 0;
}

export function getSaleVatAmount(_sale: { total_price?: number; with_vat?: boolean }): number {
  return 0;
}

export function getSaleWhtAmount(_sale: { total_price?: number; with_vat?: boolean; with_wht?: boolean; wht_amount?: number }): number {
  return 0;
}

export function formatNumber(n: number | string | undefined | null): string {
  const val = Number(n) || 0;
  const hasDecimals = Math.abs(val - Math.round(val)) > 0.0001;
  return hasDecimals
    ? val.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : Math.round(val).toLocaleString("en-US");
}

export function todayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const SHORT_DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function getShortDayName(dateStr: string | undefined | null): string {
  if (!dateStr) return "";
  try {
    const trimmed = String(dateStr).trim();
    if (!trimmed) return "";
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T12:00:00` : trimmed;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return "";
    return SHORT_DAY_NAMES[d.getDay()] || "";
  } catch {
    return "";
  }
}

export function formatGregorianDate(dateStr: string | undefined | null): string {
  if (!dateStr) return "-";
  try {
    const normalized = dateStr.length === 10 ? `${dateStr}T12:00:00` : dateStr;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function formatGregorianDateWithDay(dateStr: string | undefined | null): string {
  const formatted = formatGregorianDate(dateStr);
  if (formatted === "-") return "-";
  const day = getShortDayName(dateStr);
  return day ? `${formatted}, ${day}` : formatted;
}

export function formatDate(dateStr: string | undefined | null): string {
  if (!dateStr) return "-";
  try {
    return formatEthiopianDate(dateStr, "en");
  } catch {
    return dateStr;
  }
}

export function formatDateWithDay(dateStr: string | undefined | null): string {
  const formatted = formatDate(dateStr);
  if (formatted === "-") return "-";
  const day = getShortDayName(dateStr);
  return day ? `${formatted}, ${day}` : formatted;
}

export function formatDateTime(dateStr: string | undefined | null): string {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return formatDate(dateStr);
    const hours = String(d.getHours()).padStart(2, "0");
    const minutes = String(d.getMinutes()).padStart(2, "0");
    return `${formatEthiopianDate(d, "en")} ${hours}:${minutes}`;
  } catch {
    return dateStr;
  }
}

export function formatTime(dateStr: string | undefined | null): string {
  if (!dateStr) return "";
  try {
    const trimmed = String(dateStr).trim();
    if (!trimmed || /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return "";
    const d = new Date(trimmed);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return "";
  }
}

export function startOfWeek(date: Date = new Date()): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 is Sunday
  d.setDate(d.getDate() - day); // Start week on Sunday
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfWeek(date: Date = new Date()): Date {
  const start = startOfWeek(date);
  const end = new Date(start);
  end.setDate(start.getDate() + 6); // End week on Saturday
  end.setHours(23, 59, 59, 999);
  return end;
}

export function inRange(dateStr: string, from?: string, to?: string): boolean {
  if (!dateStr) return false;
  const target = dateStr.split("T")[0];
  if (from && target < from) return false;
  if (to && target > to) return false;
  return true;
}

export function getSundayToSaturdayWeek(targetDate?: Date | string): {
  sunday: Date;
  saturday: Date;
  sundayISO: string;
  saturdayISO: string;
  weekLabel: string;
} {
  const base = targetDate
    ? typeof targetDate === "string"
      ? new Date(targetDate.length === 10 ? targetDate + "T12:00:00" : targetDate)
      : new Date(targetDate)
    : new Date();
  const sunday = startOfWeek(base);
  const saturday = endOfWeek(base);
  const sundayISO = isoDate(sunday);
  const saturdayISO = isoDate(saturday);
  return {
    sunday,
    saturday,
    sundayISO,
    saturdayISO,
    weekLabel: `${formatDate(sundayISO)} – ${formatDate(saturdayISO)}`,
  };
}

/**
 * Extracts the uppercase 3-letter prefix from a buyer/customer name for sales & dispatch invoice numbers
 * (e.g. "Sante Construction" -> "SAN", "Midroc" -> "MID"). Falls back to "INV" if empty.
 */
export function getCustomerInvoicePrefix(buyerName?: string | null): string {
  const raw = String(buyerName || "").trim();
  if (!raw) return "INV";
  const latinOnly = raw.replace(/[^a-zA-Z0-9]/g, "");
  if (latinOnly.length > 0) {
    return latinOnly.slice(0, 3).toUpperCase();
  }
  const nonSpace = raw.replace(/\s+/g, "");
  return nonSpace ? nonSpace.slice(0, 3).toUpperCase() : "INV";
}

/**
 * Generates the next sequential code formatted starting from 001.
 * e.g. ORD-001, INV-001, SAN-001, PUR-001, RCPT-001
 */
export function getNextSequentialCode(
  existingCodes: (string | undefined | null)[],
  prefix: string,
  minDigits: number = 3
): string {
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let maxNum = 0;
  for (const code of existingCodes) {
    if (!code) continue;
    const trimmed = String(code).trim();
    // Check direct pattern like ORD-001, SAN-001, SAN- 001, or ORD-1
    const directRegex = new RegExp(`^${escapedPrefix}-\\s*(\\d+)$`, "i");
    const mDirect = trimmed.match(directRegex);
    if (mDirect) {
      const n = parseInt(mDirect[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
      continue;
    }
    // Check year prefix pattern like ORD-2026-001 or INV-2026-101
    const yearRegex = new RegExp(`^${escapedPrefix}-\\d{4}-(\\d+)$`, "i");
    const mYear = trimmed.match(yearRegex);
    if (mYear) {
      const n = parseInt(mYear[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
      continue;
    }
    // Fallback: search for numbers attached to prefix
    if (trimmed.toUpperCase().startsWith(prefix.toUpperCase())) {
      const digits = trimmed.replace(/\D/g, "");
      const n = parseInt(digits, 10);
      if (!isNaN(n) && n > maxNum && n < 100000) maxNum = n;
    }
  }
  const nextNum = maxNum + 1;
  return `${prefix}-${String(nextNum).padStart(minDigits, "0")}`;
}

/**
 * Generates the next sequential sales/dispatch invoice number prefixed with the first 3 letters
 * of the buyer/customer's name (e.g. SAN-001, SAN-002).
 */
export function getNextCustomerInvoiceNumber(
  existingInvoiceNos: (string | undefined | null)[],
  buyerName?: string | null,
  minDigits: number = 3
): string {
  const prefix = getCustomerInvoicePrefix(buyerName);
  return getNextSequentialCode(existingInvoiceNos, prefix, minDigits);
}

/**
 * Expands a starting sequential invoice code (e.g. "SAN-001") into `count` consecutive codes
 * (e.g. ["SAN-001", "SAN-002", "SAN-003"]). If baseInvoiceNo is empty/non-numeric, returns `count` empty strings.
 */
export function getSequentialInvoiceBatch(
  baseInvoiceNo?: string | null,
  count: number = 1
): string[] {
  const safeCount = Math.max(1, Math.min(20, Math.floor(count) || 1));
  const raw = String(baseInvoiceNo || "").trim();
  if (!raw) {
    return Array.from({ length: safeCount }, () => "");
  }
  const match = raw.match(/^(.*?)(\d+)$/);
  if (!match) {
    return Array.from({ length: safeCount }, () => raw);
  }
  const [, prefixPart, digitsPart] = match;
  const startNum = parseInt(digitsPart, 10);
  const padWidth = digitsPart.length;
  return Array.from({ length: safeCount }, (_, idx) => {
    const nextNum = startNum + idx;
    return `${prefixPart}${String(nextNum).padStart(padWidth, "0")}`;
  });
}

/**
 * Collapses repeated whitespace and trims leading/trailing spaces from entity names.
 */
export function normalizeEntityName(value: string | undefined | null): string {
  return String(value || "").trim().replace(/\s+/g, " ");
}

/**
 * Returns a case-insensitive, whitespace-normalized key for matching/deduplicating entity names.
 */
export function normalizeEntityKey(value: string | undefined | null): string {
  return normalizeEntityName(value).toLowerCase();
}

/**
 * When merging two case-variants of the same name (e.g. "abebe" vs "Abebe" vs "ABEBE"),
 * prefers mixed/title casing over all-uppercase, and all-uppercase over all-lowercase.
 */
export function chooseBetterDisplayCase(existing: string | undefined | null, incoming: string | undefined | null): string {
  const a = normalizeEntityName(existing);
  const b = normalizeEntityName(incoming);
  if (!a) return b;
  if (!b) return a;

  const score = (s: string) => {
    const hasLower = s !== s.toUpperCase();
    const hasUpper = s !== s.toLowerCase();
    if (hasLower && hasUpper) return 3; // Mixed / Title case
    if (hasUpper && !hasLower) return 2; // ALL CAPS
    return 1; // all lowercase
  };

  return score(b) > score(a) ? b : a;
}

/**
 * Resolves inputName to the canonical display casing of an existing matching name (if any),
 * or returns the whitespace-normalized inputName.
 */
export function canonicalizeEntityName(
  inputName: string | undefined | null,
  existingNames: Iterable<string | undefined | null>
): string {
  const clean = normalizeEntityName(inputName);
  if (!clean) return "";
  const targetKey = clean.toLowerCase();
  for (const candidate of existingNames) {
    const cleanCand = normalizeEntityName(candidate);
    if (cleanCand && cleanCand.toLowerCase() === targetKey) {
      return cleanCand;
    }
  }
  return clean;
}
