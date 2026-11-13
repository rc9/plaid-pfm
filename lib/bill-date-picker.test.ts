import { describe, it, expect } from "vitest";
import {
  parseBillDueDateInfo,
  getMonthCalendarGridInfo,
  formatSelectedDueDate,
  computeNewDueDateOverride,
  MONTH_NAMES,
  WEEKDAY_NAMES,
} from "./bill-date-picker";

describe("lib/bill-date-picker - parseBillDueDateInfo", () => {
  it("extracts year, month, and day when override differs from original", () => {
    const info = parseBillDueDateInfo("2026-10-25", "2026-10-18");
    expect(info.year).toBe(2026);
    expect(info.month).toBe(10);
    expect(info.yearStr).toBe("2026");
    expect(info.monthStr).toBe("10");
    expect(info.initialDay).toBe(25);
    expect(info.defaultDay).toBe(18);
    expect(info.isOrigInSameMonth).toBe(true);
    expect(info.monthName).toBe("October");
  });

  it("recognizes when original date is in a different month", () => {
    const info = parseBillDueDateInfo("2026-11-05", "2026-10-18");
    expect(info.year).toBe(2026);
    expect(info.month).toBe(11);
    expect(info.initialDay).toBe(5);
    expect(info.defaultDay).toBe(18);
    expect(info.isOrigInSameMonth).toBe(false);
    expect(info.monthName).toBe("November");
  });

  it("handles null or undefined inputs with safe fallbacks", () => {
    const info = parseBillDueDateInfo(null, null);
    expect(info.year).toBe(2026);
    expect(info.month).toBe(1);
    expect(info.initialDay).toBe(1);
    expect(info.defaultDay).toBe(1);
    expect(info.monthName).toBe("January");
  });
});

describe("lib/bill-date-picker - getMonthCalendarGridInfo", () => {
  it("calculates 31-day months and weekday offsets accurately", () => {
    // October 2026: 31 days, starts on Thursday (index 4)
    const oct = getMonthCalendarGridInfo(2026, 10);
    expect(oct.totalDays).toBe(31);
    expect(oct.firstDayOfWeek).toBe(4);
    expect(oct.leadingBlanks).toBe(4);
    expect(oct.days.length).toBe(31);
    expect(oct.days[0]).toBe(1);
    expect(oct.days[30]).toBe(31);
  });

  it("calculates 30-day months starting on Sunday", () => {
    // November 2026: 30 days, starts on Sunday (index 0)
    const nov = getMonthCalendarGridInfo(2026, 11);
    expect(nov.totalDays).toBe(30);
    expect(nov.firstDayOfWeek).toBe(0);
    expect(nov.leadingBlanks).toBe(0);
    expect(nov.days.length).toBe(30);
  });

  it("correctly differentiates leap year February from non-leap year", () => {
    // 2026 is non-leap year: 28 days
    const feb2026 = getMonthCalendarGridInfo(2026, 2);
    expect(feb2026.totalDays).toBe(28);
    expect(feb2026.days.length).toBe(28);

    // 2028 is leap year: 29 days
    const feb2028 = getMonthCalendarGridInfo(2028, 2);
    expect(feb2028.totalDays).toBe(29);
    expect(feb2028.days.length).toBe(29);
  });
});

describe("lib/bill-date-picker - formatSelectedDueDate", () => {
  it("formats date with weekday and month name", () => {
    const formatted1 = formatSelectedDueDate(2026, 10, 22);
    expect(formatted1).toBe("Thursday, October 22, 2026");

    const formatted2 = formatSelectedDueDate(2026, 11, 1);
    expect(formatted2).toBe("Sunday, November 1, 2026");
  });

  it("returns empty string if year, month, or day is missing", () => {
    expect(formatSelectedDueDate(0, 10, 15)).toBe("");
    expect(formatSelectedDueDate(2026, 0, 15)).toBe("");
    expect(formatSelectedDueDate(2026, 10, 0)).toBe("");
  });
});

describe("lib/bill-date-picker - computeNewDueDateOverride", () => {
  it("returns null when selected day matches default statement day in same month", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };
    const result = computeNewDueDateOverride(18, info);
    expect(result).toBeNull();
  });

  it("formats YYYY-MM-DD when selected day differs from default", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };
    const result = computeNewDueDateOverride(25, info);
    expect(result).toBe("2026-10-25");
  });

  it("formats YYYY-MM-DD even if day matches defaultDay when not in same month", () => {
    const info = {
      yearStr: "2026",
      monthStr: "11",
      defaultDay: 18, // original was Oct 18, current is Nov 18
      isOrigInSameMonth: false,
    };
    const result = computeNewDueDateOverride(18, info);
    expect(result).toBe("2026-11-18");
  });

  it("pads single-digit days with leading zero", () => {
    const info = {
      yearStr: "2026",
      monthStr: "10",
      defaultDay: 18,
      isOrigInSameMonth: true,
    };
    const result = computeNewDueDateOverride(5, info);
    expect(result).toBe("2026-10-05");
  });
});

describe("lib/bill-date-picker - constants", () => {
  it("has correct month and weekday constants", () => {
    expect(MONTH_NAMES.length).toBe(12);
    expect(MONTH_NAMES[0]).toBe("January");
    expect(MONTH_NAMES[11]).toBe("December");
    expect(WEEKDAY_NAMES.length).toBe(7);
    expect(WEEKDAY_NAMES).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  });
});
