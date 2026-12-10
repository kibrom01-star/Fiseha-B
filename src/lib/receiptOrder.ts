export interface ReceiptCodeLike {
  reference_number?: string | null;
  reference_no?: string | null;
  date?: string | null;
  created_at?: string | null;
  id?: string | null;
}

/**
 * Extracts a numeric sequence from receipt numbers like "REC-001", "REC-1", "REC#1".
 * Returns null if the code does not match the prefix or is a legacy random 4-digit artifact
 * when sequential counts have not legitimately reached 999 yet.
 */
export function parseReceiptSequenceNumber(
  code: string | undefined | null,
  prefix: string = "REC",
  allowLargeNumbers: boolean = false
): number | null {
  if (!code) return null;
  const trimmed = String(code).trim();
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = trimmed.match(new RegExp(`^${escaped}[#-]?(\\d+)$`, "i"));
  if (!match) return null;
  const num = parseInt(match[1], 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  // Ignore legacy Math.floor(1000 + Math.random() * 9000) artifacts unless we genuinely passed 999
  if (!allowLargeNumbers && num >= 1000) return null;
  return num;
}

/**
 * Generates the next sequential receipt code starting from REC-001.
 */
export function getNextReceiptCode(
  existingPayments: ReceiptCodeLike[],
  prefix: string = "REC",
  minDigits: number = 3
): string {
  const safeList = Array.isArray(existingPayments) ? existingPayments.filter(Boolean) : [];
  const existingSet = new Set<string>();
  let smallCount = 0;
  let has999 = false;

  for (const p of safeList) {
    const raw = (p.reference_no || p.reference_number || "").trim();
    if (!raw) continue;
    existingSet.add(raw.toUpperCase());
    const n = parseReceiptSequenceNumber(raw, prefix, true);
    if (n !== null) {
      if (n < 1000) smallCount += 1;
      if (n === 999) has999 = true;
    }
  }

  const allowLarge = has999 || smallCount >= 900;
  let maxNum = 0;

  for (const p of safeList) {
    const raw = (p.reference_no || p.reference_number || "").trim();
    const n = parseReceiptSequenceNumber(raw, prefix, allowLarge);
    if (n !== null && n > maxNum) {
      maxNum = n;
    }
  }

  let nextNum = maxNum + 1;
  let candidate = `${prefix}-${String(nextNum).padStart(minDigits, "0")}`;
  while (existingSet.has(candidate.toUpperCase())) {
    nextNum += 1;
    candidate = `${prefix}-${String(nextNum).padStart(minDigits, "0")}`;
  }
  return candidate;
}

/**
 * Sorts payment receipts in ascending receipt order (REC-001, REC-002, ...),
 * falling back to date, created_at, and id for legacy non-REC references.
 */
export function sortPaymentsAsc<T extends ReceiptCodeLike>(payments: T[], prefix: string = "REC"): T[] {
  return [...payments].sort((a, b) => {
    const numA = parseReceiptSequenceNumber(a.reference_no || a.reference_number, prefix, true);
    const numB = parseReceiptSequenceNumber(b.reference_no || b.reference_number, prefix, true);
    if (numA !== null && numB !== null && numA !== numB) {
      return numA - numB;
    }
    if (numA !== null && numB === null) return -1;
    if (numA === null && numB !== null) return 1;
    const dateDiff = String(a.date || "").localeCompare(String(b.date || ""));
    if (dateDiff !== 0) return dateDiff;
    const createdDiff = String(a.created_at || "").localeCompare(String(b.created_at || ""));
    if (createdDiff !== 0) return createdDiff;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}
