import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useData } from "../../context/DataContext";
import type { LetterFontSize, OfficialLetter } from "../../types";
import { getCompanyPrintDetails } from "../../lib/constants";
import {
  LETTER_FONT_SIZE_CLASSES,
  LETTER_FONT_SIZE_OPTIONS,
  formatLetterDate,
  normalizeFontSize,
  splitLetterParagraphs,
  tokenizeParagraphForSplit,
} from "../../lib/letterUtils";

interface OfficialLetterModalProps {
  letter: OfficialLetter;
  onUpdateFontSize: (letterId: string, fontSize: LetterFontSize) => void;
  onClose: () => void;
}

interface LetterPageData {
  blocks: string[];
  showClosing: boolean;
}

export function OfficialLetterModal({
  letter,
  onUpdateFontSize,
  onClose,
}: OfficialLetterModalProps) {
  const { company } = useData();
  const {
    name: companyName,
    nameAm: companyNameAm,
    phone: companyPhone,
    email: companyEmail,
    address: companyAddress,
  } = getCompanyPrintDetails(company);

  useEffect(() => {
    document.body.classList.add("modal-print-active");
    return () => {
      document.body.classList.remove("modal-print-active");
    };
  }, []);

  const isAm = letter.language === "am";
  const fontSize = normalizeFontSize(letter.font_size);
  const bodyFontClass = LETTER_FONT_SIZE_CLASSES[fontSize];
  const formattedDate = formatLetterDate(letter.date, letter.language);

  const paragraphs = useMemo(() => {
    const parsed = splitLetterParagraphs(letter.body);
    if (parsed.length > 0) return parsed;
    return letter.body.trim() ? [letter.body.trim()] : [];
  }, [letter.body]);

  const [pages, setPages] = useState<LetterPageData[]>(() => [
    { blocks: paragraphs, showClosing: true },
  ]);

  // Measurement refs for exact DOM-based pagination
  const innerSheetMeasureRef = useRef<HTMLDivElement>(null);
  const headerMeasureRef = useRef<HTMLDivElement>(null);
  const page1TopMeasureRef = useRef<HTMLDivElement>(null);
  const contTopMeasureRef = useRef<HTMLDivElement>(null);
  const footerMeasureRef = useRef<HTMLDivElement>(null);
  const probeContainerRef = useRef<HTMLDivElement>(null);

  const paginateLetter = () => {
    const innerEl = innerSheetMeasureRef.current;
    const headerEl = headerMeasureRef.current;
    const p1TopEl = page1TopMeasureRef.current;
    const contTopEl = contTopMeasureRef.current;
    const footerEl = footerMeasureRef.current;
    const probeEl = probeContainerRef.current;

    if (!innerEl || !headerEl || !p1TopEl || !contTopEl || !footerEl || !probeEl) {
      setPages([{ blocks: paragraphs, showClosing: true }]);
      return;
    }

    const totalInnerH = innerEl.clientHeight;
    const headerH = headerEl.offsetHeight;
    const p1TopH = p1TopEl.offsetHeight;
    const contTopH = contTopEl.offsetHeight;
    const footerH = footerEl.offsetHeight;

    // Leave a safe 16px breathing margin above page indicator + footer
    const safetyGap = 16;
    const p1MaxBodyH = Math.max(120, totalInnerH - headerH - p1TopH - footerH - safetyGap);
    const contMaxBodyH = Math.max(120, totalInnerH - headerH - contTopH - footerH - safetyGap);

    const measureContentHeight = (blocks: string[], includeClosing: boolean): number => {
      probeEl.innerHTML = "";

      if (blocks.length > 0) {
        const bodyDiv = document.createElement("div");
        bodyDiv.className = "space-y-3.5 text-justify leading-relaxed";
        for (const text of blocks) {
          const p = document.createElement("p");
          p.className = "whitespace-pre-line";
          p.textContent = text;
          bodyDiv.appendChild(p);
        }
        probeEl.appendChild(bodyDiv);
      }

      if (includeClosing && letter.closing) {
        const closingP = document.createElement("p");
        closingP.className = "pt-4 font-semibold";
        closingP.textContent = letter.closing;
        probeEl.appendChild(closingP);
      }

      return probeEl.offsetHeight;
    };

    const measureSingleLineHeight = (): number => {
      probeEl.innerHTML = "";
      const p = document.createElement("p");
      p.className = "leading-relaxed";
      p.textContent = "A";
      probeEl.appendChild(p);
      return Math.max(16, p.offsetHeight);
    };

    const lineH = measureSingleLineHeight();
    const minFragmentHeight = lineH * 1.85; // Require at least ~2 lines to avoid orphan fragments

    if (paragraphs.length === 0) {
      setPages([{ blocks: [], showClosing: true }]);
      return;
    }

    const computedPages: LetterPageData[] = [];
    let currentBlocks: string[] = [];
    let queue = [...paragraphs];
    let safetyCounter = 0;

    const getCurrentMaxH = () => (computedPages.length === 0 ? p1MaxBodyH : contMaxBodyH);

    while (queue.length > 0 && safetyCounter < 100) {
      safetyCounter++;
      const nextPara = queue.shift()!;
      const maxH = getCurrentMaxH();

      const candidate = [...currentBlocks, nextPara];
      if (measureContentHeight(candidate, false) <= maxH) {
        currentBlocks = candidate;
        continue;
      }

      // Doesn't fit completely on current page; try word-boundary split
      const tokens = tokenizeParagraphForSplit(nextPara);
      if (tokens.length > 1) {
        let low = 1;
        let high = tokens.length - 1;
        let bestK = 0;

        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          const chunk = tokens.slice(0, mid).join("").trimEnd();
          if (measureContentHeight([...currentBlocks, chunk], false) <= maxH) {
            bestK = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }

        // Prevent leaving a 1-line orphan at the start of next page by pulling back a bit if needed
        if (bestK > 1 && bestK < tokens.length) {
          let chosenK = bestK;
          let chunk1 = tokens.slice(0, chosenK).join("").trimEnd();
          let chunk2 = tokens.slice(chosenK).join("").trimStart();
          let frag1H = measureContentHeight([chunk1], false);
          let frag2H = measureContentHeight([chunk2], false);

          // If remainder is tiny (< 2 lines), try adjusting chosenK down so remainder gets >= 2 lines
          if (frag2H < minFragmentHeight && chosenK > 2) {
            for (let kTry = chosenK - 1; kTry >= 1; kTry--) {
              const c1 = tokens.slice(0, kTry).join("").trimEnd();
              const c2 = tokens.slice(kTry).join("").trimStart();
              const h1 = measureContentHeight([c1], false);
              const h2 = measureContentHeight([c2], false);
              if (h2 >= minFragmentHeight && (h1 >= minFragmentHeight || currentBlocks.length === 0)) {
                chosenK = kTry;
                chunk1 = c1;
                chunk2 = c2;
                frag1H = h1;
                frag2H = h2;
                break;
              }
            }
          }

          const canKeepChunk1Here =
            currentBlocks.length === 0 ||
            (frag1H >= minFragmentHeight && frag2H >= minFragmentHeight);

          if (canKeepChunk1Here && chunk1 && chunk2) {
            currentBlocks.push(chunk1);
            computedPages.push({ blocks: currentBlocks, showClosing: false });
            currentBlocks = [];
            queue.unshift(chunk2);
            continue;
          }
        }
      }

      // If we reach here and currentBlocks has content, push currentBlocks as a page and retry nextPara on fresh page
      if (currentBlocks.length > 0) {
        computedPages.push({ blocks: currentBlocks, showClosing: false });
        currentBlocks = [];
        queue.unshift(nextPara);
      } else {
        // Single indivisible token taller than page — place it directly to avoid infinite loop
        computedPages.push({ blocks: [nextPara], showClosing: false });
      }
    }

    // Handle closing signoff on the final page without overflowing or leaving closing completely orphaned
    if (currentBlocks.length > 0 || computedPages.length === 0) {
      const finalMaxH = computedPages.length === 0 ? p1MaxBodyH : contMaxBodyH;
      if (
        !letter.closing ||
        measureContentHeight(currentBlocks, true) <= finalMaxH
      ) {
        computedPages.push({ blocks: currentBlocks, showClosing: true });
      } else if (currentBlocks.length > 1) {
        // Pull the last paragraph onto a new final page together with the closing
        const lastBlock = currentBlocks.pop()!;
        computedPages.push({ blocks: currentBlocks, showClosing: false });
        computedPages.push({ blocks: [lastBlock], showClosing: true });
      } else if (currentBlocks.length === 1) {
        // Try splitting the final single paragraph so closing is accompanied by at least 2 lines of text
        const onlyBlock = currentBlocks[0];
        const tokens = tokenizeParagraphForSplit(onlyBlock);
        let splitDone = false;
        if (tokens.length >= 6) {
          for (let k = Math.floor(tokens.length * 0.75); k >= 2; k--) {
            const c1 = tokens.slice(0, k).join("").trimEnd();
            const c2 = tokens.slice(k).join("").trimStart();
            if (
              measureContentHeight([c1], false) <= finalMaxH &&
              measureContentHeight([c1], false) >= minFragmentHeight &&
              measureContentHeight([c2], false) >= minFragmentHeight &&
              measureContentHeight([c2], true) <= contMaxBodyH
            ) {
              computedPages.push({ blocks: [c1], showClosing: false });
              computedPages.push({ blocks: [c2], showClosing: true });
              splitDone = true;
              break;
            }
          }
        }
        if (!splitDone) {
          computedPages.push({ blocks: currentBlocks, showClosing: false });
          computedPages.push({ blocks: [], showClosing: true });
        }
      } else {
        computedPages.push({ blocks: [], showClosing: true });
      }
    } else if (computedPages.length > 0) {
      // Check if closing fits on last pushed page
      const lastPage = computedPages[computedPages.length - 1];
      const lastMaxH = computedPages.length === 1 ? p1MaxBodyH : contMaxBodyH;
      if (!letter.closing || measureContentHeight(lastPage.blocks, true) <= lastMaxH) {
        lastPage.showClosing = true;
      } else {
        computedPages.push({ blocks: [], showClosing: true });
      }
    }

    probeEl.innerHTML = "";
    setPages(computedPages);
  };

  useLayoutEffect(() => {
    paginateLetter();
    // Re-measure on window resize so screen preview stays synced
    const handleResize = () => paginateLetter();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [
    paragraphs,
    fontSize,
    letter.language,
    letter.subject,
    letter.salutation,
    letter.closing,
    letter.recipient_name,
    letter.recipient_organization,
    letter.recipient_address,
    letter.ref_no,
    letter.date,
    companyName,
    companyNameAm,
    companyPhone,
    companyEmail,
    companyAddress,
  ]);

  const totalPages = pages.length;

  const renderCompanyHeader = () => (
    <header className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
      {companyNameAm && (
        <h1 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight leading-snug">
          {companyNameAm}
        </h1>
      )}
      <h2 className="text-lg sm:text-xl font-black text-slate-950 uppercase tracking-wide font-serif">
        {companyName}
      </h2>
    </header>
  );

  const renderPage1Top = () => (
    <div className="mt-5 space-y-5">
      {/* Reference Number & Date (Right-aligned) */}
      <div className="flex justify-end">
        <div className={`text-right space-y-1 ${bodyFontClass} text-slate-950`}>
          <div>
            <span className="font-bold">{isAm ? "መ.ቁ፡ " : "Ref No: "}</span>
            <span className="font-semibold">{letter.ref_no}</span>
          </div>
          <div>
            <span className="font-bold">{isAm ? "ቀን፡ " : "Date: "}</span>
            <span className="font-semibold">{formattedDate}</span>
          </div>
        </div>
      </div>

      {/* Recipient Section (Left-aligned) */}
      {(letter.recipient_organization ||
        letter.recipient_name ||
        letter.recipient_address) && (
        <div className={`space-y-0.5 text-left ${bodyFontClass} text-slate-950`}>
          <p className="font-bold">{isAm ? "ለ፡" : "To:"}</p>
          {letter.recipient_organization && (
            <p className="font-bold">{letter.recipient_organization}</p>
          )}
          {letter.recipient_name && (
            <p className="font-semibold">{letter.recipient_name}</p>
          )}
          {letter.recipient_address && (
            <p className="font-medium text-slate-900">{letter.recipient_address}</p>
          )}
        </div>
      )}

      {/* Subject Line (Underlined) */}
      <div className={`${bodyFontClass} text-slate-950 pt-1`}>
        <span className="font-bold">{isAm ? "ጉዳዩ፡ " : "SUBJECT: "}</span>
        <span className="font-bold underline underline-offset-4">{letter.subject}</span>
      </div>

      {/* Salutation */}
      {letter.salutation && (
        <p className={`${bodyFontClass} font-semibold text-slate-950`}>
          {letter.salutation}
        </p>
      )}
    </div>
  );

  const renderContinuationTop = () => (
    <div className="mt-4 pb-3 border-b border-slate-300 flex items-center justify-end gap-6 text-xs text-slate-800">
      <div>
        <span className="font-bold">{isAm ? "መ.ቁ፡ " : "Ref No: "}</span>
        <span className="font-semibold">{letter.ref_no}</span>
      </div>
      <div>
        <span className="font-bold">{isAm ? "ቀን፡ " : "Date: "}</span>
        <span className="font-semibold">{formattedDate}</span>
      </div>
    </div>
  );

  const renderFooter = (pageIndex: number, pageCount: number) => (
    <div className="mt-auto pt-3 space-y-2">
      {pageCount > 1 && (
        <div className="text-right text-[11px] font-semibold text-slate-600">
          {isAm
            ? `ገጽ ${pageIndex + 1} / ${pageCount}`
            : `Page ${pageIndex + 1} of ${pageCount}`}
        </div>
      )}
      <footer className="pt-3 border-t-2 border-slate-900 text-xs text-slate-900">
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 font-semibold">
          {companyPhone && (
            <span className="inline-flex items-center gap-1.5">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 shrink-0 text-slate-950"
                aria-hidden="true"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>{companyPhone}</span>
            </span>
          )}

          {companyEmail && (
            <span className="inline-flex items-center gap-1.5">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 shrink-0 text-slate-950"
                aria-hidden="true"
              >
                <rect width="20" height="16" x="2" y="4" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span>{companyEmail}</span>
            </span>
          )}

          {companyAddress && (
            <span className="inline-flex items-center gap-1.5">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 shrink-0 text-slate-950"
                aria-hidden="true"
              >
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>{companyAddress}</span>
            </span>
          )}
        </div>
      </footer>
    </div>
  );

  const modalContent = (
    <div className="print-modal-backdrop fixed inset-0 z-[9999] overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-6 bg-black/60 print:bg-white print:p-0">
      <div className="print-modal-content glass-popup w-full max-w-4xl my-auto max-h-[92vh] flex flex-col bg-white text-slate-900 rounded border border-slate-400 overflow-hidden print:max-h-none print:border-none print:shadow-none print:w-full print:max-w-full">
        {/* Controls Bar (Hidden during print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 border-b border-slate-300 bg-slate-100 shrink-0 print:hidden no-print">
          <div>
            <h3 className="text-sm font-black uppercase text-slate-900 tracking-tight">
              Official Letter Preview
            </h3>
            <p className="text-xs text-slate-600">
              {letter.ref_no} · {isAm ? "አማርኛ (Amharic)" : "English"} ·{" "}
              <span className="font-bold text-slate-800">
                {totalPages} {totalPages === 1 ? "Page" : "Pages"}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <span>Font:</span>
              <select
                value={fontSize}
                onChange={(e) =>
                  onUpdateFontSize(letter.id, normalizeFontSize(e.target.value))
                }
                aria-label="Font size"
                className="fiseha-input h-8 w-auto text-xs font-bold bg-white"
              >
                {LETTER_FONT_SIZE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
            >
              Print Letter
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

        {/* Scrollable Preview Area with Hidden Pagination Measurer */}
        <div className="relative p-4 sm:p-6 overflow-y-auto flex-1 print:p-0 print:overflow-visible bg-slate-200 print:bg-white">
          {/* Hidden Off-flow Measurement Nodes (matching exact sheet width and typography) */}
          <div
            aria-hidden="true"
            className="absolute inset-x-4 sm:inset-x-6 top-4 sm:top-6 pointer-events-none invisible print:hidden"
          >
            <div className="w-full max-w-[740px] mx-auto p-8 sm:p-10 h-[268mm]">
              <div ref={innerSheetMeasureRef} className="h-full w-full relative">
                <div ref={headerMeasureRef}>{renderCompanyHeader()}</div>
                <div ref={page1TopMeasureRef}>{renderPage1Top()}</div>
                <div ref={contTopMeasureRef}>{renderContinuationTop()}</div>
                <div ref={footerMeasureRef}>{renderFooter(0, 2)}</div>
                <div
                  ref={probeContainerRef}
                  className={`mt-4 ${bodyFontClass} text-slate-950`}
                />
              </div>
            </div>
          </div>

          {/* Visible & Printable A4 Pages */}
          <div className="space-y-6 print:space-y-0">
            {pages.map((page, pageIdx) => {
              const isFirst = pageIdx === 0;
              const isLast = pageIdx === totalPages - 1;
              return (
                <div
                  key={pageIdx}
                  className={`printable-letter-page mx-auto w-full max-w-[740px] bg-white text-slate-950 border border-slate-300 p-8 sm:p-10 h-[268mm] print:p-6 flex flex-col justify-between shadow-none ${
                    !isLast ? "printable-copy-break" : ""
                  }`}
                >
                  <div>
                    {renderCompanyHeader()}
                    {isFirst ? renderPage1Top() : renderContinuationTop()}

                    {/* Body Slice */}
                    <div className={`mt-4 ${bodyFontClass} text-slate-950 leading-relaxed`}>
                      {page.blocks.length > 0 && (
                        <div className="space-y-3.5 text-justify">
                          {page.blocks.map((blockText, bIdx) => (
                            <p key={bIdx} className="whitespace-pre-line">
                              {blockText}
                            </p>
                          ))}
                        </div>
                      )}

                      {page.showClosing && letter.closing && (
                        <p className="pt-4 font-semibold">{letter.closing}</p>
                      )}
                    </div>
                  </div>

                  {renderFooter(pageIdx, totalPages)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
