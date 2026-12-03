"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ChevronDown, X } from "lucide-react";

export interface DatePickerProps {
  value?: string; // Format: "YYYY-MM-DD"
  onChange: (dateStr: string) => void;
  placeholder?: string;
  min?: string; // Format: "YYYY-MM-DD"
  max?: string; // Format: "YYYY-MM-DD"
  disabled?: boolean;
  required?: boolean;
  className?: string;
  align?: "left" | "right";
  id?: string;
  name?: string;
  ariaLabel?: string;
  size?: "sm" | "md";
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_NAMES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

// Timezone-safe local parsing & formatting helpers
function parseYMD(str?: string): Date | null {
  if (!str) return null;
  const clean = str.split("T")[0];
  const parts = clean.split("-");
  if (parts.length === 3) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m, d);
    }
  }
  const fallback = new Date(str);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatManualDate(date: Date | null): string {
  if (!date) return "";
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

export default function DatePicker({
  value,
  onChange,
  placeholder = "Select date...",
  min,
  max,
  disabled = false,
  required = false,
  className = "",
  align = "left",
  id,
  name,
  ariaLabel = "Select Date",
  size = "md",
}: DatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [manualDate, setManualDate] = useState(() => formatManualDate(parseYMD(value)));
  const [manualError, setManualError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedDate = useMemo(() => parseYMD(value), [value]);
  const minDate = useMemo(() => parseYMD(min), [min]);
  const maxDate = useMemo(() => parseYMD(max), [max]);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  // View state: Year and Month shown on the calendar
  const [viewYear, setViewYear] = useState<number>(() => {
    return selectedDate ? selectedDate.getFullYear() : today.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    return selectedDate ? selectedDate.getMonth() : today.getMonth();
  });

  // Track mode: 'calendar' | 'month-picker' | 'year-picker'
  const [pickerMode, setPickerMode] = useState<"calendar" | "month" | "year">("calendar");

  // Keep view in sync when selectedDate changes from outside
  useEffect(() => {
    if (selectedDate) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [selectedDate]);

  useEffect(() => {
    setManualDate(formatManualDate(selectedDate));
    setManualError("");
  }, [selectedDate]);

  // Click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setPickerMode("calendar");
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && isOpen) {
        setIsOpen(false);
        setPickerMode("calendar");
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  const isDateDisabled = (date: Date) => {
    if (minDate && date < minDate) return true;
    if (maxDate && date > maxDate) return true;
    return false;
  };

  const handleSelectDay = (date: Date) => {
    if (isDateDisabled(date) || disabled) return;
    onChange(formatYMD(date));
    setIsOpen(false);
    setPickerMode("calendar");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange("");
  };

  const handleSelectToday = () => {
    if (isDateDisabled(today) || disabled) return;
    onChange(formatYMD(today));
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setIsOpen(false);
    setPickerMode("calendar");
  };

  const handleSelectTomorrow = () => {
    const tmr = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    if (isDateDisabled(tmr) || disabled) return;
    onChange(formatYMD(tmr));
    setViewYear(tmr.getFullYear());
    setViewMonth(tmr.getMonth());
    setIsOpen(false);
    setPickerMode("calendar");
  };

  const commitManualDate = () => {
    if (!manualDate.trim()) {
      setManualError("");
      onChange("");
      return;
    }
    const match = manualDate.trim().match(/^(\d{2})[-\/.](\d{2})[-\/.](\d{4})$/);
    if (!match) {
      setManualError("Use DD/MM/YYYY");
      return;
    }
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const parsed = new Date(year, month - 1, day);
    if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day || isDateDisabled(parsed)) {
      setManualError("Enter a valid date");
      return;
    }
    setManualError("");
    onChange(formatYMD(parsed));
    setIsOpen(false);
  };

  // Calendar matrix calculations
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const lastDayOfMonth = new Date(viewYear, viewMonth + 1, 0);

    const startingDayIndex = firstDayOfMonth.getDay(); // 0 (Sun) to 6 (Sat)
    const totalDaysInMonth = lastDayOfMonth.getDate();

    const days: Array<{
      date: Date;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSelected: boolean;
      isDisabled: boolean;
    }> = [];

    // Days from previous month
    const prevMonthLastDay = new Date(viewYear, viewMonth, 0).getDate();
    for (let i = startingDayIndex - 1; i >= 0; i--) {
      const dayNum = prevMonthLastDay - i;
      const d = new Date(viewYear, viewMonth - 1, dayNum);
      days.push({
        date: d,
        isCurrentMonth: false,
        isToday: formatYMD(d) === formatYMD(today),
        isSelected: selectedDate ? formatYMD(d) === formatYMD(selectedDate) : false,
        isDisabled: isDateDisabled(d),
      });
    }

    // Days in current month
    for (let i = 1; i <= totalDaysInMonth; i++) {
      const d = new Date(viewYear, viewMonth, i);
      days.push({
        date: d,
        isCurrentMonth: true,
        isToday: formatYMD(d) === formatYMD(today),
        isSelected: selectedDate ? formatYMD(d) === formatYMD(selectedDate) : false,
        isDisabled: isDateDisabled(d),
      });
    }

    // Fill remaining cells for standard 35 or 42 grid
    const targetLength = days.length <= 35 ? 35 : 42;
    const remaining = targetLength - days.length;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(viewYear, viewMonth + 1, i);
      days.push({
        date: d,
        isCurrentMonth: false,
        isToday: formatYMD(d) === formatYMD(today),
        isSelected: selectedDate ? formatYMD(d) === formatYMD(selectedDate) : false,
        isDisabled: isDateDisabled(d),
      });
    }

    return days;
  }, [viewYear, viewMonth, today, selectedDate, minDate, maxDate]);

  // Year options for fast jump
  const yearOptions = useMemo(() => {
    const currentYear = today.getFullYear();
    // Honour min/max when given; otherwise cover a full lifetime back (birth dates) and a few decades ahead.
    const first = Math.min(minDate ? minDate.getFullYear() : currentYear - 100, viewYear);
    const last = Math.max(maxDate ? maxDate.getFullYear() : currentYear + 30, viewYear);
    const list: number[] = [];
    for (let y = first; y <= last; y++) {
      list.push(y);
    }
    return list;
  }, [today, minDate, maxDate, viewYear]);

  // Open the year list already scrolled to the year being viewed, so earlier and later years are one scroll away.
  const selectedYearRef = (node: HTMLButtonElement | null) => {
    // Keep scrolling inside the year list. The default `scrollIntoView` behavior
    // may also scroll the page, which can make the bottom of the picker appear
    // clipped when the field is inside a long form.
    node?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <div ref={containerRef} className={`relative inline-block w-full ${className}`}>
      {/* Hidden input for HTML form validation & accessibility */}
      {required && (
        <input
          type="text"
          value={value || ""}
          required={required}
          name={name}
          id={id ? `${id}-value` : undefined}
          onChange={() => {}}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
      )}

      {/* Editable date field. The calendar is opened only with the calendar button. */}
      <div
        className={`group w-full flex items-center gap-2 ${size === "sm" ? "h-9 px-2.5 py-1 rounded-lg text-xs sm:text-sm" : "px-3.5 py-2.5 rounded-xl text-sm"} border transition-all duration-150 ${
          isOpen
            ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-white shadow-sm"
            : "border-slate-300 hover:border-slate-400 bg-white hover:bg-slate-50/50 shadow-2xs"
        } ${
          disabled
            ? "bg-slate-100 text-slate-400 cursor-not-allowed border-slate-200"
            : "cursor-pointer text-slate-900"
        }`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!disabled) {
              setIsOpen((prev) => !prev);
              setPickerMode("calendar");
            }
          }}
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          className={`${size === "sm" ? "w-5 h-5 rounded" : "w-7 h-7 rounded-lg"} shrink-0 flex items-center justify-center transition-colors ${
            selectedDate
              ? "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
              : "bg-slate-100 text-slate-500 hover:text-slate-700"
          } disabled:cursor-not-allowed`}
        >
          <CalendarIcon className="w-3.5 h-3.5" />
        </button>

        <input
          type="text"
          id={id}
          value={manualDate}
          placeholder={placeholder || "DD/MM/YYYY"}
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          aria-label={`${ariaLabel} (DD/MM/YYYY)`}
          onChange={(event) => {
            setManualDate(event.target.value.replace(/[^0-9./-]/g, "").slice(0, 10));
            setManualError("");
          }}
          onBlur={commitManualDate}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitManualDate();
            }
          }}
          className={`min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:text-slate-400 ${selectedDate ? "text-slate-900" : "text-slate-400"}`}
        />

        <div className="flex items-center gap-1 shrink-0">
          {selectedDate && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") handleClear(e as any);
              }}
              title="Clear date"
              className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition"
            >
              <X className="w-3 h-3" />
            </span>
          )}
        </div>
      </div>

      {/* Premium Calendar Popover */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Calendar date picker"
          className={`absolute top-full mt-2 z-50 box-border w-[min(320px,calc(100vw-1rem))] p-4 bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-2xl shadow-slate-900/15 animate-in fade-in zoom-in-95 duration-150 select-none ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {manualError && <p className="mb-3 text-[11px] font-medium text-rose-600">{manualError}</p>}
          {/* Header Bar */}
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100">
            {pickerMode === "calendar" ? (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPickerMode("month")}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-900 hover:text-indigo-600 hover:bg-indigo-50/80 rounded-lg transition flex items-center gap-1"
                  >
                    {MONTH_NAMES[viewMonth]}
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPickerMode("year")}
                    className="px-2 py-1 text-xs font-semibold text-slate-700 hover:text-indigo-600 hover:bg-indigo-50/80 rounded-lg transition flex items-center gap-1"
                  >
                    {viewYear}
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    title="Previous month"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition active:scale-95"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    title="Next month"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition active:scale-95"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-bold text-slate-900 px-1">
                  {pickerMode === "month" ? "Choose Month" : "Choose Year"}
                </span>
                <button
                  type="button"
                  onClick={() => setPickerMode("calendar")}
                  className="px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                >
                  Back to Days
                </button>
              </div>
            )}
          </div>

          {/* Body: Month Picker Mode */}
          {pickerMode === "month" && (
            <div className="grid grid-cols-3 gap-2 py-2">
              {MONTH_NAMES.map((name, idx) => {
                const isSelectedMonth = viewMonth === idx;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      setViewMonth(idx);
                      setPickerMode("calendar");
                    }}
                    className={`py-2 px-2 text-xs font-semibold rounded-xl transition ${
                      isSelectedMonth
                        ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                        : "text-slate-700 hover:bg-indigo-50 hover:text-indigo-600"
                    }`}
                  >
                    {name.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Body: Year Picker Mode */}
          {pickerMode === "year" && (
            <div className="wp-date-picker-year-grid grid min-h-0 grid-cols-4 gap-2 overflow-y-auto overscroll-contain py-2 pr-1 [max-height:14rem] [scrollbar-gutter:stable]">
              {yearOptions.map((y) => {
                const isSelectedYear = viewYear === y;
                return (
                  <button
                    key={y}
                    ref={isSelectedYear ? selectedYearRef : undefined}
                    type="button"
                    onClick={() => {
                      setViewYear(y);
                      setPickerMode("calendar");
                    }}
                    className={`py-2 px-1 text-xs font-semibold rounded-xl transition ${
                      isSelectedYear
                        ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                        : "text-slate-700 hover:bg-indigo-50 hover:text-indigo-600"
                    }`}
                  >
                    {y}
                  </button>
                );
              })}
            </div>
          )}

          {/* Body: Calendar Days Grid */}
          {pickerMode === "calendar" && (
            <>
              {/* Day of Week Headers */}
              <div className="grid grid-cols-7 gap-1 text-center mb-1">
                {WEEKDAY_NAMES.map((day) => (
                  <div
                    key={day}
                    className="text-xs font-bold uppercase tracking-wider text-slate-400 py-1"
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* Day Cells Grid */}
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((item, idx) => {
                  const dayNum = item.date.getDate();

                  let cellClasses =
                    "relative h-8 w-8 mx-auto flex items-center justify-center text-xs rounded-xl transition-all duration-100 ";

                  if (item.isDisabled) {
                    cellClasses += "text-slate-300 opacity-40 cursor-not-allowed line-through ";
                  } else if (item.isSelected) {
                    cellClasses +=
                      "bg-indigo-600 text-white font-bold shadow-md shadow-indigo-600/30 scale-105 z-10 ";
                  } else if (item.isToday) {
                    cellClasses +=
                      "font-bold text-indigo-600 bg-indigo-50/70 border border-indigo-200 hover:bg-indigo-100 cursor-pointer ";
                  } else if (!item.isCurrentMonth) {
                    cellClasses +=
                      "text-slate-300 hover:text-slate-600 hover:bg-slate-100/70 cursor-pointer ";
                  } else {
                    cellClasses +=
                      "text-slate-800 font-medium hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer active:scale-95 ";
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={item.isDisabled}
                      onClick={() => handleSelectDay(item.date)}
                      className={cellClasses}
                    >
                      <span>{dayNum}</span>
                      {item.isToday && !item.isSelected && (
                        <span className="absolute bottom-1 w-1 h-1 bg-indigo-600 rounded-full" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Bottom Quick Presets Bar */}
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectToday}
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectTomorrow}
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition"
                  >
                    Tomorrow
                  </button>
                </div>

                {selectedDate && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="px-2 py-1 text-xs font-medium text-slate-400 hover:text-rose-600 transition"
                  >
                    Clear
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
