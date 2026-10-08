"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Bell,
  Plus,
  CheckCircle2,
  AlertCircle,
  Clock,
  CreditCard,
  DollarSign,
  Trash2,
  Edit2,
  X,
  List,
  Sparkles,
  Check,
  CalendarDays,
  Send,
} from "lucide-react";
import { formatCurrency, formatWholeDollar } from "@/lib/format";
import { TabHeader } from "./TabHeader";
import { EnrichedBillItem, BillsCalendarData, BillStatus } from "@/services/bills.service";

interface BillsCalendarViewProps {
  isOffline?: boolean;
  refreshTrigger?: number | boolean;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function BillsCalendarView({
  isOffline: _isOffline = false,
  refreshTrigger,
}: BillsCalendarViewProps) {
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => today.toISOString().slice(0, 10), [today]);
  const currentMonthStr = useMemo(() => todayStr.slice(0, 7), [todayStr]);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);
  const [data, setData] = useState<BillsCalendarData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"calendar" | "agenda">("calendar");
  const [selectedDate, setSelectedDate] = useState<string | null>(todayStr);
  const [showNotificationModal, setShowNotificationModal] = useState<boolean>(false);
  const [showAddBillModal, setShowAddBillModal] = useState<boolean>(false);
  const [editingBill, setEditingBill] = useState<EnrichedBillItem | null>(null);

  // Notification state
  const [notifEnabled, setNotifEnabled] = useState<boolean>(true);
  const [notifLeadDays, setNotifLeadDays] = useState<number>(3);
  const [notifOnDueDate, setNotifOnDueDate] = useState<boolean>(true);
  const [notifPermission, setNotifPermission] = useState<string>("default");
  const [testNotifMessage, setTestNotifMessage] = useState<string | null>(null);
  const [savingNotif, setSavingNotif] = useState<boolean>(false);

  // Custom Bill form state
  const [billFormName, setBillFormName] = useState<string>("");
  const [billFormAmount, setBillFormAmount] = useState<string>("");
  const [billFormMinAmount, setBillFormMinAmount] = useState<string>("");
  const [billFormDueDate, setBillFormDueDate] = useState<string>(todayStr);
  const [billFormCategory, setBillFormCategory] = useState<string>("Credit Cards");
  const [billFormNotes, setBillFormNotes] = useState<string>("");
  const [submittingBill, setSubmittingBill] = useState<boolean>(false);

  // Check notification permission
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  // Fetch bills data for selected month
  const fetchCalendar = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/bills?month=${selectedMonth}`);
      if (!res.ok) {
        throw new Error(`Failed to load bills: ${res.statusText}`);
      }
      const json: BillsCalendarData = await res.json();
      setData(json);

      if (json.notificationSettings) {
        setNotifEnabled(json.notificationSettings.enabled);
        setNotifLeadDays(json.notificationSettings.leadDays);
        setNotifOnDueDate(json.notificationSettings.notifyOnDueDate);
      }
    } catch (err: any) {
      console.error("Error fetching bills calendar:", err);
      setError(err.message || "Failed to load bills calendar");
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar, refreshTrigger]);

  // Month navigation helpers
  const handlePrevMonth = () => {
    const [year, month] = selectedMonth.split("-").map(Number);
    let prevYear = year;
    let prevMonth = month - 1;
    if (prevMonth < 1) {
      prevMonth = 12;
      prevYear -= 1;
    }
    const formatted = `${prevYear}-${String(prevMonth).padStart(2, "0")}`;
    setSelectedMonth(formatted);
    setSelectedDate(`${formatted}-01`);
  };

  const handleNextMonth = () => {
    const [year, month] = selectedMonth.split("-").map(Number);
    let nextYear = year;
    let nextMonth = month + 1;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const formatted = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
    setSelectedMonth(formatted);
    setSelectedDate(`${formatted}-01`);
  };

  const handleToday = () => {
    setSelectedMonth(currentMonthStr);
    setSelectedDate(todayStr);
  };

  // Format month title
  const formattedMonthTitle = useMemo(() => {
    const [year, month] = selectedMonth.split("-").map(Number);
    return `${MONTH_NAMES[month - 1]} ${year}`;
  }, [selectedMonth]);

  // Toggle paid status
  const handleTogglePaid = async (bill: EnrichedBillItem) => {
    const newPaidStatus = !bill.isPaid;
    // Optimistic update
    if (data) {
      const updatedBills = data.bills.map((b) =>
        b.id === bill.id
          ? {
              ...b,
              isPaid: newPaidStatus,
              status: newPaidStatus ? ("paid" as BillStatus) : b.dueDate < todayStr ? ("overdue" as BillStatus) : ("upcoming" as BillStatus),
              paidDate: newPaidStatus ? todayStr : null,
            }
          : b
      );
      setData({ ...data, bills: updatedBills });
    }

    try {
      const res = await fetch(`/api/bills/${bill.id}/paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPaid: newPaidStatus,
          paidDate: newPaidStatus ? todayStr : null,
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to update bill payment status");
      }
      fetchCalendar();
    } catch (err: any) {
      console.error("Error toggling bill paid status:", err);
      fetchCalendar();
    }
  };

  // Delete bill
  const handleDeleteBill = async (billId: string) => {
    if (!confirm("Are you sure you want to remove this bill?")) return;
    try {
      const res = await fetch(`/api/bills/${billId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete bill");
      fetchCalendar();
    } catch (err: any) {
      console.error("Error deleting bill:", err);
      alert(err.message || "Failed to delete bill");
    }
  };

  // Save notification settings
  const handleSaveNotifications = async () => {
    try {
      setSavingNotif(true);
      const res = await fetch("/api/bills/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: notifEnabled,
          leadDays: notifLeadDays,
          notifyOnDueDate: notifOnDueDate,
        }),
      });
      if (!res.ok) throw new Error("Failed to update notification preferences");
      setShowNotificationModal(false);
      fetchCalendar();
    } catch (err: any) {
      console.error("Failed to save notification settings:", err);
      alert(err.message || "Failed to save settings");
    } finally {
      setSavingNotif(false);
    }
  };

  // Request notification permission and send test notification
  const handleSendTestNotification = async () => {
    try {
      setTestNotifMessage(null);
      let perm = notifPermission;
      if (typeof window !== "undefined" && "Notification" in window) {
        if (Notification.permission !== "granted") {
          perm = await Notification.requestPermission();
          setNotifPermission(perm);
        }
      }

      const res = await fetch("/api/bills/notifications/test", { method: "POST" });
      const json = await res.json();
      const notif = json.notification;

      if (perm === "granted" && typeof window !== "undefined" && "Notification" in window) {
        if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
          const reg = await navigator.serviceWorker.ready;
          reg.showNotification(notif.title, {
            body: notif.body,
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            data: { url: notif.url },
          });
        } else {
          new Notification(notif.title, {
            body: notif.body,
            icon: "/icon-192.png",
          });
        }
        setTestNotifMessage("Test notification sent! Check your device notifications.");
      } else {
        setTestNotifMessage(`Preview: "${notif.title} — ${notif.body}" (Enable browser notifications to see alerts outside app).`);
      }
    } catch (err: any) {
      console.error("Test notification error:", err);
      setTestNotifMessage("Could not send notification: " + err.message);
    }
  };

  // Handle Add/Edit Bill submit
  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billFormName || !billFormDueDate || !billFormAmount) {
      alert("Please provide a bill name, due date, and statement amount.");
      return;
    }

    try {
      setSubmittingBill(true);
      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingBill ? editingBill.id : undefined,
          accountId: editingBill?.accountId || null,
          name: billFormName,
          statementAmount: parseFloat(billFormAmount),
          minimumAmountDue: billFormMinAmount ? parseFloat(billFormMinAmount) : null,
          dueDate: billFormDueDate,
          category: billFormCategory,
          notes: billFormNotes || null,
        }),
      });

      if (!res.ok) throw new Error("Failed to save bill");
      setShowAddBillModal(false);
      setEditingBill(null);
      resetBillForm();
      fetchCalendar();
    } catch (err: any) {
      console.error("Error saving bill:", err);
      alert(err.message || "Failed to save bill");
    } finally {
      setSubmittingBill(false);
    }
  };

  const openAddBillModal = () => {
    setEditingBill(null);
    resetBillForm();
    setShowAddBillModal(true);
  };

  const openEditBillModal = (bill: EnrichedBillItem) => {
    setEditingBill(bill);
    setBillFormName(bill.name);
    setBillFormAmount(bill.statementAmount.toString());
    setBillFormMinAmount(bill.minimumAmountDue ? bill.minimumAmountDue.toString() : "");
    setBillFormDueDate(bill.dueDate);
    setBillFormCategory(bill.category || "Credit Cards");
    setBillFormNotes(bill.notes || "");
    setShowAddBillModal(true);
  };

  const resetBillForm = () => {
    setBillFormName("");
    setBillFormAmount("");
    setBillFormMinAmount("");
    setBillFormDueDate(selectedDate || todayStr);
    setBillFormCategory("Credit Cards");
    setBillFormNotes("");
  };

  // Group bills by due date for quick lookup in calendar
  const billsByDate = useMemo(() => {
    const map = new Map<string, EnrichedBillItem[]>();
    if (!data?.bills) return map;
    for (const b of data.bills) {
      const list = map.get(b.dueDate) || [];
      list.push(b);
      map.set(b.dueDate, list);
    }
    return map;
  }, [data]);

  // Calendar matrix calculation
  const calendarDays = useMemo(() => {
    const [year, month] = selectedMonth.split("-").map(Number);
    const firstDayOfMonth = new Date(year, month - 1, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month, 0).getDate();
    const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

    const days: Array<{
      dateStr: string;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSelected: boolean;
      bills: EnrichedBillItem[];
    }> = [];

    // Prev month padding
    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      const prevM = month - 1 === 0 ? 12 : month - 1;
      const prevY = month - 1 === 0 ? year - 1 : year;
      const dateStr = `${prevY}-${String(prevM).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      days.push({
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        bills: billsByDate.get(dateStr) || [],
      });
    }

    // Current month days
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      days.push({
        dateStr,
        dayNumber: dayNum,
        isCurrentMonth: true,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        bills: billsByDate.get(dateStr) || [],
      });
    }

    // Trailing days to complete 35 or 42 grid cells
    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      const nextM = month + 1 === 13 ? 1 : month + 1;
      const nextY = month + 1 === 13 ? year + 1 : year;
      const dateStr = `${nextY}-${String(nextM).padStart(2, "0")}-${String(i).padStart(2, "0")}`;
      days.push({
        dateStr,
        dayNumber: i,
        isCurrentMonth: false,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        bills: billsByDate.get(dateStr) || [],
      });
    }

    return days;
  }, [selectedMonth, todayStr, selectedDate, billsByDate]);

  // Selected date bills
  const selectedDateBills = useMemo(() => {
    if (!selectedDate) return [];
    return billsByDate.get(selectedDate) || [];
  }, [selectedDate, billsByDate]);

  // Format status badge
  const renderStatusBadge = (bill: EnrichedBillItem) => {
    if (bill.isPaid) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
          <Check className="w-3 h-3" />
          Paid
        </span>
      );
    }
    if (bill.status === "overdue") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/20 border border-rose-500/40 text-rose-300">
          <AlertCircle className="w-3 h-3" />
          Overdue
        </span>
      );
    }
    if (bill.status === "due_today") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/25 border border-amber-500/50 text-amber-300 animate-pulse">
          <Clock className="w-3 h-3" />
          Due Today
        </span>
      );
    }
    if (bill.status === "due_soon") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 border border-amber-500/35 text-amber-300">
          <Clock className="w-3 h-3" />
          Due in {bill.daysRemaining}d
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
        <Clock className="w-3 h-3" />
        Due in {bill.daysRemaining}d
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Tab Header with Controls */}
      <TabHeader
        title="Bills & Due Dates"
        description="Track statement balances, monthly due dates, and configure custom notification reminders."
        icon={CalendarDays}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowNotificationModal(true)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs sm:text-sm font-medium text-slate-200 transition-all hover:border-cyan-500/40"
              title="Notification Settings"
            >
              <Bell className={`w-4 h-4 ${notifEnabled ? "text-cyan-400" : "text-slate-400"}`} />
              <span className="hidden sm:inline">Notifications</span>
              {notifEnabled && (
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400/50" />
              )}
            </button>

            <button
              onClick={openAddBillModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-xs sm:text-sm font-medium text-white shadow-lg shadow-cyan-500/20 transition-all active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Add Bill</span>
            </button>

            <div className="flex items-center bg-[#151928] border border-white/10 rounded-xl p-0.5">
              <button
                onClick={() => setViewMode("calendar")}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === "calendar"
                    ? "bg-cyan-500/20 text-cyan-300 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
                title="Calendar View"
              >
                <CalendarIcon className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode("agenda")}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === "agenda"
                    ? "bg-cyan-500/20 text-cyan-300 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
                title="Agenda View"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        }
      />

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => fetchCalendar()}
            className="px-3 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
          <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
          <span className="text-sm">Loading bills & calendar...</span>
        </div>
      )}

      {/* KPI Summary Cards */}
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
              <div>
                <h4 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>{data.summary.nextBillDue.name}</span>
                  {data.summary.nextBillDue.account?.mask && (
                    <span className="text-xs font-normal text-slate-400">
                      (•••• {data.summary.nextBillDue.account.mask})
                    </span>
                  )}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Due {data.summary.nextBillDue.dueDate} · Min:{" "}
                  {formatCurrency(data.summary.nextBillDue.minimumAmountDue || 0, { decimals: 2 })}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-xl font-bold text-white">
                    {formatCurrency(data.summary.nextBillDue.statementAmount, { decimals: 2 })}
                  </div>
                  <div>{renderStatusBadge(data.summary.nextBillDue)}</div>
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
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs">
              <span>Upcoming</span>
              <span className="font-bold">{data?.summary.upcomingCount ?? 0}</span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
              <span>Paid</span>
              <span className="font-bold">{data?.summary.paidCount ?? 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Month Navigation Bar */}
      <div className="flex items-center justify-between bg-[#151928]/80 backdrop-blur-md rounded-2xl p-3 border border-white/10">
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrevMonth}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={handleNextMonth}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all"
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
            onClick={handleToday}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-semibold transition-all"
          >
            Current Month
          </button>
        </div>
      </div>

      {/* Main View: Calendar or Agenda */}
      {viewMode === "calendar" ? (
        <div className="space-y-6">
          {/* Calendar Grid Container */}
          <div className="rounded-2xl glass-card border border-white/10 overflow-hidden shadow-xl">
            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b border-white/10 bg-[#0E1222]/80 text-center text-xs font-semibold text-slate-400 py-3">
              {WEEKDAYS.map((day) => (
                <div key={day}>{day}</div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 auto-rows-fr gap-px bg-white/5">
              {calendarDays.map((day) => {
                const hasBills = day.bills.length > 0;
                const hasOverdue = day.bills.some((b) => b.status === "overdue" && !b.isPaid);
                const hasDueSoon = day.bills.some((b) => (b.status === "due_soon" || b.status === "due_today") && !b.isPaid);
                const allPaid = hasBills && day.bills.every((b) => b.isPaid);

                return (
                  <div
                    key={day.dateStr}
                    onClick={() => setSelectedDate(day.dateStr)}
                    className={`min-h-[90px] sm:min-h-[110px] p-1.5 sm:p-2 bg-[#0F1424] transition-all cursor-pointer flex flex-col justify-between hover:bg-[#151C33] relative ${
                      !day.isCurrentMonth ? "opacity-35" : ""
                    } ${
                      day.isSelected ? "ring-2 ring-cyan-400 ring-inset bg-[#141B32]" : ""
                    } ${day.isToday ? "border-t-2 border-t-cyan-400" : ""}`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs sm:text-sm font-semibold rounded-full w-6 h-6 flex items-center justify-center ${
                          day.isToday
                            ? "bg-cyan-500 text-white shadow-md shadow-cyan-500/30"
                            : day.isSelected
                            ? "text-cyan-300"
                            : "text-slate-300"
                        }`}
                      >
                        {day.dayNumber}
                      </span>
                      {hasBills && (
                        <div className="flex items-center gap-1">
                          {hasOverdue && (
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-sm shadow-rose-500" />
                          )}
                          {hasDueSoon && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400" />
                          )}
                          {allPaid && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bills badges stack */}
                    <div className="mt-1 space-y-1 overflow-y-auto max-h-[65px] no-scrollbar">
                      {day.bills.map((bill) => (
                        <div
                          key={bill.id}
                          className={`px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-medium truncate flex items-center justify-between border ${
                            bill.isPaid
                              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300/80 line-through"
                              : bill.status === "overdue"
                              ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                              : bill.status === "due_soon" || bill.status === "due_today"
                              ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                              : "bg-cyan-500/15 border-cyan-500/30 text-cyan-200"
                          }`}
                          title={`${bill.name}: ${formatCurrency(bill.statementAmount, { decimals: 2 })}`}
                        >
                          <span className="truncate mr-1">{bill.name.split(" ")[0]}</span>
                          <span className="shrink-0 font-bold">
                            {formatWholeDollar(bill.statementAmount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Date Detail Drawer / Panel */}
          {selectedDate && (
            <div className="rounded-2xl glass-card p-5 border border-white/10 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    Bills Due on {selectedDate}
                  </h3>
                </div>
                <div className="text-xs text-slate-400">
                  {selectedDateBills.length} {selectedDateBills.length === 1 ? "bill" : "bills"} scheduled
                </div>
              </div>

              {selectedDateBills.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-sm">
                  <p>No bills scheduled for {selectedDate}.</p>
                  <button
                    onClick={() => {
                      setBillFormDueDate(selectedDate);
                      openAddBillModal();
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-cyan-400 text-xs font-semibold transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Bill for this Date</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {selectedDateBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="rounded-xl bg-[#0F1424] p-4 border border-white/10 flex flex-col justify-between gap-3 hover:border-cyan-500/30 transition-all"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white text-base">{bill.name}</span>
                            {renderStatusBadge(bill)}
                          </div>
                          <div className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                            <span>Category: {bill.category || "General"}</span>
                            {bill.account?.mask && <span>•••• {bill.account.mask}</span>}
                          </div>
                        </div>

                        <div className="text-right">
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

                      <div className="flex items-center justify-between pt-2 border-t border-white/5">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleTogglePaid(bill)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                              bill.isPaid
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30"
                                : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{bill.isPaid ? "Mark as Unpaid" : "Mark as Paid"}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => openEditBillModal(bill)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                            title="Edit"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          {!bill.id.startsWith("derived_") && (
                            <button
                              onClick={() => handleDeleteBill(bill.id)}
                              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-all"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Agenda / List View */
        <div className="rounded-2xl glass-card p-5 border border-white/10 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <h3 className="text-base sm:text-lg font-bold text-white">
              All Bills for {formattedMonthTitle}
            </h3>
            <span className="text-xs text-slate-400">
              {data?.bills.length ?? 0} total bills
            </span>
          </div>

          {!data || data.bills.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              No bills scheduled for this month.
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {data.bills.map((bill) => (
                <div
                  key={bill.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] px-2 rounded-xl transition-all"
                >
                  <div className="flex items-start sm:items-center gap-3">
                    <button
                      onClick={() => handleTogglePaid(bill)}
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 transition-all ${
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
                        <span className={`font-bold text-white ${bill.isPaid ? "line-through text-slate-400" : ""}`}>
                          {bill.name}
                        </span>
                        {renderStatusBadge(bill)}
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

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEditBillModal(bill)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                        title="Edit"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {!bill.id.startsWith("derived_") && (
                        <button
                          onClick={() => handleDeleteBill(bill.id)}
                          className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-all"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Notification Settings Modal */}
      {showNotificationModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0F1424] border border-white/10 rounded-3xl p-6 max-w-lg w-full shadow-2xl relative space-y-5 animate-in fade-in duration-200">
            <button
              onClick={() => setShowNotificationModal(false)}
              className="absolute top-5 right-5 p-1 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all"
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
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                <div>
                  <div className="text-sm font-semibold text-white">Enable Bill Push Notifications</div>
                  <div className="text-xs text-slate-400">Send alerts before statement due dates</div>
                </div>
                <input
                  type="checkbox"
                  checked={notifEnabled}
                  onChange={(e) => setNotifEnabled(e.target.checked)}
                  className="w-5 h-5 rounded accent-cyan-400 cursor-pointer"
                />
              </div>

              {/* Lead days selector */}
              <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                <label className="text-sm font-semibold text-white block">
                  Notify Me In Advance:
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { days: 0, label: "On Due Date" },
                    { days: 1, label: "1 Day Before" },
                    { days: 2, label: "2 Days Before" },
                    { days: 3, label: "3 Days (Default)" },
                    { days: 5, label: "5 Days Before" },
                    { days: 7, label: "1 Week Before" },
                  ].map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setNotifLeadDays(opt.days)}
                      className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                        notifLeadDays === opt.days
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
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] border border-white/10">
                <div>
                  <div className="text-sm font-semibold text-white">Also Alert on Due Date</div>
                  <div className="text-xs text-slate-400">Receive a final alert the morning the bill is due</div>
                </div>
                <input
                  type="checkbox"
                  checked={notifOnDueDate}
                  onChange={(e) => setNotifOnDueDate(e.target.checked)}
                  className="w-5 h-5 rounded accent-cyan-400 cursor-pointer"
                />
              </div>

              {/* Browser permission info & test push */}
              <div className="p-3 rounded-2xl bg-white/[0.02] border border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Browser Permission:</span>
                  <span
                    className={`font-semibold capitalize ${
                      notifPermission === "granted"
                        ? "text-emerald-400"
                        : notifPermission === "denied"
                        ? "text-rose-400"
                        : "text-amber-400"
                    }`}
                  >
                    {notifPermission}
                  </span>
                </div>

                <div className="pt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleSendTestNotification}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-cyan-300 transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Test Notification</span>
                  </button>
                </div>

                {testNotifMessage && (
                  <p className="text-[11px] text-cyan-300 bg-cyan-500/10 p-2 rounded-lg border border-cyan-500/20">
                    {testNotifMessage}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowNotificationModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNotifications}
                disabled={savingNotif}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/25 transition-all"
              >
                {savingNotif ? "Saving..." : "Save Preferences"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Bill Modal */}
      {showAddBillModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0F1424] border border-white/10 rounded-3xl p-6 max-w-lg w-full shadow-2xl relative space-y-5 animate-in fade-in duration-200">
            <button
              onClick={() => setShowAddBillModal(false)}
              className="absolute top-5 right-5 p-1 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">
                  {editingBill ? "Edit Bill" : "Add Custom Bill"}
                </h3>
                <p className="text-xs text-slate-400">
                  Track recurring bills, utilities, loans, or subscriptions.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveBill} className="space-y-4 pt-2 border-t border-white/10">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Bill / Creditor Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Electric Utility, Auto Loan, Rent"
                  value={billFormName}
                  onChange={(e) => setBillFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-cyan-400 transition-all"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Statement Amount ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={billFormAmount}
                    onChange={(e) => setBillFormAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-cyan-400 transition-all"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Minimum Due ($) (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={billFormMinAmount}
                    onChange={(e) => setBillFormMinAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-cyan-400 transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={billFormDueDate}
                    onChange={(e) => setBillFormDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-cyan-400 transition-all"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Category
                  </label>
                  <select
                    value={billFormCategory}
                    onChange={(e) => setBillFormCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#151928] border border-white/10 text-white text-sm focus:outline-none focus:border-cyan-400 transition-all"
                  >
                    <option value="Credit Cards">Credit Cards</option>
                    <option value="Loans & Mortgages">Loans & Mortgages</option>
                    <option value="Utilities">Utilities</option>
                    <option value="Subscriptions">Subscriptions</option>
                    <option value="Insurance">Insurance</option>
                    <option value="Rent">Rent</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Autopay from Chase checking"
                  value={billFormNotes}
                  onChange={(e) => setBillFormNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-sm focus:outline-none focus:border-cyan-400 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddBillModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/5 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingBill}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-xs font-semibold text-white shadow-lg shadow-cyan-500/25 transition-all"
                >
                  {submittingBill ? "Saving..." : editingBill ? "Update Bill" : "Add Bill"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
