"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { EnrichedBillItem } from "@/services/bills.service";
import {
  parseBillDueDateInfo,
  getMonthCalendarGridInfo,
  formatSelectedDueDate,
  computeNewDueDateOverride,
  WEEKDAY_NAMES,
} from "@/lib/bill-date-picker";

export interface UseBillDatePickerProps {
  isOpen: boolean;
  bill: EnrichedBillItem;
  onClose: () => void;
  onSaveDueDate: (newDueDate: string | null) => Promise<void> | void;
}

export function useBillDatePicker({
  isOpen,
  bill,
  onClose,
  onSaveDueDate,
}: UseBillDatePickerProps) {
  const effectiveDueDate = bill.dueDateOverride || bill.dueDate;

  const dateInfo = useMemo(() => {
    return parseBillDueDateInfo(effectiveDueDate, bill.dueDate);
  }, [effectiveDueDate, bill.dueDate]);

  const [selectedDay, setSelectedDay] = useState<number>(dateInfo.initialDay);
  const [saving, setSaving] = useState<boolean>(false);

  // Initialize selected day when popover opens or effective date changes
  useEffect(() => {
    if (isOpen && effectiveDueDate) {
      const parts = effectiveDueDate.split("-");
      const d = parseInt(parts[2] || "1", 10);
      setSelectedDay(d);
    }
  }, [isOpen, effectiveDueDate]);

  // Handle escape key to dismiss
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, saving]);

  const gridInfo = useMemo(() => {
    return getMonthCalendarGridInfo(dateInfo.year, dateInfo.month);
  }, [dateInfo.year, dateInfo.month]);

  const formattedSelectedDate = useMemo(() => {
    return formatSelectedDueDate(dateInfo.year, dateInfo.month, selectedDay);
  }, [dateInfo.year, dateInfo.month, selectedDay]);

  const isCurrentSelectionOriginal =
    dateInfo.isOrigInSameMonth && selectedDay === dateInfo.defaultDay;
  const hasActiveOverride = Boolean(bill.dueDateOverride);

  const handleSelectDay = useCallback((dayNum: number) => {
    setSelectedDay(dayNum);
  }, []);

  const handleSave = useCallback(async () => {
    try {
      setSaving(true);
      const newDueDate = computeNewDueDateOverride(selectedDay, dateInfo);
      await onSaveDueDate(newDueDate);
      onClose();
    } catch (err) {
      console.error("Failed to save bill due date:", err);
    } finally {
      setSaving(false);
    }
  }, [selectedDay, dateInfo, onSaveDueDate, onClose]);

  const handleResetToDefault = useCallback(async () => {
    try {
      setSaving(true);
      await onSaveDueDate(null);
      onClose();
    } catch (err) {
      console.error("Failed to reset bill due date:", err);
    } finally {
      setSaving(false);
    }
  }, [onSaveDueDate, onClose]);

  return {
    ...dateInfo,
    ...gridInfo,
    weekdayNames: WEEKDAY_NAMES,
    selectedDay,
    saving,
    formattedSelectedDate,
    isCurrentSelectionOriginal,
    hasActiveOverride,
    handleSelectDay,
    handleSave,
    handleResetToDefault,
  };
}
