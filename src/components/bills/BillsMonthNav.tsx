"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface BillsMonthNavProps {
  formattedMonthTitle: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
}

export function BillsMonthNav({
  formattedMonthTitle,
  onPrevMonth,
  onNextMonth,
  onToday,
}: BillsMonthNavProps) {
  return (
    <div className="flex items-center justify-between bg-[#151928]/80 backdrop-blur-md rounded-2xl p-3 border border-white/10">
      <div className="flex items-center gap-2">
        <button
          onClick={onPrevMonth}
          className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
          aria-label="Previous month"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          onClick={onNextMonth}
          className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all cursor-pointer"
          aria-label="Next month"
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
