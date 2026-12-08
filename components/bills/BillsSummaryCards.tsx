"use client";

import React from "react";
import { DollarSign, Clock, Sparkles, CheckCircle2 } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import type { BillsCalendarData } from "@/services/bills.service";
import { isLoanBill } from "@/domains/bills/utils";
import { BillStatusBadge } from "./BillStatusBadge";

interface BillsSummaryCardsProps {
  data: BillsCalendarData | null;
}

export function BillsSummaryCards({ data }: BillsSummaryCardsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* Total Statement Due */}
      <div className="relative overflow-hidden rounded-2xl glass-card p-5 border border-white/10 shadow-lg">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-semibold tracking-wider uppercase">Total Statements</span>
          <DollarSign className="w-4 h-4 text-cyan-400" />
        </div>
        <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          {data ? formatCurrency(data.summary.totalStatementDue, { decimals: 2 }) : "$0.00"}
        </div>
        <div className="text-xs text-slate-400 mt-2 flex items-center justify-between">
          <span>Paid: {data ? formatCurrency(data.summary.totalPaidThisMonth, { decimals: 2 }) : "$0.00"}</span>
          <span className="text-cyan-400 font-medium">
            {data && data.bills.length > 0
              ? `${Math.round((data.summary.paidCount / data.bills.length) * 100)}% paid`
              : "0%"}
          </span>
        </div>
      </div>

      {/* Next Bill Due */}
      <div className="relative overflow-hidden rounded-2xl glass-card p-5 border border-white/10 shadow-lg sm:col-span-2">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-semibold tracking-wider uppercase">Next Upcoming Bill</span>
          <Clock className="w-4 h-4 text-amber-400" />
        </div>
        {data?.summary.nextBillDue ? (
          <div className="flex items-start justify-between gap-3 mt-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-base sm:text-lg font-bold text-white break-words">
                  {data.summary.nextBillDue.name}
                </h4>
                {data.summary.nextBillDue.account?.mask && (
                  <span className="text-xs font-normal text-slate-400 shrink-0">
                    (•••• {data.summary.nextBillDue.account.mask})
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {isLoanBill(data.summary.nextBillDue, data.summary.nextBillDue.account) ? "Due" : "Statement"}: {data.summary.nextBillDue.dueDate} · Min:{" "}
                {formatCurrency(data.summary.nextBillDue.minimumAmountDue || 0, { decimals: 2 })}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-lg sm:text-xl font-extrabold text-white">
                {formatCurrency(data.summary.nextBillDue.statementAmount, { decimals: 2 })}
              </div>
              <div className="mt-1.5 flex justify-end">
                <BillStatusBadge bill={data.summary.nextBillDue} />
              </div>
            </div>
          </div>
        ) : (
          <div className="text-sm text-slate-400 mt-2 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>All bills for this month have been settled!</span>
          </div>
        )}
      </div>

      {/* Bill Status Counts */}
      <div className="relative overflow-hidden rounded-2xl glass-card p-5 border border-white/10 shadow-lg">
        <div className="flex items-center justify-between text-slate-400 mb-2">
          <span className="text-xs font-semibold tracking-wider uppercase">Status Breakdown</span>
          <Sparkles className="w-4 h-4 text-pink-400" />
        </div>
        <div className="grid grid-cols-2 gap-2 mt-2">
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
            <span>Overdue</span>
            <span className="font-bold">{data?.summary.overdueCount ?? 0}</span>
          </div>
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
            <span>Due Soon</span>
            <span className="font-bold">{data?.summary.dueSoonCount ?? 0}</span>
          </div>
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs" title="Unpaid statements becoming late">
            <span>Becoming Late</span>
            <span className="font-bold">{data?.summary.upcomingCount ?? 0}</span>
          </div>
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
            <span>Paid</span>
            <span className="font-bold">{data?.summary.paidCount ?? 0}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
