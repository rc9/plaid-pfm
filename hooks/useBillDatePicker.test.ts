import test from "node:test";
import assert from "node:assert/strict";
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

test("useBillDatePicker hook", async (t) => {
  await t.test("derives month, year, and grid layout locked to bill's effective due date", () => {
    // Bill with override in October 2026
    const bill = createMockBill({
      dueDate: "2026-10-18",
      dueDateOverride: "2026-10-25",
    });

    const hook = renderHookHarness({ isOpen: true, bill });

    assert.equal(hook.year, 2026);
    assert.equal(hook.month, 10);
    assert.equal(hook.monthName, "October");
    assert.equal(hook.selectedDay, 25);
    assert.equal(hook.defaultDay, 18);
    assert.equal(hook.isOrigInSameMonth, true);
    assert.equal(hook.hasActiveOverride, true);
    assert.equal(hook.isCurrentSelectionOriginal, false);
    assert.equal(hook.totalDays, 31);
    assert.equal(hook.firstDayOfWeek, 4); // Thursday
    assert.equal(hook.formattedSelectedDate, "Sunday, October 25, 2026");
    assert.equal(hook.weekdayNames.length, 7);
  });

  await t.test("initializes with default statement date when no override exists", () => {
    // November 2026 bill without override
    const bill = createMockBill({
      dueDate: "2026-11-05",
      dueDateOverride: null,
    });

    const hook = renderHookHarness({ isOpen: true, bill });

    assert.equal(hook.year, 2026);
    assert.equal(hook.month, 11);
    assert.equal(hook.monthName, "November");
    assert.equal(hook.selectedDay, 5);
    assert.equal(hook.defaultDay, 5);
    assert.equal(hook.isOrigInSameMonth, true);
    assert.equal(hook.hasActiveOverride, false);
    assert.equal(hook.isCurrentSelectionOriginal, true);
    assert.equal(hook.totalDays, 30);
    assert.equal(hook.firstDayOfWeek, 0); // Sunday
    assert.equal(hook.formattedSelectedDate, "Thursday, November 5, 2026");
  });

  await t.test("handleSave passes formatted YYYY-MM-DD when override day differs from default", async () => {
    let savedDueDate: string | null | undefined = undefined;
    let closed = false;

    const bill = createMockBill({
      dueDate: "2026-10-18",
      dueDateOverride: "2026-10-25",
    });

    const hook = renderHookHarness({
      isOpen: true,
      bill,
      onClose: () => { closed = true; },
      onSaveDueDate: (d) => { savedDueDate = d; },
    });

    await hook.handleSave();

    assert.equal(savedDueDate, "2026-10-25");
    assert.equal(closed, true);
  });

  await t.test("handleSave clears override (sends null) when selected day matches original statement date", async () => {
    let savedDueDate: string | null | undefined = undefined;
    let closed = false;

    const bill = createMockBill({
      dueDate: "2026-10-18",
      dueDateOverride: null, // effective date is 18
    });

    const hook = renderHookHarness({
      isOpen: true,
      bill,
      onClose: () => { closed = true; },
      onSaveDueDate: (d) => { savedDueDate = d; },
    });

    // 18th is the original date
    assert.equal(hook.isCurrentSelectionOriginal, true);

    await hook.handleSave();

    assert.equal(savedDueDate, null);
    assert.equal(closed, true);
  });

  await t.test("handleResetToDefault sends null and closes popover", async () => {
    let savedDueDate: string | null | undefined = undefined;
    let closed = false;

    const bill = createMockBill({
      dueDate: "2026-10-18",
      dueDateOverride: "2026-10-28",
    });

    const hook = renderHookHarness({
      isOpen: true,
      bill,
      onClose: () => { closed = true; },
      onSaveDueDate: (d) => { savedDueDate = d; },
    });

    await hook.handleResetToDefault();

    assert.equal(savedDueDate, null);
    assert.equal(closed, true);
  });

  await t.test("handles leap year February and 30-day month metrics", () => {
    // February 2028 (leap year)
    const feb2028Bill = createMockBill({ dueDate: "2028-02-14" });
    const febHook = renderHookHarness({ isOpen: true, bill: feb2028Bill });
    assert.equal(febHook.totalDays, 29);

    // February 2026 (non-leap year)
    const feb2026Bill = createMockBill({ dueDate: "2026-02-14" });
    const feb2026Hook = renderHookHarness({ isOpen: true, bill: feb2026Bill });
    assert.equal(feb2026Hook.totalDays, 28);
  });
});
