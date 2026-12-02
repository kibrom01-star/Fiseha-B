import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  ETHIOPIAN_MONTHS,
  toEthiopianDate,
  ethiopianToISODate,
  formatEthiopianDate,
  getDaysInEthiopianMonth,
  EthiopianDate,
} from "../../lib/ethiopianCalendar";

export interface EthiopianDateInputProps {
  value: string; // ISO date string: YYYY-MM-DD
  onChange: (isoDate: string) => void;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  compact?: boolean;
  id?: string;
  name?: string;
  helperText?: string;
}

export const EthiopianDateInput: React.FC<EthiopianDateInputProps> = ({
  value,
  onChange,
  label,
  required = false,
  disabled = false,
  className = "",
  compact = false,
  id,
  name,
  helperText,
}) => {
  // Ethiopian Calendar (EC) is the main calendar system
  const [calendarMode, setCalendarMode] = useState<"EC" | "GC">(() => {
    try {
      const saved = localStorage.getItem("fiseha_calendar_mode");
      return saved === "GC" ? "GC" : "EC";
    } catch {
      return "EC";
    }
  });

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const validIso = useMemo(() => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return new Date().toISOString().split("T")[0];
    }
    return value;
  }, [value]);

  const ethDate = useMemo<EthiopianDate>(() => {
    return toEthiopianDate(validIso);
  }, [validIso]);

  const [browseYear, setBrowseYear] = useState<number>(ethDate.year);
  const [browseMonth, setBrowseMonth] = useState<number>(ethDate.month);

  useEffect(() => {
    setBrowseYear(ethDate.year);
    setBrowseMonth(ethDate.month);
  }, [ethDate.year, ethDate.month]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [isOpen]);

  const switchMode = (mode: "EC" | "GC") => {
    setCalendarMode(mode);
    try {
      localStorage.setItem("fiseha_calendar_mode", mode);
    } catch {
      // ignore
    }
  };

  const handleSelectEthiopianDay = (day: number) => {
    try {
      const iso = ethiopianToISODate(browseYear, browseMonth, day);
      onChange(iso);
      setIsOpen(false);
    } catch (err) {
      console.error("Failed to convert Ethiopian date:", err);
    }
  };

  const handleSetToday = () => {
    const todayIso = new Date().toISOString().split("T")[0];
    onChange(todayIso);
    const todayEth = toEthiopianDate(todayIso);
    setBrowseYear(todayEth.year);
    setBrowseMonth(todayEth.month);
    setIsOpen(false);
  };

  const prevMonth = () => {
    if (browseMonth === 1) {
      setBrowseMonth(13);
      setBrowseYear((y) => y - 1);
    } else {
      setBrowseMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (browseMonth === 13) {
      setBrowseMonth(1);
      setBrowseYear((y) => y + 1);
    } else {
      setBrowseMonth((m) => m + 1);
    }
  };

  const daysInCurrentEthMonth = getDaysInEthiopianMonth(browseYear, browseMonth);
  const currentMonthInfo = ETHIOPIAN_MONTHS[browseMonth - 1] || ETHIOPIAN_MONTHS[0];
  const todayEth = toEthiopianDate(new Date());

  const yearOptions = useMemo(() => {
    const current = todayEth.year;
    const years = [];
    for (let y = current - 10; y <= current + 6; y++) {
      years.push(y);
    }
    return years;
  }, [todayEth.year]);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor={id} className="text-xs font-semibold text-slate-700">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => switchMode("EC")}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                calendarMode === "EC"
                  ? "bg-amber-600 text-white font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Ethiopian Calendar (Main)"
            >
              E.C.
            </button>
            <button
              type="button"
              onClick={() => switchMode("GC")}
              className={`px-2 py-0.5 rounded cursor-pointer ${
                calendarMode === "GC"
                  ? "bg-indigo-700 text-white font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Gregorian Calendar"
            >
              G.C.
            </button>
          </div>
        </div>
      )}

      {calendarMode === "EC" ? (
        <div>
          <button
            type="button"
            id={id}
            name={name}
            disabled={disabled}
            onClick={() => setIsOpen(!isOpen)}
            className={`w-full flex items-center justify-between gap-2 rounded border border-slate-400 bg-white text-left focus:outline-hidden focus:ring-1 focus:ring-slate-900 ${
              compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-sm"
            } ${disabled ? "opacity-60 cursor-not-allowed bg-slate-100" : "hover:border-slate-600"}`}
          >
            <div className="flex items-center gap-2 truncate">
              <span className="text-amber-700 font-bold text-[11px]">E.C.</span>
              <span className="font-semibold text-slate-800">
                {formatEthiopianDate(validIso, "en")}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 text-slate-500">
              <span className="text-[11px] font-bold px-1 border border-slate-300 rounded bg-slate-50">
                {isOpen ? "[-]" : "[+]"}
              </span>
            </div>
          </button>

          {isOpen && (
            <div className="absolute z-50 mt-1 w-72 sm:w-80 bg-white border border-slate-400 rounded p-3">
              <div className="flex items-center justify-between gap-1 pb-2 border-b border-slate-200">
                <button
                  type="button"
                  onClick={prevMonth}
                  className="px-2 py-1 rounded border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                  title="Previous month"
                >
                  &lt;
                </button>

                <select
                  value={browseMonth}
                  onChange={(e) => setBrowseMonth(Number(e.target.value))}
                  className="text-xs font-bold bg-white border border-slate-300 text-slate-800 rounded px-2 py-1 cursor-pointer"
                >
                  {ETHIOPIAN_MONTHS.map((m) => (
                    <option key={m.index} value={m.index}>
                      {m.index}. {m.nameEn}
                    </option>
                  ))}
                </select>

                <select
                  value={browseYear}
                  onChange={(e) => setBrowseYear(Number(e.target.value))}
                  className="text-xs font-bold bg-white border border-slate-300 text-slate-800 rounded px-2 py-1 cursor-pointer"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y} E.C.
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={nextMonth}
                  className="px-2 py-1 rounded border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                  title="Next month"
                >
                  &gt;
                </button>
              </div>

              <div className="text-[11px] text-center text-slate-600 py-1.5 font-medium">
                {currentMonthInfo.nameEn} ({browseYear} E.C.) • {daysInCurrentEthMonth} Days
              </div>

              <div className="grid grid-cols-6 gap-1 py-1">
                {Array.from({ length: daysInCurrentEthMonth }, (_, i) => i + 1).map((day) => {
                  const isSelected =
                    ethDate.year === browseYear &&
                    ethDate.month === browseMonth &&
                    ethDate.day === day;
                  const isToday =
                    todayEth.year === browseYear &&
                    todayEth.month === browseMonth &&
                    todayEth.day === day;

                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => handleSelectEthiopianDay(day)}
                      className={`h-7 rounded text-xs font-medium flex items-center justify-center border cursor-pointer ${
                        isSelected
                          ? "bg-amber-600 border-amber-700 text-white font-bold"
                          : isToday
                          ? "border-amber-600 text-amber-700 bg-amber-50 font-bold"
                          : "border-transparent text-slate-700 hover:bg-slate-100 hover:border-slate-300"
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 mt-2 border-t border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={handleSetToday}
                  className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  Today
                </button>
                <div className="text-[11px] text-slate-600 font-mono">
                  G.C.: {validIso}
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-2 py-1 rounded border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1">
          <div className="relative">
            <input
              type="date"
              id={id}
              name={name}
              value={validIso}
              disabled={disabled}
              required={required}
              onChange={(e) => onChange(e.target.value)}
              className={`w-full rounded border border-slate-400 bg-white text-slate-900 focus:outline-hidden focus:ring-1 focus:ring-slate-900 ${
                compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-sm"
              } ${disabled ? "opacity-60 cursor-not-allowed bg-slate-100" : ""}`}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-600 px-1">
            <span>
              E.C.: <span className="font-semibold text-slate-800">{formatEthiopianDate(validIso, "en")}</span>
            </span>
            <button
              type="button"
              onClick={() => switchMode("EC")}
              className="text-amber-700 hover:underline font-medium cursor-pointer"
            >
              Switch to Ethiopian Calendar
            </button>
          </div>
        </div>
      )}

      {helperText && (
        <p className="mt-1 text-[11px] text-slate-500">{helperText}</p>
      )}
    </div>
  );
};

export default EthiopianDateInput;
