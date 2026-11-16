"use client";

import React from "react";
import { X, Bell, Send } from "lucide-react";

interface BillsNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  enabled: boolean;
  onChangeEnabled: (val: boolean) => void;
  leadDays: number;
  onChangeLeadDays: (days: number) => void;
  notifyOnDueDate: boolean;
  onChangeNotifyOnDueDate: (val: boolean) => void;
  permission: string;
  onSendTest: () => void;
  testMessage: string | null;
  onSave: () => void;
  saving: boolean;
}

const ADVANCE_DAYS_OPTIONS = [
  { days: 0, label: "On Due Date" },
  { days: 1, label: "1 Day Before" },
  { days: 2, label: "2 Days Before" },
  { days: 3, label: "3 Days (Default)" },
  { days: 5, label: "5 Days Before" },
  { days: 7, label: "1 Week Before" },
];

export function BillsNotificationModal({
  isOpen,
  onClose,
  enabled,
  onChangeEnabled,
  leadDays,
  onChangeLeadDays,
  notifyOnDueDate,
  onChangeNotifyOnDueDate,
  permission,
  onSendTest,
  testMessage,
  onSave,
  saving,
}: BillsNotificationModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#0F1424] border border-white/10 rounded-3xl p-6 max-w-lg w-full shadow-2xl relative space-y-5 animate-in fade-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-1 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Bill Due Notifications</h3>
            <p className="text-xs text-slate-400">
              Configure push alerts so you never miss a payment deadline.
            </p>
          </div>
        </div>

        <div className="space-y-4 pt-2 border-t border-white/10">
          {/* Enable toggle */}
          <label className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-white">Enable Bill Push Notifications</div>
              <div className="text-xs text-slate-400">Send alerts before statement due dates</div>
            </div>
            <input
              type="checkbox"
              {...({ switch: "" } as any)}
              checked={enabled}
              onChange={(e) => onChangeEnabled(e.target.checked)}
              className="w-5 h-5 rounded accent-cyan-400 cursor-pointer"
            />
          </label>

          {/* Lead days selector */}
          <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
            <label className="text-sm font-semibold text-white block">
              Notify Me In Advance:
            </label>
            <div className="grid grid-cols-3 gap-2">
              {ADVANCE_DAYS_OPTIONS.map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => onChangeLeadDays(opt.days)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    leadDays === opt.days
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-sm"
                      : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notify on due date checkbox */}
          <label className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-white">Also Alert on Due Date</div>
              <div className="text-xs text-slate-400">Receive a final alert the morning the bill is due</div>
            </div>
            <input
              type="checkbox"
              {...({ switch: "" } as any)}
              checked={notifyOnDueDate}
              onChange={(e) => onChangeNotifyOnDueDate(e.target.checked)}
              className="w-5 h-5 rounded accent-cyan-400 cursor-pointer"
            />
          </label>

          {/* Browser permission info & test push */}
          <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Browser Permission:</span>
              <span
                className={`font-semibold capitalize ${
                  permission === "granted"
                    ? "text-emerald-400"
                    : permission === "denied"
                    ? "text-rose-400"
                    : "text-amber-400"
                }`}
              >
                {permission}
              </span>
            </div>

            <div className="pt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onSendTest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-cyan-300 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Test Notification</span>
              </button>
            </div>

            {testMessage && (
              <p className="text-[11px] text-cyan-300 bg-cyan-500/10 p-2 rounded-lg border border-cyan-500/20">
                {testMessage}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 transition-all cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/25 transition-all disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
}
