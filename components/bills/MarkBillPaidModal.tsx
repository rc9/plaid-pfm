"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Check, Calendar, CreditCard, Sparkles, AlertCircle, Loader2 } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { EnrichedBillItem } from "@/services/bills.service";
import { Transaction } from "@/lib/db/types";
import {
  isSuggestedPaymentTransaction,
  getSuggestedTransaction,
  computePaidDateForTransactionSelection,
} from "@/lib/mark-bill-paid";

interface MarkBillPaidModalProps {
  isOpen: boolean;
  onClose: () => void;
  bill: EnrichedBillItem | null;
  onConfirm: (bill: EnrichedBillItem, paidDate: string, selectedTransactionIds: string[]) => Promise<void>;
}

export function MarkBillPaidModal({
  isOpen,
  onClose,
  bill,
  onConfirm,
}: MarkBillPaidModalProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [paidDate, setPaidDate] = useState<string>(todayStr);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [loadingTxs, setLoadingTxs] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const hasManuallyEditedDateRef = useRef<boolean>(false);

  const fallbackPaidDate = bill?.paidDate || todayStr;

  // Initialize modal state whenever a bill is opened
  useEffect(() => {
    if (!isOpen || !bill) {
      setTransactions([]);
      setSelectedTxIds([]);
      setError(null);
      hasManuallyEditedDateRef.current = false;
      return;
    }

    let cancelled = false;
    const initialFallbackDate = bill.paidDate || todayStr;
    hasManuallyEditedDateRef.current = false;
    setPaidDate(initialFallbackDate);
    setSelectedTxIds(bill.paidTransactionIds || []);
    setError(null);

    if (bill.accountId) {
      setLoadingTxs(true);
      fetch(`/api/transactions?accountId=${bill.accountId}&limit=40&sortBy=date&sortOrder=desc`)
        .then((res) => {
          if (!res.ok) throw new Error("Failed to load account transactions");
          return res.json();
        })
        .then((data) => {
          if (cancelled) return;
          const list: Transaction[] = data.transactions || [];
          setTransactions(list);

          // If no transactions currently selected, pre-select a suggested payment transaction
          if ((!bill.paidTransactionIds || bill.paidTransactionIds.length === 0) && list.length > 0) {
            const suggestedTx = getSuggestedTransaction(list, bill);
            if (suggestedTx) {
              setSelectedTxIds([suggestedTx.id]);
              if (!bill.paidDate && !hasManuallyEditedDateRef.current && suggestedTx.date) {
                setPaidDate(suggestedTx.date.slice(0, 10));
              }
            }
          }
        })
        .catch((err) => {
          if (cancelled) return;
          console.error("Error loading account transactions:", err);
          setError("Could not load account transactions.");
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingTxs(false);
          }
        });
    } else {
      setTransactions([]);
      setLoadingTxs(false);
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, bill, todayStr]);

  if (!isOpen || !bill) return null;

  const toggleSelectTx = (id: string) => {
    const wasSelected = selectedTxIds.includes(id);
    const nextSelectedIds = wasSelected
      ? selectedTxIds.filter((item) => item !== id)
      : [...selectedTxIds, id];

    const wasManuallyEdited = hasManuallyEditedDateRef.current;
    if (!wasSelected) {
      hasManuallyEditedDateRef.current = false;
    }

    setSelectedTxIds(nextSelectedIds);
    setPaidDate((currentPaidDate) =>
      computePaidDateForTransactionSelection({
        nextSelectedIds,
        toggledTxId: id,
        wasSelected,
        transactions,
        fallbackPaidDate,
        currentPaidDate,
        hasManuallyEditedDate: wasManuallyEdited,
      })
    );
  };

  const handleClearSelection = () => {
    setSelectedTxIds([]);
    if (!hasManuallyEditedDateRef.current) {
      setPaidDate(fallbackPaidDate);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      await onConfirm(bill, paidDate, selectedTxIds);
      onClose();
    } catch (err: any) {
      console.error("Failed to mark bill as paid:", err);
      setError(err.message || "Failed to save payment status.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div
        className="w-full sm:max-w-xl bg-[#0D111F] border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[90vh] flex flex-col space-y-4 text-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle indicator */}
        <div className="sm:hidden w-12 h-1.5 bg-white/20 rounded-full mx-auto shrink-0" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Check className="w-5 h-5 text-emerald-400 stroke-[3]" />
              Mark Bill as Paid
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {bill.name} • Due {bill.dueDate}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* Statement Overview */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5">
            <div>
              <span className="text-xs text-slate-400">Statement Amount</span>
              <div className="text-lg font-extrabold text-white">
                {formatCurrency(bill.statementAmount, { decimals: 2 })}
              </div>
            </div>
            {bill.minimumAmountDue && bill.minimumAmountDue < bill.statementAmount && (
              <div className="text-right">
                <span className="text-xs text-slate-400">Minimum Due</span>
                <div className="text-sm font-semibold text-slate-300">
                  {formatCurrency(bill.minimumAmountDue, { decimals: 2 })}
                </div>
              </div>
            )}
          </div>

          {/* Payment Date Input */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Payment Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="date"
                value={paidDate}
                onChange={(e) => {
                  hasManuallyEditedDateRef.current = true;
                  setPaidDate(e.target.value);
                }}
                required
                className="w-full bg-[#151928] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500/50"
              />
            </div>
          </div>

          {/* Link Transactions Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-cyan-400" />
                  Link Payment Transaction(s)
                </label>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Select payment transaction(s) on this account, or leave unselected for manual confirmation.
                </p>
              </div>
              {selectedTxIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  Clear ({selectedTxIds.length})
                </button>
              )}
            </div>

            {!bill.accountId ? (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This bill is not linked to a bank account. It will be marked as paid with no linked transaction.
                </span>
              </div>
            ) : loadingTxs ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
                <span className="text-xs">Loading account transactions...</span>
              </div>
            ) : transactions.length === 0 ? (
              <div className="py-6 text-center text-slate-400 text-xs border border-white/5 rounded-xl bg-white/[0.02]">
                No transactions found for this account. You can mark it paid without a transaction.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {transactions.map((tx) => {
                  const isSelected = selectedTxIds.includes(tx.id);
                  const isSuggested = isSuggestedPaymentTransaction(tx, bill);

                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => toggleSelectTx(tx.id)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? "bg-cyan-500/15 border-cyan-500/40 shadow-sm"
                          : "bg-[#151928] border-white/5 hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? "bg-cyan-500 border-cyan-400 text-white"
                              : "border-white/30 bg-white/5"
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-white truncate max-w-[200px] sm:max-w-xs">
                              {tx.merchant_name || tx.name}
                            </span>
                            {isSuggested && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-medium bg-cyan-400/20 text-cyan-300 border border-cyan-400/30">
                                <Sparkles className="w-2.5 h-2.5" />
                                Suggested
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                            <span>{tx.date}</span>
                            <span>•</span>
                            <span>{tx.category_detailed || tx.category || "Payment"}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-bold ${
                            tx.amount < 0 ? "text-emerald-400" : "text-slate-200"
                          }`}
                        >
                          {formatCurrency(tx.amount, { decimals: 2 })}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Nullable Signal Reminder */}
          <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/5 text-[11px] text-slate-400 flex items-center justify-between">
            <span>
              {selectedTxIds.length === 0
                ? "No transaction selected (Will show as paid manually with no transaction linked)."
                : `${selectedTxIds.length} transaction${selectedTxIds.length === 1 ? "" : "s"} selected to link.`}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  <span>
                    {selectedTxIds.length > 0
                      ? `Confirm Paid (${selectedTxIds.length} Linked)`
                      : "Confirm Paid (No Transaction)"}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
