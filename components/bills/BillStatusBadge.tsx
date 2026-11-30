"use client";

import React from "react";
import { Check, AlertCircle, Clock } from "lucide-react";
import type { EnrichedBillItem } from "@/services/bills.service";
import { isLoanBill } from "@/domains/bills/utils";

interface BillStatusBadgeProps {
  bill: Pick<EnrichedBillItem, "isPaid" | "status" | "daysRemaining"> &
    Partial<Pick<EnrichedBillItem, "category" | "name" | "account">>;
  className?: string;
}

export function BillStatusBadge({ bill, className = "" }: BillStatusBadgeProps) {
  const isLoan = isLoanBill(bill, bill.account);

  if (bill.isPaid) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 shrink-0 whitespace-nowrap ${className}`}
      >
        <Check className="w-3 h-3" />
        Paid
      </span>
    );
  }
  if (bill.status === "overdue") {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/20 border border-rose-500/40 text-rose-300 shrink-0 whitespace-nowrap ${className}`}
      >
        <AlertCircle className="w-3 h-3" />
        Overdue
      </span>
    );
  }
  if (bill.status === "due_today") {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/25 border border-amber-500/50 text-amber-300 animate-pulse shrink-0 whitespace-nowrap ${className}`}
      >
        <Clock className="w-3 h-3" />
        {isLoan ? "Due today" : "Late tomorrow"}
      </span>
    );
  }
  if (bill.status === "due_soon") {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 border border-amber-500/35 text-amber-300 shrink-0 whitespace-nowrap ${className}`}
      >
        <Clock className="w-3 h-3" />
        {isLoan
          ? bill.daysRemaining === 1
            ? "Due tomorrow"
            : `Due in ${bill.daysRemaining}d`
          : `Late in ${bill.daysRemaining}d`}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/15 border border-sky-500/30 text-sky-300 shrink-0 whitespace-nowrap ${className}`}
    >
      <Clock className="w-3 h-3" />
      {isLoan ? `Due in ${bill.daysRemaining}d` : `Late in ${bill.daysRemaining}d`}
    </span>
  );
}

export function getBillDotColorClass(bill: Pick<EnrichedBillItem, "isPaid" | "status">): string {
  if (bill.isPaid) return "bg-emerald-400 ring-2 ring-emerald-400/30 shadow-sm shadow-emerald-400/60";
  if (bill.status === "overdue") return "bg-rose-500 shadow-sm shadow-rose-500/50";
  if (bill.status === "due_today" || bill.status === "due_soon") {
    return "bg-amber-400 shadow-sm shadow-amber-400/50";
  }
  return "bg-sky-400 shadow-sm shadow-sky-400/50";
}
