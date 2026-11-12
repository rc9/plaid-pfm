"use client";

import React from "react";
import { Check, CreditCard, AlertCircle, Sparkles } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { EnrichedBillItem, getBillPastDueDate, isLoanBill } from "@/services/bills.service";
import { BillStatusBadge } from "./BillStatusBadge";

interface BillsAgendaViewProps {
  formattedMonthTitle: string;
  bills: EnrichedBillItem[];
  onTogglePaid: (bill: EnrichedBillItem) => void;
  onSelectBill?: (bill: EnrichedBillItem) => void;
  onOpenMarkPaid?: (bill: EnrichedBillItem) => void;
}

export function BillsAgendaView({
  formattedMonthTitle,
  bills,
  onTogglePaid,
  onSelectBill,
  onOpenMarkPaid,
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
          {bills.map((bill) => {
            const hasTx = bill.paidTransactions && bill.paidTransactions.length > 0;
            return (
              <div
                key={bill.id}
                onClick={() => onSelectBill?.(bill)}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.04] px-2.5 rounded-xl transition-all cursor-pointer group"
              >
                <div className="flex items-start sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (bill.isPaid) {
                        onTogglePaid(bill);
                      } else if (onOpenMarkPaid) {
                        onOpenMarkPaid(bill);
                      } else {
                        onTogglePaid(bill);
                      }
                    }}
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
                        className={`font-bold text-white group-hover:text-cyan-300 transition-colors ${
                          bill.isPaid ? "line-through text-slate-400" : ""
                        }`}
                      >
                        {bill.name}
                      </span>
                      <BillStatusBadge bill={bill} />
                    </div>
                    {(() => {
                      const isLoan = isLoanBill(bill, bill.account);
                      const effectiveDueDate = bill.dueDateOverride || bill.dueDate;
                      return (
                        <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>{isLoan ? "Due" : "Statement"}: {effectiveDueDate}</span>
                          {bill.dueDateOverride && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/15 border border-purple-500/30 text-purple-300">
                              Manual date
                            </span>
                          )}
                          {!bill.isPaid && (
                            <>
                              <span>•</span>
                              {isLoan ? (
                                <span className={bill.status === "overdue" ? "text-rose-400 font-medium" : "text-amber-300/80"}>
                                  {bill.status === "overdue" ? "Past due" : `Due on ${effectiveDueDate}`}
                                </span>
                              ) : (
                                <span className="text-amber-300/80">Late on {getBillPastDueDate(effectiveDueDate)} unless paid</span>
                              )}
                            </>
                          )}
                          <span>•</span>
                          <span>{bill.category || (isLoan ? "Loans & Mortgages" : "Credit Cards")}</span>
                          {bill.account?.mask && (
                            <>
                              <span>•</span>
                              <span>•••• {bill.account.mask}</span>
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* Paid Transaction Indicators & Nullable Signal */}
                    {bill.isPaid && (
                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        {hasTx ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                            <CreditCard className="w-2.5 h-2.5" />
                            {bill.paidTransactions!.length} linked tx
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300">
                            <AlertCircle className="w-2.5 h-2.5" />
                            No transaction linked
                          </span>
                        )}
                        {bill.isGuessedPaid && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cyan-500/10 border border-cyan-500/25 text-cyan-300">
                            <Sparkles className="w-2.5 h-2.5" />
                            Auto-matched
                          </span>
                        )}
                      </div>
                    )}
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
            );
          })}
        </div>
      )}
    </div>
  );
}
