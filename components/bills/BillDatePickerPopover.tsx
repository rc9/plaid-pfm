"use client";

import React, { useState, useEffect, useMemo } from "react";
import { X, Calendar, Lock, UserCheck, RotateCcw, Check } from "lucide-react";
import { EnrichedBillItem } from "@/services/bills.service";

interface BillDatePickerPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  bill: EnrichedBillItem;
  onSaveDueDate: (newDueDate: string | null) => Promise<void> | void;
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

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function BillDatePickerPopover({
  isOpen,
  onClose,
  bill,
  onSaveDueDate,
}: BillDatePickerPopoverProps) {
  // Parse the base date that this popover was opened with (bill's effective due date)
  const effectiveDueDate = bill.dueDateOverride || bill.dueDate;

  const { year, month, yearStr, monthStr, defaultDay, isOrigInSameMonth } = useMemo(() => {
    const [yStr, mStr, dStr] = (effectiveDueDate || "").split("-");
    const y = parseInt(yStr || "2026", 10);
    const m = parseInt(mStr || "1", 10);
    const d = parseInt(dStr || "1", 10);

    const [origYStr, origMStr, origDStr] = (bill.dueDate || "").split("-");
    const origY = parseInt(origYStr || "2026", 10);
    const origM = parseInt(origMStr || "1", 10);
    const origD = parseInt(origDStr || "1", 10);

    return {
      year: y,
      month: m,
      yearStr: yStr,
      monthStr: mStr,
      defaultDay: origD,
      isOrigInSameMonth: origY === y && origM === m,
      initialDay: d,
    };
  }, [effectiveDueDate, bill.dueDate]);

  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [saving, setSaving] = useState<boolean>(false);

  // Initialize selected day whenever the popover opens or bill changes
  useEffect(() => {
    if (isOpen && effectiveDueDate) {
      const parts = effectiveDueDate.split("-");
      const d = parseInt(parts[2] || "1", 10);
      setSelectedDay(d);
    }
  }, [isOpen, effectiveDueDate]);

  // Handle escape key to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, saving]);

  // Days in month and starting weekday (0 = Sun, 6 = Sat)
  const { totalDays, firstDayOfWeek } = useMemo(() => {
    const days = new Date(year, month, 0).getDate();
    const firstDay = new Date(year, month - 1, 1).getDay();
    return { totalDays: days, firstDayOfWeek: firstDay };
  }, [year, month]);

  const monthName = MONTH_NAMES[month - 1] || "";

  // Formatted date preview
  const formattedSelectedDate = useMemo(() => {
    if (!year || !month || !selectedDay) return "";
    const dateObj = new Date(year, month - 1, selectedDay);
    const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dateObj.getDay()];
    return `${weekday}, ${monthName} ${selectedDay}, ${year}`;
  }, [year, month, selectedDay, monthName]);

  const isCurrentSelectionOriginal = isOrigInSameMonth && selectedDay === defaultDay;
  const hasActiveOverride = Boolean(bill.dueDateOverride);

  const handleSelectDay = (dayNum: number) => {
    setSelectedDay(dayNum);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      // If user selected the original statement due date, clear the override (pass null)
      if (isOrigInSameMonth && selectedDay === defaultDay) {
        await onSaveDueDate(null);
      } else {
        const paddedDay = String(selectedDay).padStart(2, "0");
        const newDueDateStr = `${yearStr}-${monthStr}-${paddedDay}`;
        await onSaveDueDate(newDueDateStr);
      }
      onClose();
    } catch (err) {
      console.error("Failed to save bill due date:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    try {
      setSaving(true);
      await onSaveDueDate(null);
      onClose();
    } catch (err) {
      console.error("Failed to reset bill due date:", err);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={saving ? undefined : onClose}
    >
      <div
        className="w-full sm:max-w-sm bg-[#0D111F] border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl flex flex-col space-y-4 text-white overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="due-day-picker-title"
      >
        {/* Mobile handle */}
        <div className="sm:hidden w-12 h-1.5 bg-white/20 rounded-full mx-auto shrink-0 mb-1" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 id="due-day-picker-title" className="text-base font-bold text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-400" />
              Adjust Due Day
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Select which day in this billing cycle your bill is due
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer disabled:opacity-50"
            aria-label="Close date picker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Locked Month Indicator */}
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">
              {monthName} {year}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300 bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 rounded-full">
              <Lock className="w-2.5 h-2.5" />
              Month locked
            </span>
          </div>
          {isOrigInSameMonth && (
            <span className="text-[11px] text-slate-400">
              Default: <strong className="text-slate-300">{defaultDay}th</strong>
            </span>
          )}
        </div>

        {/* Calendar Grid */}
        <div className="space-y-1.5">
          {/* Weekday headers */}
          <div className="grid grid-cols-7 text-center">
            {WEEKDAY_NAMES.map((name) => (
              <div key={name} className="text-[11px] font-semibold text-slate-400 py-1">
                {name}
              </div>
            ))}
          </div>

          {/* Days */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {/* Blank cells for offset */}
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <div key={`blank-${idx}`} className="h-9 w-9 sm:h-10 sm:w-10 mx-auto" />
            ))}

            {/* Month Day Buttons */}
            {Array.from({ length: totalDays }, (_, i) => i + 1).map((dayNum) => {
              const isSelected = selectedDay === dayNum;
              const isOrig = isOrigInSameMonth && dayNum === defaultDay;

              return (
                <button
                  key={dayNum}
                  type="button"
                  onClick={() => handleSelectDay(dayNum)}
                  className={`h-9 w-9 sm:h-10 sm:w-10 mx-auto rounded-xl flex flex-col items-center justify-center text-xs font-semibold transition-all relative cursor-pointer ${
                    isSelected
                      ? "bg-cyan-500 text-white shadow-lg shadow-cyan-500/30 ring-2 ring-cyan-300"
                      : isOrig
                      ? "bg-purple-500/15 text-purple-200 border border-purple-500/35 hover:bg-purple-500/25"
                      : "text-slate-300 hover:text-white hover:bg-white/10"
                  }`}
                  aria-label={`${monthName} ${dayNum}, ${year}`}
                  aria-pressed={isSelected}
                >
                  <span>{dayNum}</span>
                  {/* Subtle marker for the original statement due date if not selected */}
                  {isOrig && !isSelected && (
                    <span
                      className="w-1 h-1 rounded-full bg-purple-400 absolute bottom-1"
                      title="Default statement due date"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Summary */}
        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Target Due Date</span>
            {isCurrentSelectionOriginal ? (
              <span className="text-[11px] text-slate-400">Default statement date</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-300 bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 rounded-full">
                <UserCheck className="w-2.5 h-2.5" />
                Manual override
              </span>
            )}
          </div>
          <div className="text-sm font-bold text-white flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="truncate">{formattedSelectedDate}</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          {/* Reset button if an override is active or a different day is selected */}
          {(hasActiveOverride || !isCurrentSelectionOriginal) && (
            <button
              type="button"
              disabled={saving}
              onClick={handleResetToDefault}
              className="px-3 py-2.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 shrink-0"
              title="Reset to default statement due date"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 text-center"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {saving ? (
              <span>Saving...</span>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>Save Date</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
