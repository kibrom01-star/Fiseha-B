import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { copyReceiptText } from "../../lib/format";
import { FISEHA_SHORTCUT_CALCULATOR_EVENT, useShortcutsConfig } from "../../lib/shortcuts";

type Operator = "+" | "-" | "×" | "÷";
type CalcMode = "calc" | "vat";
type VatFieldKey = "beforeVat" | "vat" | "total" | "withholding" | "netPay";

interface Position {
  x: number;
  y: number;
}

interface PersistedCalcLayout {
  isOpen: boolean;
  position: Position | null;
  minPosition?: Position | null;
  mode?: CalcMode;
}

const STORAGE_KEY = "fiseha_calculator_state_v1";
const MARGIN = 8;
const DEFAULT_WIDTH = 296;
const DEFAULT_HEIGHT = 404;
const DEFAULT_MIN_WIDTH = 136;
const DEFAULT_MIN_HEIGHT = 36;
const WHT_THRESHOLD = 20000;

function parsePos(raw: unknown): Position | null {
  if (
    raw &&
    typeof raw === "object" &&
    "x" in raw &&
    "y" in raw &&
    typeof (raw as Position).x === "number" &&
    typeof (raw as Position).y === "number" &&
    Number.isFinite((raw as Position).x) &&
    Number.isFinite((raw as Position).y)
  ) {
    return { x: (raw as Position).x, y: (raw as Position).y };
  }
  return null;
}

function loadLayoutState(): PersistedCalcLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { isOpen: false, position: null, minPosition: null, mode: "calc" };
    const parsed = JSON.parse(raw);
    const isOpen = Boolean(parsed?.isOpen);
    const mode: CalcMode = parsed?.mode === "vat" ? "vat" : "calc";
    const pos = parsePos(parsed?.position);
    const minPos = parsePos(parsed?.minPosition);
    return { isOpen, position: pos, minPosition: minPos, mode };
  } catch {
    return { isOpen: false, position: null, minPosition: null, mode: "calc" };
  }
}

function saveLayoutState(state: PersistedCalcLayout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function formatVatCalculatedValue(num: number): string {
  if (!Number.isFinite(num)) return "";
  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  return rounded.toFixed(2);
}

function cleanFloat(num: number): string {
  if (!Number.isFinite(num)) return "Error";
  if (Object.is(num, -0) || num === 0) return "0";
  const rounded = Number(num.toPrecision(12));
  if (!Number.isFinite(rounded)) return "Error";
  return String(rounded);
}

function formatDisplayNumber(raw: string): string {
  if (raw === "Error") return "Error";
  if (!raw) return "0";

  const isNegative = raw.startsWith("-");
  const unsigned = isNegative ? raw.slice(1) : raw;
  const parts = unsigned.split(".");
  const intPart = parts[0] || "0";
  const decPart = parts[1];

  let formattedInt = intPart;
  if (/^\d+$/.test(intPart) && intPart.length <= 15) {
    formattedInt = Number(intPart).toLocaleString("en-US");
  }

  const sign = isNegative ? "-" : "";
  if (raw.includes(".")) {
    return `${sign}${formattedInt}.${decPart ?? ""}`;
  }
  return `${sign}${formattedInt}`;
}

function evaluateBinary(left: number, op: Operator, right: number): number | "Error" {
  switch (op) {
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "×":
      return left * right;
    case "÷":
      if (right === 0) return "Error";
      return left / right;
  }
}

function clampPosition(pos: Position, width: number, height: number): Position {
  if (typeof window === "undefined") return pos;
  const maxX = Math.max(MARGIN, window.innerWidth - width - MARGIN);
  const maxY = Math.max(MARGIN, window.innerHeight - height - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, pos.x), maxX),
    y: Math.min(Math.max(MARGIN, pos.y), maxY),
  };
}

export function FloatingCalculator() {
  const initialLayout = useRef<PersistedCalcLayout>(loadLayoutState()).current;
  const [isOpen, setIsOpen] = useState<boolean>(initialLayout.isOpen);
  const [mode, setMode] = useState<CalcMode>(initialLayout.mode || "calc");
  const [position, setPosition] = useState<Position | null>(initialLayout.position);
  const [minPosition, setMinPosition] = useState<Position | null>(initialLayout.minPosition ?? null);

  // Calculator Engine State
  const [displayValue, setDisplayValue] = useState<string>("0");
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [pendingOperator, setPendingOperator] = useState<Operator | null>(null);
  const [awaitingNextOperand, setAwaitingNextOperand] = useState<boolean>(false);
  const [lastRepeatOp, setLastRepeatOp] = useState<Operator | null>(null);
  const [lastRepeatVal, setLastRepeatVal] = useState<number | null>(null);
  const [expression, setExpression] = useState<string>("");
  const [copiedRecently, setCopiedRecently] = useState<boolean>(false);

  // VAT & Withholding (3%) Calculator State (all empty by default)
  const [vatValues, setVatValues] = useState<Record<VatFieldKey, string>>({
    beforeVat: "",
    vat: "",
    total: "",
    withholding: "",
    netPay: "",
  });
  const [copiedVatKey, setCopiedVatKey] = useState<VatFieldKey | null>(null);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const minimizedRef = useRef<HTMLButtonElement | null>(null);
  const justDraggedMinimizedRef = useRef<boolean>(false);
  const dragStateRef = useRef<{
    target: "panel" | "minimized";
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
    hasMoved: boolean;
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const { getHintForAction } = useShortcutsConfig();
  const toggleShortcutHint = getHintForAction("action.calculator") || "Alt+K";

  // Persist open/minimized state, mode, and positions
  useEffect(() => {
    saveLayoutState({ isOpen, position, minPosition, mode });
  }, [isOpen, position, minPosition, mode]);

  // Cleanup copy timer
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Ensure open panel or minimized button sits inside viewport whenever state or window size changes
  useLayoutEffect(() => {
    const syncBounds = () => {
      if (isOpen) {
        const rect = panelRef.current?.getBoundingClientRect();
        const width = rect?.width || DEFAULT_WIDTH;
        const height = rect?.height || DEFAULT_HEIGHT;
        setPosition((prev) => {
          if (!prev) {
            return clampPosition(
              {
                x: window.innerWidth - width - 16,
                y: window.innerHeight - height - 16,
              },
              width,
              height
            );
          }
          return clampPosition(prev, width, height);
        });
      } else {
        const rect = minimizedRef.current?.getBoundingClientRect();
        const width = rect?.width || DEFAULT_MIN_WIDTH;
        const height = rect?.height || DEFAULT_MIN_HEIGHT;
        setMinPosition((prev) => {
          if (!prev) return null;
          return clampPosition(prev, width, height);
        });
      }
    };

    syncBounds();
    window.addEventListener("resize", syncBounds);
    return () => window.removeEventListener("resize", syncBounds);
  }, [isOpen, mode, displayValue]);

  // Listen for customizable shortcut toggle event
  useEffect(() => {
    const handleToggle = (e: Event) => {
      e.preventDefault();
      setIsOpen((prev) => {
        const next = !prev;
        if (next) {
          requestAnimationFrame(() => panelRef.current?.focus());
        }
        return next;
      });
    };
    window.addEventListener(FISEHA_SHORTCUT_CALCULATOR_EVENT, handleToggle);
    return () => window.removeEventListener(FISEHA_SHORTCUT_CALCULATOR_EVENT, handleToggle);
  }, []);

  // Dragging handlers for both open panel and minimized pill
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.hasMoved) {
        const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        if (drag.target === "minimized" && dist < 4) return;
        drag.hasMoved = true;
      }
      const next = clampPosition(
        {
          x: e.clientX - drag.offsetX,
          y: e.clientY - drag.offsetY,
        },
        drag.width,
        drag.height
      );
      if (drag.target === "minimized") {
        setMinPosition(next);
      } else {
        setPosition(next);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (drag.target === "minimized" && drag.hasMoved) {
        justDraggedMinimizedRef.current = true;
      }
      dragStateRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, []);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragStateRef.current = {
      target: "panel",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      hasMoved: false,
    };
    panelRef.current?.focus();
  };

  const handleMinimizedPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const rect = minimizedRef.current?.getBoundingClientRect();
    if (!rect) return;
    justDraggedMinimizedRef.current = false;
    dragStateRef.current = {
      target: "minimized",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      hasMoved: false,
    };
  };

  // Arithmetic handlers
  const handleAllClear = useCallback(() => {
    setDisplayValue("0");
    setStoredValue(null);
    setPendingOperator(null);
    setAwaitingNextOperand(false);
    setLastRepeatOp(null);
    setLastRepeatVal(null);
    setExpression("");
  }, []);

  const handleBackspace = useCallback(() => {
    if (displayValue === "Error") {
      handleAllClear();
      return;
    }
    if (awaitingNextOperand) return;
    setDisplayValue((prev) => {
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith("-"))) {
        return "0";
      }
      return prev.slice(0, -1);
    });
  }, [displayValue, awaitingNextOperand, handleAllClear]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (displayValue === "Error") {
        setDisplayValue(digit);
        setStoredValue(null);
        setPendingOperator(null);
        setAwaitingNextOperand(false);
        setExpression("");
        return;
      }
      if (awaitingNextOperand) {
        if (!pendingOperator) {
          setExpression("");
          setLastRepeatOp(null);
          setLastRepeatVal(null);
        }
        setDisplayValue(digit);
        setAwaitingNextOperand(false);
        return;
      }
      setDisplayValue((prev) => {
        if (prev === "0") return digit;
        if (prev.replace(/[-.]/g, "").length >= 14) return prev;
        return prev + digit;
      });
    },
    [displayValue, awaitingNextOperand, pendingOperator]
  );

  const handleDecimal = useCallback(() => {
    if (displayValue === "Error") {
      setDisplayValue("0.");
      setStoredValue(null);
      setPendingOperator(null);
      setAwaitingNextOperand(false);
      setExpression("");
      return;
    }
    if (awaitingNextOperand) {
      if (!pendingOperator) {
        setExpression("");
        setLastRepeatOp(null);
        setLastRepeatVal(null);
      }
      setDisplayValue("0.");
      setAwaitingNextOperand(false);
      return;
    }
    setDisplayValue((prev) => (prev.includes(".") ? prev : prev + "."));
  }, [displayValue, awaitingNextOperand, pendingOperator]);

  const handleToggleSign = useCallback(() => {
    if (displayValue === "Error" || displayValue === "0") return;
    setDisplayValue((prev) => (prev.startsWith("-") ? prev.slice(1) : "-" + prev));
  }, [displayValue]);

  const handlePercent = useCallback(() => {
    if (displayValue === "Error") return;
    const current = Number(displayValue);
    if (!Number.isFinite(current)) return;

    if (storedValue !== null && pendingOperator) {
      const pctValue =
        pendingOperator === "+" || pendingOperator === "-"
          ? storedValue * (current / 100)
          : current / 100;
      const cleaned = cleanFloat(pctValue);
      setDisplayValue(cleaned);
      setAwaitingNextOperand(false);
      setExpression(`${formatDisplayNumber(cleanFloat(storedValue))} ${pendingOperator} ${formatDisplayNumber(cleanFloat(current))}%`);
    } else {
      const cleaned = cleanFloat(current / 100);
      setDisplayValue(cleaned);
      setAwaitingNextOperand(true);
      setExpression(`${formatDisplayNumber(cleanFloat(current))}%`);
    }
  }, [displayValue, storedValue, pendingOperator]);

  const handleOperator = useCallback(
    (nextOp: Operator) => {
      if (displayValue === "Error") {
        setDisplayValue("0");
        setStoredValue(0);
        setPendingOperator(nextOp);
        setAwaitingNextOperand(true);
        setExpression(`0 ${nextOp}`);
        return;
      }

      const current = Number(displayValue);
      if (!Number.isFinite(current)) return;

      if (storedValue === null) {
        setStoredValue(current);
        setPendingOperator(nextOp);
        setAwaitingNextOperand(true);
        setLastRepeatOp(null);
        setLastRepeatVal(null);
        setExpression(`${formatDisplayNumber(cleanFloat(current))} ${nextOp}`);
        return;
      }

      if (awaitingNextOperand && pendingOperator) {
        setPendingOperator(nextOp);
        setExpression(`${formatDisplayNumber(cleanFloat(storedValue))} ${nextOp}`);
        return;
      }

      const opToRun = pendingOperator || nextOp;
      const result = evaluateBinary(storedValue, opToRun, current);
      if (result === "Error") {
        setDisplayValue("Error");
        setStoredValue(null);
        setPendingOperator(null);
        setAwaitingNextOperand(true);
        setExpression(`${formatDisplayNumber(cleanFloat(storedValue))} ${opToRun} ${formatDisplayNumber(cleanFloat(current))}`);
        return;
      }

      const cleaned = cleanFloat(result);
      setDisplayValue(cleaned);
      setStoredValue(Number(cleaned));
      setPendingOperator(nextOp);
      setAwaitingNextOperand(true);
      setExpression(`${formatDisplayNumber(cleaned)} ${nextOp}`);
    },
    [displayValue, storedValue, pendingOperator, awaitingNextOperand]
  );

  const handleEquals = useCallback(() => {
    if (displayValue === "Error") return;
    const current = Number(displayValue);
    if (!Number.isFinite(current)) return;

    if (storedValue !== null && pendingOperator) {
      const result = evaluateBinary(storedValue, pendingOperator, current);
      if (result === "Error") {
        setDisplayValue("Error");
        setStoredValue(null);
        setPendingOperator(null);
        setAwaitingNextOperand(true);
        setExpression(`${formatDisplayNumber(cleanFloat(storedValue))} ${pendingOperator} ${formatDisplayNumber(cleanFloat(current))} =`);
        return;
      }
      const cleaned = cleanFloat(result);
      setExpression(
        `${formatDisplayNumber(cleanFloat(storedValue))} ${pendingOperator} ${formatDisplayNumber(cleanFloat(current))} =`
      );
      setLastRepeatOp(pendingOperator);
      setLastRepeatVal(current);
      setDisplayValue(cleaned);
      setStoredValue(null);
      setPendingOperator(null);
      setAwaitingNextOperand(true);
      return;
    }

    if (lastRepeatOp && lastRepeatVal !== null) {
      const result = evaluateBinary(current, lastRepeatOp, lastRepeatVal);
      if (result === "Error") {
        setDisplayValue("Error");
        setAwaitingNextOperand(true);
        return;
      }
      const cleaned = cleanFloat(result);
      setExpression(
        `${formatDisplayNumber(cleanFloat(current))} ${lastRepeatOp} ${formatDisplayNumber(cleanFloat(lastRepeatVal))} =`
      );
      setDisplayValue(cleaned);
      setAwaitingNextOperand(true);
    }
  }, [displayValue, storedValue, pendingOperator, lastRepeatOp, lastRepeatVal]);

  const handleCopyResult = useCallback(() => {
    if (displayValue === "Error") return;
    const rawValue = displayValue.endsWith(".") ? displayValue.slice(0, -1) : displayValue;
    copyReceiptText(rawValue, `Copied ${formatDisplayNumber(rawValue)} to clipboard.`);
    setCopiedRecently(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedRecently(false), 1400);
  }, [displayValue]);

  const handleVatFieldChange = useCallback((field: VatFieldKey, rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setVatValues({
        beforeVat: "",
        vat: "",
        total: "",
        withholding: "",
        netPay: "",
      });
      return;
    }

    // Allow partial decimal typing like "." or "12."
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || trimmed === "-" || trimmed === ".") {
      setVatValues({
        beforeVat: field === "beforeVat" ? rawInput : "",
        vat: field === "vat" ? rawInput : "",
        total: field === "total" ? rawInput : "",
        withholding: field === "withholding" ? rawInput : "",
        netPay: field === "netPay" ? rawInput : "",
      });
      return;
    }

    let beforeVat = 0;
    if (field === "beforeVat") {
      beforeVat = parsed;
    } else if (field === "vat") {
      beforeVat = parsed / 0.15;
    } else if (field === "total") {
      beforeVat = parsed / 1.15;
    } else if (field === "withholding") {
      beforeVat = parsed === 0 ? 0 : parsed / 0.03;
    } else {
      // Withholding (3% of Before VAT) only applies when Before VAT > 20,000 (Total > 23,000)
      beforeVat = parsed > WHT_THRESHOLD * 1.15 ? parsed / 1.12 : parsed / 1.15;
    }

    const vat = beforeVat * 0.15;
    const total = beforeVat * 1.15;
    const appliesWht = beforeVat > WHT_THRESHOLD;
    const withholding = appliesWht ? beforeVat * 0.03 : 0;
    const netPay = field === "withholding" && parsed > 0 ? total - parsed : total - withholding;

    setVatValues({
      beforeVat: field === "beforeVat" ? rawInput : formatVatCalculatedValue(beforeVat),
      vat: field === "vat" ? rawInput : formatVatCalculatedValue(vat),
      total: field === "total" ? rawInput : formatVatCalculatedValue(total),
      withholding: field === "withholding" ? rawInput : formatVatCalculatedValue(withholding),
      netPay: field === "netPay" ? rawInput : formatVatCalculatedValue(netPay),
    });
  }, []);

  const handleClearVat = useCallback(() => {
    setVatValues({
      beforeVat: "",
      vat: "",
      total: "",
      withholding: "",
      netPay: "",
    });
  }, []);

  const handleCopyVatField = useCallback((field: VatFieldKey, value: string) => {
    if (!value.trim()) return;
    copyReceiptText(value.trim(), `Copied ${value.trim()} to clipboard.`);
    setCopiedVatKey(field);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedVatKey(null), 1400);
  }, []);

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey) return;

    const target = e.target as HTMLElement | null;
    const isInputFocused =
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      return;
    }

    if (mode === "vat" || isInputFocused) {
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
      e.preventDefault();
      e.stopPropagation();
      handleCopyResult();
      return;
    }

    if (e.ctrlKey || e.metaKey) return;

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      handleDigit(e.key);
      return;
    }

    if (e.key === "." || e.key === ",") {
      e.preventDefault();
      e.stopPropagation();
      handleDecimal();
      return;
    }

    if (e.key === "+") {
      e.preventDefault();
      e.stopPropagation();
      handleOperator("+");
      return;
    }

    if (e.key === "-") {
      e.preventDefault();
      e.stopPropagation();
      handleOperator("-");
      return;
    }

    if (e.key === "*" || e.key.toLowerCase() === "x") {
      e.preventDefault();
      e.stopPropagation();
      handleOperator("×");
      return;
    }

    if (e.key === "/") {
      e.preventDefault();
      e.stopPropagation();
      handleOperator("÷");
      return;
    }

    if (e.key === "%") {
      e.preventDefault();
      e.stopPropagation();
      handlePercent();
      return;
    }

    if (e.key === "Enter" || e.key === "=") {
      e.preventDefault();
      e.stopPropagation();
      handleEquals();
      return;
    }

    if (e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      handleBackspace();
      return;
    }

    if (e.key === "Delete" || e.key.toLowerCase() === "c") {
      e.preventDefault();
      e.stopPropagation();
      handleAllClear();
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
    }
  };

  const formattedDisplay = formatDisplayNumber(displayValue);

  // Minimized Draggable Button
  if (!isOpen) {
    const hasNonZeroValue = displayValue !== "0" && displayValue !== "Error";
    const minPosStyle: React.CSSProperties | undefined = minPosition
      ? { left: `${minPosition.x}px`, top: `${minPosition.y}px` }
      : undefined;
    return (
      <button
        ref={minimizedRef}
        type="button"
        onPointerDown={handleMinimizedPointerDown}
        onClick={() => {
          if (justDraggedMinimizedRef.current) {
            justDraggedMinimizedRef.current = false;
            return;
          }
          setIsOpen(true);
          requestAnimationFrame(() => panelRef.current?.focus());
        }}
        style={minPosStyle}
        title={`Drag to move · Click to open Calculator (${toggleShortcutHint})`}
        aria-label="Open Floating Calculator"
        className={`fixed z-[70] print:hidden no-print inline-flex items-center gap-2 px-3.5 py-2 rounded border border-slate-700 bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-grab active:cursor-grabbing touch-none select-none whitespace-nowrap focus-visible:outline-2 focus-visible:outline-slate-900 ${
          minPosition ? "" : "right-4 bottom-[68px] sm:bottom-4"
        }`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <line x1="8" y1="6" x2="16" y2="6" />
          <line x1="8" y1="11" x2="8.01" y2="11" />
          <line x1="12" y1="11" x2="12.01" y2="11" />
          <line x1="16" y1="11" x2="16.01" y2="11" />
          <line x1="8" y1="15" x2="8.01" y2="15" />
          <line x1="12" y1="15" x2="12.01" y2="15" />
          <line x1="16" y1="15" x2="16.01" y2="15" />
          <line x1="8" y1="19" x2="8.01" y2="19" />
          <line x1="12" y1="19" x2="16" y2="19" />
        </svg>
        <span>Calculator</span>
        {hasNonZeroValue && (
          <>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="font-mono tabular-nums text-emerald-300">{formattedDisplay}</span>
          </>
        )}
      </button>
    );
  }

  // Expanded Draggable Floating Calculator
  const posStyle: React.CSSProperties = position
    ? { left: `${position.x}px`, top: `${position.y}px` }
    : { right: "16px", bottom: "16px" };

  return (
    <div
      ref={panelRef}
      tabIndex={0}
      role="region"
      aria-label="Floating Calculator"
      onKeyDown={handlePanelKeyDown}
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLInputElement)) {
          panelRef.current?.focus();
        }
      }}
      style={posStyle}
      className={`fixed z-[70] print:hidden no-print max-w-[calc(100vw-16px)] rounded border-2 border-slate-900 bg-white text-slate-950 select-none focus:outline-none ${
        mode === "vat" ? "w-[320px]" : "w-[296px]"
      }`}
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 text-white cursor-move touch-none"
        title="Drag to move calculator"
      >
        <div className="flex items-center gap-2 min-w-0">
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
            className="text-slate-400 shrink-0"
          >
            <circle cx="4" cy="3" r="1.4" />
            <circle cx="10" cy="3" r="1.4" />
            <circle cx="4" cy="8" r="1.4" />
            <circle cx="10" cy="8" r="1.4" />
            <circle cx="4" cy="13" r="1.4" />
            <circle cx="10" cy="13" r="1.4" />
          </svg>
          <span className="text-xs font-bold tracking-wide whitespace-nowrap">Calculator</span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setIsOpen(false)}
          aria-label="Minimize calculator"
          title="Minimize to bottom corner (Esc)"
          className="px-2 py-1 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap"
        >
          Minimize
        </button>
      </div>

      {/* Mode Switch Bar: Standard Calculator <-> VAT & Withholding 3% */}
      <div className="grid grid-cols-2 gap-1 p-1.5 bg-slate-100 border-b border-slate-300">
        <button
          type="button"
          onClick={() => setMode("calc")}
          className={`py-1 px-2 rounded text-xs font-bold cursor-pointer border ${
            mode === "calc"
              ? "bg-slate-900 text-white border-slate-900"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
          }`}
        >
          Basic Calc
        </button>
        <button
          type="button"
          onClick={() => setMode("vat")}
          className={`py-1 px-2 rounded text-xs font-bold cursor-pointer border ${
            mode === "vat"
              ? "bg-slate-900 text-white border-slate-900"
              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
          }`}
        >
          VAT &amp; WHT (3%)
        </button>
      </div>

      {mode === "calc" ? (
        <>
          {/* Numeric Display & One-Click Copy */}
          <div className="px-3 py-2.5 bg-white border-b border-slate-300 space-y-1">
            <div className="flex items-center justify-between gap-2 min-h-[22px]">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                {expression || "\u00A0"}
              </span>
              <button
                type="button"
                onClick={handleCopyResult}
                disabled={displayValue === "Error"}
                title="Copy result to clipboard (Ctrl+C)"
                className="shrink-0 px-2 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-bold text-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedRecently ? "Copied" : "Copy"}
              </button>
            </div>
            <div
              className="text-2xl font-black font-mono tabular-nums text-slate-950 text-right truncate leading-tight"
              aria-live="polite"
            >
              {formattedDisplay}
            </div>
          </div>

          {/* Standard Keypad: AC, Backspace, %, /, 7-9 x, 4-6 -, 1-3 +, +/- 0 . = */}
          <div className="grid grid-cols-4 gap-1.5 p-2.5 bg-white">
            <button
              type="button"
              onClick={handleAllClear}
              title="All Clear (C or Delete)"
              className="min-h-[42px] rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-black cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              AC
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              title="Backspace"
              aria-label="Backspace"
              className="min-h-[42px] rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              ⌫
            </button>
            <button
              type="button"
              onClick={handlePercent}
              title="Percent (%)"
              className="min-h-[42px] rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              %
            </button>
            <button
              type="button"
              onClick={() => handleOperator("÷")}
              title="Divide (/)"
              className={`min-h-[42px] rounded border text-base font-black cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                pendingOperator === "÷" && awaitingNextOperand
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900"
              }`}
            >
              ÷
            </button>

            {["7", "8", "9"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="min-h-[42px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-950 text-base font-bold font-mono tabular-nums cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleOperator("×")}
              title="Multiply (x or *)"
              className={`min-h-[42px] rounded border text-base font-black cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                pendingOperator === "×" && awaitingNextOperand
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900"
              }`}
            >
              ×
            </button>

            {["4", "5", "6"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="min-h-[42px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-950 text-base font-bold font-mono tabular-nums cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleOperator("-")}
              title="Subtract (-)"
              className={`min-h-[42px] rounded border text-base font-black cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                pendingOperator === "-" && awaitingNextOperand
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900"
              }`}
            >
              −
            </button>

            {["1", "2", "3"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="min-h-[42px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-950 text-base font-bold font-mono tabular-nums cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleOperator("+")}
              title="Add (+)"
              className={`min-h-[42px] rounded border text-base font-black cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                pendingOperator === "+" && awaitingNextOperand
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900"
              }`}
            >
              +
            </button>

            <button
              type="button"
              onClick={handleToggleSign}
              title="Positive / Negative"
              className="min-h-[42px] rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 text-xs font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              +/−
            </button>
            <button
              type="button"
              onClick={() => handleDigit("0")}
              className="min-h-[42px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-950 text-base font-bold font-mono tabular-nums cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleDecimal}
              title="Decimal (.)"
              className="min-h-[42px] rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-950 text-base font-black font-mono cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              .
            </button>
            <button
              type="button"
              onClick={handleEquals}
              title="Equals (Enter)"
              className="min-h-[42px] rounded border border-slate-900 bg-slate-900 hover:bg-black text-white text-base font-black cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              =
            </button>
          </div>

          {/* Compact Keyboard Hint Bar */}
          <div className="px-3 py-1.5 border-t border-slate-200 bg-white text-[10px] text-slate-500 flex items-center justify-between gap-2">
            <span className="truncate">Keys: 0–9 + − × / % · Enter · Del: AC</span>
            <span className="font-mono shrink-0">{toggleShortcutHint}</span>
          </div>
        </>
      ) : (
        <div className="p-3 bg-white space-y-2.5 select-text">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-slate-600 leading-tight">
              Enter any one value to auto-calculate all fields:
            </p>
            <button
              type="button"
              onClick={handleClearVat}
              className="shrink-0 px-2 py-0.5 rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-black cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="space-y-2">
            {(
              [
                {
                  key: "beforeVat",
                  label: "Before VAT",
                  hint: "Taxable Base",
                },
                {
                  key: "vat",
                  label: "VAT (15%)",
                  hint: "15% of Before VAT",
                },
                {
                  key: "total",
                  label: "Total (Incl. VAT)",
                  hint: "Before VAT + VAT",
                },
                {
                  key: "withholding",
                  label: "Withholding (3%)",
                  hint: "Only if Before VAT > 20,000",
                },
                {
                  key: "netPay",
                  label: "Net Pay",
                  hint:
                    vatValues.beforeVat.trim() !== "" &&
                    Number.isFinite(Number(vatValues.beforeVat)) &&
                    Number(vatValues.beforeVat) <= WHT_THRESHOLD &&
                    Number(vatValues.withholding || 0) === 0
                      ? "No WHT deducted (≤ 20,000)"
                      : "Total − Withholding",
                },
              ] as const
            ).map((field) => {
              const val = vatValues[field.key];
              const isNetPay = field.key === "netPay";
              return (
                <div key={field.key} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`vat-calc-${field.key}`}
                      className={`text-[11px] font-bold ${
                        isNetPay ? "text-slate-950" : "text-slate-700"
                      }`}
                    >
                      {field.label}
                    </label>
                    <span className="text-[10px] text-slate-500">{field.hint}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      id={`vat-calc-${field.key}`}
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={val}
                      onChange={(e) => handleVatFieldChange(field.key, e.target.value)}
                      className={`fiseha-input h-8 text-xs font-mono font-bold tabular-nums text-right ${
                        isNetPay ? "border-slate-900 bg-slate-50 text-slate-950" : ""
                      }`}
                    />
                    <button
                      type="button"
                      disabled={!val.trim()}
                      onClick={() => handleCopyVatField(field.key, val)}
                      title={`Copy ${field.label}`}
                      className="shrink-0 px-2 h-8 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-bold text-slate-800 cursor-pointer"
                    >
                      {copiedVatKey === field.key ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-1.5 border-t border-slate-200 text-[10px] text-slate-500 flex items-center justify-between gap-2">
            <span>VAT 15% · WHT 3% above 20,000</span>
            <span className="font-mono shrink-0">{toggleShortcutHint}</span>
          </div>
        </div>
      )}
    </div>
  );
}
