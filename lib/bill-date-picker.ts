/**
 * Pure functions and data structures for bill due date calculations and month locking.
 */

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface BillDueDateInfo {
  year: number;
  month: number;
  yearStr: string;
  monthStr: string;
  initialDay: number;
  defaultDay: number;
  isOrigInSameMonth: boolean;
  monthName: string;
}

/**
 * Extracts month, year, and day values from bill due dates.
 */
export function parseBillDueDateInfo(
  dueDate: string | undefined | null,
  originalDueDate?: string | null
): BillDueDateInfo {
  const [yStr, mStr, dStr] = (dueDate || "").split("-");
  const year = parseInt(yStr || "2026", 10);
  const month = parseInt(mStr || "1", 10);
  const initialDay = parseInt(dStr || "1", 10);

  let defaultDay = initialDay;
  let isOrigInSameMonth = false;
  if (originalDueDate) {
    const [origYStr, origMStr, origDStr] = originalDueDate.split("-");
    const origYear = parseInt(origYStr || "2026", 10);
    const origMonth = parseInt(origMStr || "1", 10);
    defaultDay = parseInt(origDStr || "1", 10);
    isOrigInSameMonth = origYear === year && origMonth === month;
  }

  const monthName = MONTH_NAMES[month - 1] || "";

  return {
    year,
    month,
    yearStr: yStr || "2026",
    monthStr: mStr || "01",
    initialDay,
    defaultDay,
    isOrigInSameMonth,
    monthName,
  };
}

export interface MonthCalendarGridInfo {
  totalDays: number;
  firstDayOfWeek: number;
  days: number[];
  leadingBlanks: number;
}

/**
 * Calculates calendar grid dimensions (total days in month and starting weekday offset).
 */
export function getMonthCalendarGridInfo(year: number, month: number): MonthCalendarGridInfo {
  const totalDays = new Date(year, month, 0).getDate();
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  const days = Array.from({ length: totalDays }, (_, i) => i + 1);

  return {
    totalDays,
    firstDayOfWeek,
    days,
    leadingBlanks: firstDayOfWeek,
  };
}

/**
 * Formats a selected day into a user-friendly string (e.g. "Thursday, October 22, 2026").
 */
export function formatSelectedDueDate(year: number, month: number, day: number): string {
  if (!year || !month || !day) return "";
  const monthName = MONTH_NAMES[month - 1] || "";
  const dateObj = new Date(year, month - 1, day);
  const weekday = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][dateObj.getDay()];
  return `${weekday}, ${monthName} ${day}, ${year}`;
}

/**
 * Computes the target due date override payload.
 * Returns null if the selected day matches the original statement due date in the same month.
 */
export function computeNewDueDateOverride(
  selectedDay: number,
  info: Pick<BillDueDateInfo, "yearStr" | "monthStr" | "defaultDay" | "isOrigInSameMonth">
): string | null {
  if (info.isOrigInSameMonth && selectedDay === info.defaultDay) {
    return null; // Clears override back to default statement due date
  }
  const paddedDay = String(selectedDay).padStart(2, "0");
  return `${info.yearStr}-${info.monthStr}-${paddedDay}`;
}
