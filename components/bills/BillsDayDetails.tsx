"use client";

import React from "react";
import { CalendarDays, Check, CreditCard, AlertCircle, Sparkles, Info } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { EnrichedBillItem, getBillPastDueDate, isLoanBill } from "@/services/bills.service";
import { BillStatusBadge } from "./BillStatusBadge";

interface BillsDayDetailsProps {
  selectedDate: string;
  bills: EnrichedBillItem[];
  onTogglePaid: (bill: EnrichedBillItem) => void;
  onSelectBill?: (bill: EnrichedBillItem) => void;
  onOpenMarkPaid?: (bill: EnrichedBillItem) => void;
}

export function BillsDayDetails({
  selectedDate,
  bills,
  onTogglePaid,
  onSelectBill,
  onOpenMarkPaid,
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
          {bills.map((bill) => {
            const hasTx = bill.paidTransactions && bill.paidTransactions.length > 0;
            return (
              <div
                key={bill.id}
                onClick={() => onSelectBill?.(bill)}
                className="rounded-xl bg-[#0F1424] p-4 border border-white/10 flex flex-col justify-between gap-3 hover:border-cyan-500/40 hover:bg-[#12182c] transition-all cursor-pointer group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-base break-words group-hover:text-cyan-300 transition-colors">
                        {bill.name}
                      </span>
                      <BillStatusBadge bill={bill} />
                    </div>
                    {(() => {
                      const isLoan = isLoanBill(bill, bill.account);
                      const effectiveDueDate = bill.dueDateOverride || bill.dueDate;
                      return (
                        <div className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                          <span>{isLoan ? "Due Date" : "Statement Date"}: {effectiveDueDate}</span>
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
                          <span>Category: {bill.category || (isLoan ? "Loans & Mortgages" : "Credit Cards")}</span>
                          {bill.account?.mask && <span>•••• {bill.account.mask}</span>}
                        </div>
                      );
                    })()}

                    {/* Paid Transaction Indicators & Nullable Signal */}
                    {bill.isPaid && (
                      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                        {hasTx ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                            <CreditCard className="w-3 h-3" />
                            {bill.paidTransactions!.length} linked tx
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300">
                            <AlertCircle className="w-3 h-3" />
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      bill.isPaid
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30"
                        : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30"
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{bill.isPaid ? "Mark as Unpaid" : "Mark as Paid"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectBill?.(bill);
                    }}
                    className="text-xs text-slate-400 group-hover:text-cyan-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Details</span>
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
