import test from "node:test";
import assert from "node:assert/strict";
import {
  parseBillDueDateInfo,
  getMonthCalendarGridInfo,
  formatSelectedDueDate,
  computeNewDueDateOverride,
} from "@/lib/bill-date-picker";

// Test suite for bill due date business logic functions
test("BillDatePicker business logic functions", async (t) => {
  await t.test("parseBillDueDateInfo extracts month, year, and compares original bill date", () => {
    // Overridden bill: 25th overridden from 18th in same month
    const info = parseBillDueDateInfo("2026-10-25", "2026-10-18");
    assert.equal(info.year, 2026);
    assert.equal(info.month, 10);
    assert.equal(info.monthName, "October");
    assert.equal(info.initialDay, 25);
    assert.equal(info.defaultDay, 18);
    assert.equal(info.isOrigInSameMonth, true);

    // Cross-month or default bill without override
    const defaultInfo = parseBillDueDateInfo("2026-11-05", "2026-11-05");
    assert.equal(defaultInfo.month, 11);
    assert.equal(defaultInfo.monthName, "November");
    assert.equal(defaultInfo.initialDay, 5);
    assert.equal(defaultInfo.defaultDay, 5);
    assert.equal(defaultInfo.isOrigInSameMonth, true);
  });

  await t.test("getMonthCalendarGridInfo calculates correct days in month and starting weekday", () => {
    // October 2026: 31 days, starts on Thursday (index 4)
    const octGrid = getMonthCalendarGridInfo(2026, 10);
    assert.equal(octGrid.totalDays, 31);
    assert.equal(octGrid.firstDayOfWeek, 4); // Thursday
    assert.equal(octGrid.days.length, 31);
    assert.equal(octGrid.days[0], 1);
    assert.equal(octGrid.days[30], 31);

    // November 2026: 30 days, starts on Sunday (index 0)
    const novGrid = getMonthCalendarGridInfo(2026, 11);
    assert.equal(novGrid.totalDays, 30);
    assert.equal(novGrid.firstDayOfWeek, 0); // Sunday

    // February 2026 (non-leap year): 28 days
    const febGrid2026 = getMonthCalendarGridInfo(2026, 2);
    assert.equal(febGrid2026.totalDays, 28);

    // February 2028 (leap year): 29 days
    const febGrid2028 = getMonthCalendarGridInfo(2028, 2);
    assert.equal(febGrid2028.totalDays, 29);
  });

  await t.test("formatSelectedDueDate formats date with weekday and month", () => {
    const formatted = formatSelectedDueDate(2026, 10, 22);
    assert.equal(formatted, "Thursday, October 22, 2026");

    const formattedSunday = formatSelectedDueDate(2026, 11, 1);
    assert.equal(formattedSunday, "Sunday, November 1, 2026");
  });

  await t.test("computeNewDueDateOverride returns null when matching default and formatted string when overriding", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };

    // Selecting default day (18) clears override
    const payloadDefault = computeNewDueDateOverride(18, info);
    assert.equal(payloadDefault, null);

    // Selecting different day (25) creates override
    const payloadNew = computeNewDueDateOverride(25, info);
    assert.equal(payloadNew, "2026-10-25");

    // Zero-padding single digit day (5)
    const payloadSingleDigit = computeNewDueDateOverride(5, info);
    assert.equal(payloadSingleDigit, "2026-10-05");
  });
});
