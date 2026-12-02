import type { LetterFontSize, LetterLanguage, OfficialLetter } from "../types";
import { ETHIOPIAN_MONTHS, toEthiopianDate } from "./ethiopianCalendar";
import { todayISO } from "./format";

export const OFFICIAL_LETTERS_STORAGE_KEY = "fiseha_official_letters_v1";

export const LETTER_FONT_SIZE_OPTIONS: Array<{ value: LetterFontSize; label: string }> = [
  { value: 12, label: "12px (Small)" },
  { value: 14, label: "14px (Normal)" },
  { value: 16, label: "16px (Medium)" },
  { value: 18, label: "18px (Large)" },
  { value: 20, label: "20px (Extra Large)" },
];

export const LETTER_FONT_SIZE_CLASSES: Record<LetterFontSize, string> = {
  12: "text-[12px]",
  14: "text-[14px]",
  16: "text-[16px]",
  18: "text-[18px]",
  20: "text-[20px]",
};

export const LETTER_SALUTATIONS = [
  { en: "Dear Sir/Madam,", am: "ለተከበሩ አቶ/ወይዘሮ፣" },
  { en: "Dear Sir,", am: "ለተከበሩ አቶ፣" },
  { en: "Dear Madam,", am: "ለተከበሩ ወይዘሮ፣" },
  { en: "Dear Management,", am: "ለተከበሩ የድርጅቱ አመራር፣" },
] as const;

export const LETTER_CLOSINGS = [
  { en: "Sincerely,", am: "ከሰላምታ ጋር፣" },
  { en: "Yours faithfully,", am: "ከታላቅ አክብሮት ጋር፣" },
] as const;

export function normalizeFontSize(val: unknown): LetterFontSize {
  const num = Number(val);
  if (num === 12 || num === 14 || num === 16 || num === 18 || num === 20) {
    return num;
  }
  return 14;
}

export function mapSalutationForLanguage(current: string, targetLang: LetterLanguage): string {
  const trimmed = (current || "").trim();
  const match = LETTER_SALUTATIONS.find((s) => s.am === trimmed || s.en === trimmed);
  if (match) return match[targetLang];
  return LETTER_SALUTATIONS[0][targetLang];
}

export function mapClosingForLanguage(current: string, targetLang: LetterLanguage): string {
  const trimmed = (current || "").trim();
  const match = LETTER_CLOSINGS.find((c) => c.am === trimmed || c.en === trimmed);
  if (match) return match[targetLang];
  return LETTER_CLOSINGS[0][targetLang];
}

export function switchRefNoLanguage(refNo: string, targetLang: LetterLanguage): string {
  const trimmed = (refNo || "").trim();
  if (!trimmed) return trimmed;
  if (targetLang === "en") {
    if (/^ፍብ(?=\/|$)/.test(trimmed)) {
      return trimmed.replace(/^ፍብ/, "FIB");
    }
    if (/^fib(?=\/|$)/i.test(trimmed)) {
      return trimmed.replace(/^fib/i, "FIB");
    }
    return trimmed;
  }
  if (/^fib(?=\/|$)/i.test(trimmed)) {
    return trimmed.replace(/^fib/i, "ፍብ");
  }
  return trimmed;
}

export function getNextLetterRefNo(
  existingLetters: OfficialLetter[],
  lang: LetterLanguage,
  dateISO?: string
): string {
  const eth = toEthiopianDate(dateISO || todayISO());
  const yearSuffix = String(eth.year).slice(-3).padStart(3, "0");
  let maxSeq = 0;

  for (const letter of existingLetters) {
    const ref = (letter.ref_no || "").trim();
    const match = ref.match(/^(?:ፍብ|FIB)\/(\d+)(?:\/\d+)?$/i);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(3, "0");
  const prefix = lang === "am" ? "ፍብ" : "FIB";
  return `${prefix}/${nextSeq}/${yearSuffix}`;
}

export function updateRefNoYearForDate(refNo: string, dateISO: string): string {
  const trimmed = (refNo || "").trim();
  const match = trimmed.match(/^(ፍብ|FIB)\/(\d+)\/(\d{3})$/i);
  if (!match) return refNo;
  const eth = toEthiopianDate(dateISO || todayISO());
  const yearSuffix = String(eth.year).slice(-3).padStart(3, "0");
  const prefix = match[1].toUpperCase() === "FIB" ? "FIB" : "ፍብ";
  return `${prefix}/${match[2]}/${yearSuffix}`;
}

export function formatLetterDate(dateISO: string, lang: LetterLanguage): string {
  if (!dateISO) return "-";
  if (lang === "am") {
    const eth = toEthiopianDate(dateISO);
    const mInfo = ETHIOPIAN_MONTHS[eth.month - 1] || ETHIOPIAN_MONTHS[0];
    return `${mInfo.nameAm} ${eth.day} ${eth.year} ዓ.ም`;
  }
  try {
    const normalized = dateISO.length === 10 ? `${dateISO}T12:00:00` : dateISO;
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return dateISO;
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateISO;
  }
}

export function splitLetterParagraphs(body: string): string[] {
  return (body || "")
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function tokenizeParagraphForSplit(paragraph: string): string[] {
  const tokens = paragraph.match(/[^\s፡]+(?:፡\s*|\s*)/g);
  return tokens && tokens.length > 0 ? tokens : [paragraph];
}

