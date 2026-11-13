import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { useBillDatePicker } from "./useBillDatePicker";
import { EnrichedBillItem } from "@/services/bills.service";

function createMockBill(overrides: Partial<EnrichedBillItem> = {}): EnrichedBillItem {
  return {
    id: "bill_test_1",
    userId: "user_test",
    accountId: "acc_test",
    name: "Chase Sapphire Preferred",
    statementAmount: 1450.75,
    minimumAmountDue: 29.02,
    dueDate: "2026-10-18",
    dueDateOverride: null,
    isPaid: false,
    paidDate: null,
    isPaidOverridden: false,
    paidTransactionIds: [],
    autoPayEnabled: false,
    category: "Credit Cards",
    notes: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "upcoming",
    daysRemaining: 7,
    ...overrides,
  };
}

function renderHookHarness(props: {
  isOpen: boolean;
  bill: EnrichedBillItem;
  onClose?: () => void;
  onSaveDueDate?: (d: string | null) => Promise<void> | void;
}) {
  let captured: ReturnType<typeof useBillDatePicker> | null = null;

  function Harness() {
    captured = useBillDatePicker({
      isOpen: props.isOpen,
      bill: props.bill,
      onClose: props.onClose || (() => {}),
      onSaveDueDate: props.onSaveDueDate || (() => {}),
    });
    return null;
  }

  renderToString(React.createElement(Harness));
  return captured!;
}

describe("useBillDatePicker hook", () => {
  it("derives month, year, and grid layout locked to bill's due date", () => {
    // Bill with override in October 2026
    const bill = createMockBill({
      dueDate: "2026-10-25",
      isDueDateOverridden: true,
    });

    const hook = renderHookHarness({ isOpen: true, bill });

    expect(hook.year).toBe(2026);
    expect(hook.month).toBe(10);
    expect(hook.monthName).toBe("October");
    expect(hook.selectedDay).toBe(25);
    expect(hook.hasActiveOverride).toBe(true);
    expect(hook.totalDays).toBe(31);
    expect(hook.firstDayOfWeek).toBe(4); // Thursday
    expect(hook.formattedSelectedDate).toBe("Sunday, October 25, 2026");
    expect(hook.weekdayNames.length).toBe(7);
  });

  it("initializes with due date when no override exists", () => {
    // November 2026 bill without override
    const bill = createMockBill({
      dueDate: "2026-11-05",
      isDueDateOverridden: false,
    });

    const hook = renderHookHarness({ isOpen: true, bill });

    expect(hook.year).toBe(2026);
    expect(hook.month).toBe(11);
    expect(hook.monthName).toBe("November");
    expect(hook.selectedDay).toBe(5);
    expect(hook.hasActiveOverride).toBe(false);
    expect(hook.totalDays).toBe(30);
    expect(hook.firstDayOfWeek).toBe(0); // Sunday
    expect(hook.formattedSelectedDate).toBe("Thursday, November 5, 2026");
  });

  it("handleSave passes formatted YYYY-MM-DD", async () => {
    const onSaveDueDate = vi.fn();
    const onClose = vi.fn();

    const bill = createMockBill({
      dueDate: "2026-10-25",
      isDueDateOverridden: true,
    });

    const hook = renderHookHarness({
      isOpen: true,
      bill,
      onClose,
      onSaveDueDate,
    });

    await hook.handleSave();

    expect(onSaveDueDate).toHaveBeenCalledWith("2026-10-25");
    expect(onClose).toHaveBeenCalled();
  });

  it("handleResetToDefault sends null and closes popover", async () => {
    const onSaveDueDate = vi.fn();
    const onClose = vi.fn();

    const bill = createMockBill({
      dueDate: "2026-10-28",
      isDueDateOverridden: true,
    });

    const hook = renderHookHarness({
      isOpen: true,
      bill,
      onClose,
      onSaveDueDate,
    });

    await hook.handleResetToDefault();

    expect(onSaveDueDate).toHaveBeenCalledWith(null);
    expect(onClose).toHaveBeenCalled();
  });

  it("handles leap year February and 30-day month metrics", () => {
    // February 2028 (leap year)
    const feb2028Bill = createMockBill({ dueDate: "2028-02-14" });
    const febHook = renderHookHarness({ isOpen: true, bill: feb2028Bill });
    expect(febHook.totalDays).toBe(29);

    // February 2026 (non-leap year)
    const feb2026Bill = createMockBill({ dueDate: "2026-02-14" });
    const feb2026Hook = renderHookHarness({ isOpen: true, bill: feb2026Bill });
    expect(feb2026Hook.totalDays).toBe(28);
  });
});
