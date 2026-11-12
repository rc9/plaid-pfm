import test from "node:test";
import assert from "node:assert/strict";
import {
  parseBillDueDateInfo,
  getMonthCalendarGridInfo,
  formatSelectedDueDate,
  computeNewDueDateOverride,
  MONTH_NAMES,
  WEEKDAY_NAMES,
} from "./bill-date-picker";

test("lib/bill-date-picker - parseBillDueDateInfo", async (t) => {
  await t.test("extracts year, month, and day when override differs from original", () => {
    const info = parseBillDueDateInfo("2026-10-25", "2026-10-18");
    assert.equal(info.year, 2026);
    assert.equal(info.month, 10);
    assert.equal(info.yearStr, "2026");
    assert.equal(info.monthStr, "10");
    assert.equal(info.initialDay, 25);
    assert.equal(info.defaultDay, 18);
    assert.equal(info.isOrigInSameMonth, true);
    assert.equal(info.monthName, "October");
  });

  await t.test("recognizes when original date is in a different month", () => {
    const info = parseBillDueDateInfo("2026-11-05", "2026-10-18");
    assert.equal(info.year, 2026);
    assert.equal(info.month, 11);
    assert.equal(info.initialDay, 5);
    assert.equal(info.defaultDay, 18);
    assert.equal(info.isOrigInSameMonth, false);
    assert.equal(info.monthName, "November");
  });

  await t.test("handles null or undefined inputs with safe fallbacks", () => {
    const info = parseBillDueDateInfo(null, null);
    assert.equal(info.year, 2026);
    assert.equal(info.month, 1);
    assert.equal(info.initialDay, 1);
    assert.equal(info.defaultDay, 1);
    assert.equal(info.monthName, "January");
  });
});

test("lib/bill-date-picker - getMonthCalendarGridInfo", async (t) => {
  await t.test("calculates 31-day months and weekday offsets accurately", () => {
    // October 2026: 31 days, starts on Thursday (index 4)
    const oct = getMonthCalendarGridInfo(2026, 10);
    assert.equal(oct.totalDays, 31);
    assert.equal(oct.firstDayOfWeek, 4);
    assert.equal(oct.leadingBlanks, 4);
    assert.equal(oct.days.length, 31);
    assert.equal(oct.days[0], 1);
    assert.equal(oct.days[30], 31);
  });

  await t.test("calculates 30-day months starting on Sunday", () => {
    // November 2026: 30 days, starts on Sunday (index 0)
    const nov = getMonthCalendarGridInfo(2026, 11);
    assert.equal(nov.totalDays, 30);
    assert.equal(nov.firstDayOfWeek, 0);
    assert.equal(nov.leadingBlanks, 0);
    assert.equal(nov.days.length, 30);
  });

  await t.test("correctly differentiates leap year February from non-leap year", () => {
    // 2026 is non-leap year: 28 days
    const feb2026 = getMonthCalendarGridInfo(2026, 2);
    assert.equal(feb2026.totalDays, 28);
    assert.equal(feb2026.days.length, 28);

    // 2028 is leap year: 29 days
    const feb2028 = getMonthCalendarGridInfo(2028, 2);
    assert.equal(feb2028.totalDays, 29);
    assert.equal(feb2028.days.length, 29);
  });
});

test("lib/bill-date-picker - formatSelectedDueDate", async (t) => {
  await t.test("formats date with weekday and month name", () => {
    const formatted1 = formatSelectedDueDate(2026, 10, 22);
    assert.equal(formatted1, "Thursday, October 22, 2026");

    const formatted2 = formatSelectedDueDate(2026, 11, 1);
    assert.equal(formatted2, "Sunday, November 1, 2026");
  });

  await t.test("returns empty string if year, month, or day is missing", () => {
    assert.equal(formatSelectedDueDate(0, 10, 15), "");
    assert.equal(formatSelectedDueDate(2026, 0, 15), "");
    assert.equal(formatSelectedDueDate(2026, 10, 0), "");
  });
});

test("lib/bill-date-picker - computeNewDueDateOverride", async (t) => {
  await t.test("returns null when selected day matches default statement day in same month", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };
    const result = computeNewDueDateOverride(18, info);
    assert.equal(result, null);
  });

  await t.test("formats YYYY-MM-DD when selected day differs from default", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };
    const result = computeNewDueDateOverride(25, info);
    assert.equal(result, "2026-10-25");
  });

  await t.test("formats YYYY-MM-DD even if day matches defaultDay when not in same month", () => {
    const info = {
      yearStr: "2026",
      monthStr: "11",
      defaultDay: 18, // original was Oct 18, current is Nov 18
      isOrigInSameMonth: false,
    };
    const result = computeNewDueDateOverride(18, info);
    assert.equal(result, "2026-11-18");
  });

  await t.test("pads single-digit days with leading zero", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };
    const result = computeNewDueDateOverride(5, info);
    assert.equal(result, "2026-10-05");
  });
});

test("lib/bill-date-picker - constants", () => {
  assert.equal(MONTH_NAMES.length, 12);
  assert.equal(MONTH_NAMES[0], "January");
  assert.equal(MONTH_NAMES[11], "December");
  assert.equal(WEEKDAY_NAMES.length, 7);
  assert.deepEqual(WEEKDAY_NAMES, ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
});
