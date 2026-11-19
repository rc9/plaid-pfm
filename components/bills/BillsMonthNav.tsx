"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface BillsMonthNavProps {
  formattedMonthTitle: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  canPrevMonth?: boolean;
  canNextMonth?: boolean;
}

export function BillsMonthNav({
  formattedMonthTitle,
  onPrevMonth,
  onNextMonth,
  onToday,
  canPrevMonth = true,
  canNextMonth = true,
}: BillsMonthNavProps) {
  return (
    <div className="flex items-center justify-between bg-[#151928]/80 backdrop-blur-md rounded-2xl p-3 border border-white/10">
      <div className="flex items-center gap-2">
        <button
          onClick={canPrevMonth ? onPrevMonth : undefined}
          disabled={!canPrevMonth}
          className={`p-2 rounded-xl transition-all ${
            canPrevMonth
              ? "bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              : "bg-white/[0.02] text-slate-600 cursor-not-allowed opacity-30"
          }`}
          aria-label="Previous month"
          aria-disabled={!canPrevMonth}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          onClick={canNextMonth ? onNextMonth : undefined}
          disabled={!canNextMonth}
          className={`p-2 rounded-xl transition-all ${
            canNextMonth
              ? "bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              : "bg-white/[0.02] text-slate-600 cursor-not-allowed opacity-30"
          }`}
          aria-label="Next month"
          aria-disabled={!canNextMonth}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <span className="text-base sm:text-lg font-bold text-white px-2">
          {formattedMonthTitle}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onToday}
          className="px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-semibold transition-all cursor-pointer"
        >
          Current Month
        </button>
      </div>
    </div>
  );
}
