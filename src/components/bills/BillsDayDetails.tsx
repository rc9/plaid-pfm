"use client";

import React from "react";
import { CalendarDays, Check } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { EnrichedBillItem } from "@/services/bills.service";
import { BillStatusBadge } from "./BillStatusBadge";

interface BillsDayDetailsProps {
  selectedDate: string;
  bills: EnrichedBillItem[];
  onTogglePaid: (bill: EnrichedBillItem) => void;
}

export function BillsDayDetails({
  selectedDate,
  bills,
  onTogglePaid,
}: BillsDayDetailsProps) {
  return (
    <div className="rounded-2xl glass-card p-5 border border-white/10 shadow-xl space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-cyan-400" />
          <h3 className="text-base sm:text-lg font-bold text-white">
            Bills Due on {selectedDate}
          </h3>
        </div>
        <div className="text-xs text-slate-400">
          {bills.length} {bills.length === 1 ? "bill" : "bills"} scheduled
        </div>
      </div>

      {bills.length === 0 ? (
        <div className="py-8 text-center text-slate-400 text-sm">
          <p>No bills due on {selectedDate}.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {bills.map((bill) => (
            <div
              key={bill.id}
              className="rounded-xl bg-[#0F1424] p-4 border border-white/10 flex flex-col justify-between gap-3 hover:border-cyan-500/30 transition-all"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-white text-base break-words">
                      {bill.name}
                    </span>
                    <span className="hidden sm:inline-flex">
                      <BillStatusBadge bill={bill} />
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                    <span>Category: {bill.category || "General"}</span>
                    {bill.account?.mask && <span>•••• {bill.account.mask}</span>}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-lg font-extrabold text-white">
                    {formatCurrency(bill.statementAmount, { decimals: 2 })}
                  </div>
                  {bill.minimumAmountDue && bill.minimumAmountDue < bill.statementAmount && (
                    <div className="text-[11px] text-slate-400">
                      Min Due: {formatCurrency(bill.minimumAmountDue, { decimals: 2 })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-white/5">
                <button
                  onClick={() => onTogglePaid(bill)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    bill.isPaid
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30"
                      : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30"
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{bill.isPaid ? "Mark as Unpaid" : "Mark as Paid"}</span>
                </button>
                <div className="sm:hidden shrink-0">
                  <BillStatusBadge bill={bill} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
