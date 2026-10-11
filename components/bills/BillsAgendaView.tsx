"use client";

import React from "react";
import { Check } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { EnrichedBillItem } from "@/services/bills.service";
import { BillStatusBadge } from "./BillStatusBadge";

interface BillsAgendaViewProps {
  formattedMonthTitle: string;
  bills: EnrichedBillItem[];
  onTogglePaid: (bill: EnrichedBillItem) => void;
}

export function BillsAgendaView({
  formattedMonthTitle,
  bills,
  onTogglePaid,
}: BillsAgendaViewProps) {
  return (
    <div className="rounded-2xl glass-card p-5 border border-white/10 shadow-xl space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <h3 className="text-base sm:text-lg font-bold text-white">
          All Bills for {formattedMonthTitle}
        </h3>
        <span className="text-xs text-slate-400">
          {bills.length} total bills
        </span>
      </div>

      {bills.length === 0 ? (
        <div className="py-12 text-center text-slate-400 text-sm">
          No bills scheduled for this month.
        </div>
      ) : (
        <div className="divide-y divide-white/5">
          {bills.map((bill) => (
            <div
              key={bill.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] px-2 rounded-xl transition-all"
            >
              <div className="flex items-start sm:items-center gap-3">
                <button
                  onClick={() => onTogglePaid(bill)}
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 transition-all cursor-pointer ${
                    bill.isPaid
                      ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/30"
                      : "border-2 border-white/20 hover:border-cyan-400 text-transparent"
                  }`}
                  title={bill.isPaid ? "Mark Unpaid" : "Mark Paid"}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-bold text-white ${
                        bill.isPaid ? "line-through text-slate-400" : ""
                      }`}
                    >
                      {bill.name}
                    </span>
                    <BillStatusBadge bill={bill} />
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                    <span>Due {bill.dueDate}</span>
                    <span>•</span>
                    <span>{bill.category || "Credit Cards"}</span>
                    {bill.account?.mask && (
                      <>
                        <span>•</span>
                        <span>•••• {bill.account.mask}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 pl-9 sm:pl-0">
                <div className="text-right">
                  <div className="text-base font-extrabold text-white">
                    {formatCurrency(bill.statementAmount, { decimals: 2 })}
                  </div>
                  {bill.minimumAmountDue && bill.minimumAmountDue < bill.statementAmount && (
                    <div className="text-[11px] text-slate-400">
                      Min: {formatCurrency(bill.minimumAmountDue, { decimals: 2 })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
