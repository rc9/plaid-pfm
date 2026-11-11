"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Check,
  CreditCard,
  AlertCircle,
  Calendar,
  Sparkles,
  UserCheck,
  Clock,
  ExternalLink,
  Pencil,
} from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { EnrichedBillItem } from "@/services/bills.service";
import { BillStatusBadge } from "./BillStatusBadge";

interface BillPaymentPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  bill: EnrichedBillItem | null;
  onToggleUnpaid?: (bill: EnrichedBillItem) => void;
  onOpenMarkPaid?: (bill: EnrichedBillItem) => void;
  onUpdateDueDate?: (bill: EnrichedBillItem, newDueDate: string | null) => Promise<void> | void;
}

export function BillPaymentPopover({
  isOpen,
  onClose,
  bill,
  onToggleUnpaid,
  onOpenMarkPaid,
  onUpdateDueDate,
}: BillPaymentPopoverProps) {
  const [isEditingDueDate, setIsEditingDueDate] = useState<boolean>(false);
  const [editDueDate, setEditDueDate] = useState<string>("");
  const [savingDueDate, setSavingDueDate] = useState<boolean>(false);

  useEffect(() => {
    if (bill) {
      setEditDueDate(bill.dueDateOverride || bill.dueDate);
      setIsEditingDueDate(false);
    }
  }, [bill]);

  if (!isOpen || !bill) return null;

  const paidTransactions = bill.paidTransactions || [];
  const hasTransactions = paidTransactions.length > 0;

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div
        className="w-full sm:max-w-lg bg-[#0D111F] border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[85vh] overflow-y-auto flex flex-col space-y-4 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle bar */}
        <div className="sm:hidden w-12 h-1.5 bg-white/20 rounded-full mx-auto shrink-0 mb-1" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-bold text-white break-words">
                {bill.name}
              </h3>
              <BillStatusBadge bill={bill} />
            </div>
            <div className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
              <span>{bill.category || "General"}</span>
              {bill.account?.mask && <span>•••• {bill.account.mask}</span>}
              {bill.account?.official_name && (
                <span>({bill.account.official_name})</span>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Bill Financial Summary */}
        <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/5">
          <div>
            <span className="text-[11px] text-slate-400">Statement Balance</span>
            <div className="text-lg font-extrabold text-white">
              {formatCurrency(bill.statementAmount, { decimals: 2 })}
            </div>
          </div>
          <div className="text-right">
            <div className="flex items-center justify-end gap-1.5">
              <span className="text-[11px] text-slate-400">Due Date</span>
              {!isEditingDueDate && (
                <button
                  type="button"
                  onClick={() => setIsEditingDueDate(true)}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 underline cursor-pointer inline-flex items-center gap-0.5"
                  title="Adjust due date"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            {isEditingDueDate ? (
              <div className="mt-1 flex flex-col items-end gap-1.5">
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="bg-slate-900 border border-cyan-500/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-cyan-400 text-right"
                />
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <button
                    type="button"
                    disabled={savingDueDate || !editDueDate}
                    onClick={async () => {
                      if (!editDueDate || editDueDate === (bill.dueDateOverride || bill.dueDate)) {
                        setIsEditingDueDate(false);
                        return;
                      }
                      try {
                        setSavingDueDate(true);
                        // If user selects the original dueDate, clear the override (pass null)
                        const val = editDueDate === bill.dueDate ? null : editDueDate;
                        await onUpdateDueDate?.(bill, val);
                        setIsEditingDueDate(false);
                      } finally {
                        setSavingDueDate(false);
                      }
                    }}
                    className="px-2 py-0.5 rounded-md bg-cyan-500 hover:bg-cyan-600 disabled:opacity-50 text-white text-[11px] font-semibold transition-all cursor-pointer"
                  >
                    {savingDueDate ? "Saving..." : "Save"}
                  </button>
                  {bill.dueDateOverride && (
                    <button
                      type="button"
                      disabled={savingDueDate}
                      onClick={async () => {
                        try {
                          setSavingDueDate(true);
                          await onUpdateDueDate?.(bill, null);
                          setIsEditingDueDate(false);
                        } finally {
                          setSavingDueDate(false);
                        }
                      }}
                      className="px-2 py-0.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] transition-all cursor-pointer"
                      title="Revert to original due date"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingDueDate}
                    onClick={() => {
                      setEditDueDate(bill.dueDateOverride || bill.dueDate);
                      setIsEditingDueDate(false);
                    }}
                    className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-slate-300 text-[11px] transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-end mt-0.5">
                <div className="text-sm font-semibold text-slate-200 flex items-center justify-end gap-1">
                  <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{bill.dueDateOverride || bill.dueDate}</span>
                </div>
                {bill.dueDateOverride && (
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap justify-end">
                    <span className="text-[10px] text-slate-400">Orig: {bill.dueDate}</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 border border-purple-500/30 text-purple-300">
                      <UserCheck className="w-2.5 h-2.5" />
                      Manually adjusted
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
          {bill.minimumAmountDue && bill.minimumAmountDue < bill.statementAmount && (
            <div className="col-span-2 pt-2 border-t border-white/5 flex items-center justify-between text-xs">
              <span className="text-slate-400">Minimum Payment Due</span>
              <span className="font-semibold text-slate-300">
                {formatCurrency(bill.minimumAmountDue, { decimals: 2 })}
              </span>
            </div>
          )}
        </div>

        {/* Payment Status & Linked Transactions */}
        {bill.isPaid ? (
          <div className="space-y-3">
            {/* Payment banner */}
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                <Check className="w-4 h-4 stroke-[3]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-emerald-300">
                  Bill Marked as Paid
                </div>
                <div className="text-xs text-emerald-200/80 mt-0.5 flex items-center gap-2 flex-wrap">
                  <span>Paid on: {bill.paidDate || bill.dueDate}</span>
                  {bill.isGuessedPaid ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20">
                      <Sparkles className="w-3 h-3" />
                      Auto-matched payment
                    </span>
                  ) : bill.isPaidOverridden ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20">
                      <UserCheck className="w-3 h-3" />
                      Manual confirmation
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Linked Transactions Header & Content */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-cyan-400" />
                  Payment Transaction(s)
                </span>
                <span className="text-[11px] text-slate-400">
                  {hasTransactions
                    ? `${paidTransactions.length} transaction${paidTransactions.length === 1 ? "" : "s"}`
                    : "No transaction"}
                </span>
              </div>

              {hasTransactions ? (
                <div className="space-y-2">
                  {paidTransactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="p-3 rounded-xl bg-[#151928] border border-white/10 hover:border-cyan-500/30 transition-all flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-xs text-white truncate">
                            {tx.merchant_name || tx.name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span>{tx.date}</span>
                            <span>•</span>
                            <span>{tx.category_detailed || tx.category || "Payment"}</span>
                            {tx.payment_channel && (
                              <>
                                <span>•</span>
                                <span className="capitalize">{tx.payment_channel}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-extrabold text-emerald-400">
                            {formatCurrency(tx.amount, { decimals: 2 })}
                          </div>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            {tx.pending ? "Pending" : "Cleared / Posted"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Nullable Signal in UI */
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-amber-300">
                      No Linked Transaction
                    </div>
                    <p className="text-amber-200/80 leading-relaxed">
                      This bill was marked as paid without linking to a specific bank transaction on the account.
                    </p>
                    {onOpenMarkPaid && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenMarkPaid(bill);
                        }}
                        className="inline-flex items-center gap-1 mt-2 text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Link a transaction to this payment
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Unpaid Bill State */
          <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Clock className="w-4 h-4 text-cyan-400" />
              <span>
                {bill.status === "overdue"
                  ? `Overdue by ${Math.abs(bill.daysRemaining)} days`
                  : `Due in ${bill.daysRemaining} days`}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              This bill is currently unpaid. You can mark it as paid and optionally link a payment transaction.
            </p>
            {onOpenMarkPaid && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMarkPaid(bill);
                }}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-white text-xs font-bold shadow-lg shadow-cyan-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Mark Bill as Paid</span>
              </button>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
          {bill.isPaid && onToggleUnpaid ? (
            <button
              type="button"
              onClick={() => {
                onToggleUnpaid(bill);
                onClose();
              }}
              className="text-xs text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
            >
              Mark as Unpaid
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
