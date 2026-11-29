"use client";

import React from "react";
import { Check } from "lucide-react";
import { formatCurrency, formatWholeDollar } from "@/lib/format";
import type { EnrichedBillItem } from "@/services/bills.service";
import { isLoanBill } from "@/domains/bills/utils";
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
          const hasPaid = day.bills.some((b) => b.isPaid);
          const hasUpcoming = day.bills.some((b) => !b.isPaid && b.status === "upcoming");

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
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-sm shadow-rose-500" title="Past due bill" />
                    )}
                    {hasDueSoon && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400" title="Becoming late soon" />
                    )}
                    {hasPaid && (
                      <span
                        className="w-2.5 h-2.5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center ring-1 ring-emerald-300/40 shadow-sm shadow-emerald-500/50 shrink-0"
                        title="Paid bill"
                      >
                        <Check className="w-2 h-2 stroke-[3.5]" />
                      </span>
                    )}
                    {hasUpcoming && !hasOverdue && !hasDueSoon && !hasPaid && (
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-sm shadow-sky-400" title="Statement issued (becoming late)" />
                    )}
                  </div>
                )}
              </div>

              {/* Mobile: dot of bill state instead of truncated text */}
              {hasBills && (
                <div className="flex sm:hidden items-center justify-center gap-1 mt-1">
                  {day.bills.slice(0, 3).map((bill) =>
                    bill.isPaid ? (
                      <span
                        key={bill.id}
                        className="w-2.5 h-2.5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center ring-1 ring-emerald-300/40 shadow-sm shadow-emerald-500/60 shrink-0"
                        title={`${bill.name} (Paid)`}
                      >
                        <Check className="w-2 h-2 stroke-[3.5]" />
                      </span>
                    ) : (
                      <span
                        key={bill.id}
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${getBillDotColorClass(bill)}`}
                        title={`${bill.name} (${bill.status})`}
                      />
                    )
                  )}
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
                        : "bg-sky-500/15 border-sky-500/30 text-sky-200"
                    }`}
                    title={`${bill.name}: ${formatCurrency(bill.statementAmount, { decimals: 2 })} • ${
                      bill.isPaid
                        ? "Paid"
                        : isLoanBill(bill, bill.account)
                        ? bill.status === "overdue"
                          ? "Past due"
                          : `Due in ${bill.daysRemaining}d`
                        : `Late in ${bill.daysRemaining}d`
                    }`}
                  >
                    <span className="truncate mr-1 flex items-center gap-1">
                      {bill.isPaid && <Check className="w-2.5 h-2.5 text-emerald-400 shrink-0 stroke-[2.5]" />}
                      <span className="truncate">{bill.name.split(" ")[0]}</span>
                    </span>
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
