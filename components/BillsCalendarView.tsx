"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Calendar as CalendarIcon,
  Bell,
  AlertCircle,
  List,
  CalendarDays,
} from "lucide-react";
import { TabHeader } from "./TabHeader";
import { EnrichedBillItem, BillsCalendarData, BillStatus, getBillPastDueDate, isLoanBill } from "@/services/bills.service";
import { billsClientService } from "@/app-services/bills/BillsService";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";
import {
  BillsSummaryCards,
  BillsMonthNav,
  BillsCalendarGrid,
  BillsDayDetails,
  BillsAgendaView,
  BillsNotificationModal,
  MarkBillPaidModal,
  BillPaymentPopover,
  CalendarDayItem,
} from "./bills";

interface BillsCalendarViewProps {
  isOffline?: boolean;
  refreshTrigger?: number | boolean;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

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
  const [selectedBillForPopover, setSelectedBillForPopover] = useState<EnrichedBillItem | null>(null);
  const [billToMarkPaid, setBillToMarkPaid] = useState<EnrichedBillItem | null>(null);

  // Notification state
  const [notifEnabled, setNotifEnabled] = useState<boolean>(true);
  const [notifLeadDays, setNotifLeadDays] = useState<number>(3);
  const [notifOnDueDate, setNotifOnDueDate] = useState<boolean>(true);
  const [notifPermission, setNotifPermission] = useState<string>("default");
  const [testNotifMessage, setTestNotifMessage] = useState<string | null>(null);
  const [savingNotif, setSavingNotif] = useState<boolean>(false);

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

      if (isDownloadedOnPhone()) {
        await pwaStorage.saveBills(selectedMonth, json);
      }

      if (json.notificationSettings) {
        setNotifEnabled(json.notificationSettings.enabled);
        setNotifLeadDays(json.notificationSettings.leadDays);
        setNotifOnDueDate(json.notificationSettings.notifyOnDueDate);
      }
    } catch (err: any) {
      console.error("Error fetching bills calendar:", err);
      if (isDownloadedOnPhone()) {
        const cached = await pwaStorage.getBills(selectedMonth);
        if (cached) {
          setData(cached);
          if (cached.notificationSettings) {
            setNotifEnabled(cached.notificationSettings.enabled);
            setNotifLeadDays(cached.notificationSettings.leadDays);
            setNotifOnDueDate(cached.notificationSettings.notifyOnDueDate);
          }
          setError(null);
          setLoading(false);
          return;
        }
      }
      setError(err.message || "Failed to load bills calendar");
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar, refreshTrigger]);

  // Earliest allowed month is 3 months back from the current month (e.g. 2026-11 -> 2026-08)
  const defaultMinMonth = useMemo(() => {
    const [y, m] = currentMonthStr.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 - 3, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }, [currentMonthStr]);

  const minMonth = data?.minMonth || defaultMinMonth;
  const maxMonth = data?.maxMonth || currentMonthStr;

  const prevMonthStr = useMemo(() => {
    const [year, month] = selectedMonth.split("-").map(Number);
    let prevYear = year;
    let prevMonth = month - 1;
    if (prevMonth < 1) {
      prevMonth = 12;
      prevYear -= 1;
    }
    return `${prevYear}-${String(prevMonth).padStart(2, "0")}`;
  }, [selectedMonth]);

  const nextMonthStr = useMemo(() => {
    const [year, month] = selectedMonth.split("-").map(Number);
    let nextYear = year;
    let nextMonth = month + 1;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
  }, [selectedMonth]);

  const canPrevMonth = useMemo(() => {
    if (data?.allowedMonths) {
      return data.allowedMonths.includes(prevMonthStr);
    }
    return prevMonthStr >= minMonth;
  }, [data?.allowedMonths, prevMonthStr, minMonth]);

  const canNextMonth = useMemo(() => {
    if (data?.allowedMonths) {
      return data.allowedMonths.includes(nextMonthStr);
    }
    return nextMonthStr <= maxMonth;
  }, [data?.allowedMonths, nextMonthStr, maxMonth]);

  // Clamp selectedMonth if out of bounds from returned API metadata
  useEffect(() => {
    if (data?.minMonth && selectedMonth < data.minMonth) {
      setSelectedMonth(data.minMonth);
      setSelectedDate(`${data.minMonth}-01`);
    } else if (data?.maxMonth && selectedMonth > data.maxMonth) {
      setSelectedMonth(data.maxMonth);
      setSelectedDate(`${data.maxMonth}-01`);
    }
  }, [data?.minMonth, data?.maxMonth, selectedMonth]);

  // Month navigation helpers
  const handlePrevMonth = () => {
    if (!canPrevMonth) return;
    setSelectedMonth(prevMonthStr);
    setSelectedDate(`${prevMonthStr}-01`);
  };

  const handleNextMonth = () => {
    if (!canNextMonth) return;
    setSelectedMonth(nextMonthStr);
    setSelectedDate(`${nextMonthStr}-01`);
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

  // Keep popover bill details synced when calendar data updates
  useEffect(() => {
    if (selectedBillForPopover && data?.bills) {
      const refreshed = data.bills.find((b) => b.id === selectedBillForPopover.id);
      if (refreshed) {
        setSelectedBillForPopover(refreshed);
      }
    }
  }, [data, selectedBillForPopover]);

  // Toggle or open modal to mark as paid
  const handleTogglePaid = async (bill: EnrichedBillItem) => {
    if (bill.isPaid) {
      await handleMarkUnpaid(bill);
    } else {
      setBillToMarkPaid(bill);
    }
  };

  const handleMarkUnpaid = async (bill: EnrichedBillItem) => {
    // Break PWA cache for this specific item on write
    if (isDownloadedOnPhone()) {
      const month = (bill.dueDate || selectedMonth).slice(0, 7);
      await pwaStorage.invalidateBill(bill.id, month);
    }

    // Optimistic update
    if (data) {
      const updatedBills = data.bills.map((b) =>
        b.id === bill.id
          ? {
              ...b,
              isPaid: false,
              status:
                todayStr > (isLoanBill(b, b.account) ? b.dueDate : getBillPastDueDate(b.dueDate))
                  ? ("overdue" as BillStatus)
                  : ("upcoming" as BillStatus),
              paidDate: null,
              isPaidOverridden: true,
              paidTransactionIds: [],
              paidTransactions: [],
              isGuessedPaid: false,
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
          isPaid: false,
          paidDate: null,
          paidTransactionIds: [],
          isPaidOverridden: true,
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to update bill payment status");
      }
      fetchCalendar();
    } catch (err: any) {
      console.error("Error marking bill unpaid:", err);
      fetchCalendar();
    }
  };

  const handleConfirmMarkPaid = async (
    bill: EnrichedBillItem,
    paidDate: string,
    selectedTransactionIds: string[]
  ) => {
    // Break PWA cache for this specific item on write
    if (isDownloadedOnPhone()) {
      const month = (bill.dueDate || paidDate || selectedMonth).slice(0, 7);
      await pwaStorage.invalidateBill(bill.id, month);
    }

    // Optimistic update
    if (data) {
      const updatedBills = data.bills.map((b) =>
        b.id === bill.id
          ? {
              ...b,
              isPaid: true,
              status: "paid" as BillStatus,
              paidDate,
              isPaidOverridden: true,
              paidTransactionIds: selectedTransactionIds,
              isGuessedPaid: false,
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
          isPaid: true,
          paidDate,
          paidTransactionIds: selectedTransactionIds,
          isPaidOverridden: true,
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to mark bill as paid");
      }
      await fetchCalendar();
    } catch (err: any) {
      console.error("Error marking bill as paid:", err);
      await fetchCalendar();
      throw err;
    }
  };

  const handleUpdateDueDate = async (bill: EnrichedBillItem, newDueDate: string | null) => {
    // Break PWA cache for this specific item on write
    if (isDownloadedOnPhone()) {
      const prevMonth = (bill.dueDate || selectedMonth).slice(0, 7);
      await pwaStorage.invalidateBill(bill.id, prevMonth);
      if (newDueDate) {
        const newMonth = newDueDate.slice(0, 7);
        if (newMonth !== prevMonth) {
          await pwaStorage.invalidateBill(bill.id, newMonth);
        }
      }
    }

    // Optimistic update
    if (data) {
      const isLoan = isLoanBill(bill, bill.account);
      const effectiveDueDate = newDueDate || bill.dueDate;
      const pastDueDate = isLoan ? effectiveDueDate : getBillPastDueDate(effectiveDueDate);
      const isOverdue = todayStr > pastDueDate;

      const updatedBills = data.bills.map((b) =>
        b.id === bill.id
          ? {
              ...b,
              dueDate: effectiveDueDate,
              isDueDateOverridden: Boolean(newDueDate),
              status: b.isPaid
                ? ("paid" as BillStatus)
                : isOverdue
                ? ("overdue" as BillStatus)
                : todayStr === pastDueDate
                ? ("due_today" as BillStatus)
                : ("upcoming" as BillStatus),
            }
          : b
      );
      setData({ ...data, bills: updatedBills });

      if (selectedBillForPopover && selectedBillForPopover.id === bill.id) {
        setSelectedBillForPopover({
          ...selectedBillForPopover,
          dueDate: effectiveDueDate,
          isDueDateOverridden: Boolean(newDueDate),
        });
      }
    }

    try {
      const updated = await billsClientService.updateDueDate(bill.id, newDueDate, bill.dueDate);
      if (selectedBillForPopover && selectedBillForPopover.id === bill.id) {
        setSelectedBillForPopover((prev) =>
          prev ? { ...prev, dueDate: updated.dueDate, isDueDateOverridden: updated.isDueDateOverridden } : null
        );
      }
      fetchCalendar();
    } catch (err: any) {
      console.error("Error updating bill due date:", err);
      fetchCalendar();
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
        setTestNotifMessage(
          `Preview: "${notif.title} — ${notif.body}" (Enable browser notifications to see alerts outside app).`
        );
      }
    } catch (err: any) {
      console.error("Test notification error:", err);
      setTestNotifMessage("Could not send notification: " + err.message);
    }
  };

  // Group bills by due date for quick lookup in calendar
  const billsByDate = useMemo(() => {
    const map = new Map<string, EnrichedBillItem[]>();
    if (!data?.bills) return map;
    for (const b of data.bills) {
      const billDate = b.dueDate;
      const list = map.get(billDate) || [];
      list.push(b);
      map.set(billDate, list);
    }
    return map;
  }, [data]);

  // Calendar matrix calculation
  const calendarDays = useMemo(() => {
    const [year, month] = selectedMonth.split("-").map(Number);
    const firstDayOfMonth = new Date(year, month - 1, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month, 0).getDate();
    const daysInPrevMonth = new Date(year, month - 1, 0).getDate();

    const days: CalendarDayItem[] = [];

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
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs sm:text-sm font-medium text-slate-200 transition-all hover:border-cyan-500/40 cursor-pointer"
              title="Notification Settings"
            >
              <Bell className={`w-4 h-4 ${notifEnabled ? "text-cyan-400" : "text-slate-400"}`} />
              <span className="hidden sm:inline">Notifications</span>
              {notifEnabled && (
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400/50" />
              )}
            </button>

            <div className="flex items-center bg-[#151928] border border-white/10 rounded-xl p-0.5">
              <button
                onClick={() => setViewMode("calendar")}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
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
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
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
            className="px-3 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold cursor-pointer"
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
      <BillsSummaryCards data={data} />

      {/* Month Navigation Bar */}
      <BillsMonthNav
        formattedMonthTitle={formattedMonthTitle}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onToday={handleToday}
        canPrevMonth={canPrevMonth}
        canNextMonth={canNextMonth}
      />

      {/* Main View: Calendar or Agenda */}
      {viewMode === "calendar" ? (
        <div className="space-y-6">
          <BillsCalendarGrid
            calendarDays={calendarDays}
            onSelectDate={setSelectedDate}
          />

          {selectedDate && (
            <BillsDayDetails
              selectedDate={selectedDate}
              bills={selectedDateBills}
              onTogglePaid={handleTogglePaid}
              onSelectBill={(b) => setSelectedBillForPopover(b)}
              onOpenMarkPaid={(b) => setBillToMarkPaid(b)}
            />
          )}
        </div>
      ) : (
        <BillsAgendaView
          formattedMonthTitle={formattedMonthTitle}
          bills={data?.bills || []}
          onTogglePaid={handleTogglePaid}
          onSelectBill={(b) => setSelectedBillForPopover(b)}
          onOpenMarkPaid={(b) => setBillToMarkPaid(b)}
        />
      )}

      {/* Bill Payment Details Popover */}
      <BillPaymentPopover
        isOpen={Boolean(selectedBillForPopover)}
        onClose={() => setSelectedBillForPopover(null)}
        bill={selectedBillForPopover}
        onToggleUnpaid={handleMarkUnpaid}
        onOpenMarkPaid={(b) => {
          setSelectedBillForPopover(null);
          setBillToMarkPaid(b);
        }}
        onUpdateDueDate={handleUpdateDueDate}
      />

      {/* Mark Bill Paid Modal with Transaction Selector */}
      <MarkBillPaidModal
        isOpen={Boolean(billToMarkPaid)}
        onClose={() => setBillToMarkPaid(null)}
        bill={billToMarkPaid}
        onConfirm={handleConfirmMarkPaid}
      />

      {/* Notification Settings Modal */}
      <BillsNotificationModal
        isOpen={showNotificationModal}
        onClose={() => setShowNotificationModal(false)}
        enabled={notifEnabled}
        onChangeEnabled={setNotifEnabled}
        leadDays={notifLeadDays}
        onChangeLeadDays={setNotifLeadDays}
        notifyOnDueDate={notifOnDueDate}
        onChangeNotifyOnDueDate={setNotifOnDueDate}
        permission={notifPermission}
        onSendTest={handleSendTestNotification}
        testMessage={testNotifMessage}
        onSave={handleSaveNotifications}
        saving={savingNotif}
      />
    </div>
  );
}
