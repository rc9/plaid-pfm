"use client";

import React from "react";
import { formatCurrency, formatWholeDollar } from "@/lib/format";
import { EnrichedBillItem } from "@/services/bills.service";
import { getBillDotColorClass } from "./BillStatusBadge";

export interface CalendarDayItem {
  dateStr: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  bills: EnrichedBillItem[];
}

interface BillsCalendarGridProps {
  calendarDays: CalendarDayItem[];
  onSelectDate: (dateStr: string) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function BillsCalendarGrid({
  calendarDays,
  onSelectDate,
}: BillsCalendarGridProps) {
  return (
    <div className="rounded-2xl glass-card border border-white/10 overflow-hidden shadow-xl">
      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-white/10 bg-[#0E1222]/80 text-center text-xs font-semibold text-slate-400 py-3">
        {WEEKDAYS.map((day) => (
          <div key={day}>{day}</div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 auto-rows-fr gap-px bg-white/5">
        {calendarDays.map((day) => {
          const hasBills = day.bills.length > 0;
          const hasOverdue = day.bills.some((b) => b.status === "overdue" && !b.isPaid);
          const hasDueSoon = day.bills.some(
            (b) => (b.status === "due_soon" || b.status === "due_today") && !b.isPaid
          );
          const allPaid = hasBills && day.bills.every((b) => b.isPaid);

          return (
            <div
              key={day.dateStr}
              onClick={() => onSelectDate(day.dateStr)}
              className={`min-h-[52px] sm:min-h-[110px] p-1 sm:p-2 bg-[#0F1424] transition-all cursor-pointer flex flex-col justify-between hover:bg-[#151C33] relative ${
                !day.isCurrentMonth ? "opacity-35" : ""
              } ${
                day.isSelected ? "ring-2 ring-cyan-400 ring-inset bg-[#141B32]" : ""
              }`}
            >
              <div className="flex items-center justify-center sm:justify-between w-full">
                <span
                  className={`text-xs sm:text-sm font-semibold rounded-full w-6 h-6 flex items-center justify-center ${
                    day.isToday
                      ? "bg-cyan-500 text-white shadow-md shadow-cyan-500/30"
                      : day.isSelected
                      ? "text-cyan-300"
                      : "text-slate-300"
                  }`}
                >
                  {day.dayNumber}
                </span>
                {hasBills && (
                  <div className="hidden sm:flex items-center gap-1">
                    {hasOverdue && (
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-sm shadow-rose-500" />
                    )}
                    {hasDueSoon && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400" />
                    )}
                    {allPaid && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400" />
                    )}
                  </div>
                )}
              </div>

              {/* Mobile: dot of bill state instead of truncated text */}
              {hasBills && (
                <div className="flex sm:hidden items-center justify-center gap-1 mt-1">
                  {day.bills.slice(0, 3).map((bill) => (
                    <span
                      key={bill.id}
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${getBillDotColorClass(bill)}`}
                    />
                  ))}
                </div>
              )}

              {/* Desktop: Bills badges stack */}
              <div className="hidden sm:block mt-1 space-y-1 overflow-y-auto max-h-[65px] no-scrollbar">
                {day.bills.map((bill) => (
                  <div
                    key={bill.id}
                    className={`px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-medium truncate flex items-center justify-between border ${
                      bill.isPaid
                        ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300/80 line-through"
                        : bill.status === "overdue"
                        ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                        : bill.status === "due_soon" || bill.status === "due_today"
                        ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                        : "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                    }`}
                    title={`${bill.name}: ${formatCurrency(bill.statementAmount, { decimals: 2 })}`}
                  >
                    <span className="truncate mr-1">{bill.name.split(" ")[0]}</span>
                    <span className="shrink-0 font-bold">
                      {formatWholeDollar(bill.statementAmount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
