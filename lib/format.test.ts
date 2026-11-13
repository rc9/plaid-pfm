import { describe, it, expect } from "vitest";
import { formatCurrency, formatWholeDollar, formatCompactCurrency, formatRefreshDate } from "./format";

describe("Currency Formatter Utilities", () => {
  it("formatWholeDollar formats with zero decimals and USD", () => {
    expect(formatWholeDollar(1234.56)).toBe("$1,235");
    expect(formatWholeDollar(100)).toBe("$100");
    expect(formatWholeDollar(0)).toBe("$0");
    expect(formatWholeDollar(-0)).toBe("$0");
    expect(formatWholeDollar(-0.2)).toBe("$0");
    expect(formatWholeDollar(-150.8)).toBe("-$151");
  });

  it("formatCurrency defaults to whole dollars", () => {
    expect(formatCurrency(2500)).toBe("$2,500");
    expect(formatCurrency(0)).toBe("$0");
    expect(formatCurrency(-0)).toBe("$0");
    expect(formatCurrency(-0.4)).toBe("$0");
  });

  it("formatCurrency compact mode", () => {
    expect(formatCurrency(1500, true)).toBe("$1.5k");
    expect(formatCurrency(1000, true)).toBe("$1k");
    expect(formatCurrency(24500, true)).toBe("$24.5k");
    expect(formatCurrency(500, true)).toBe("$500");
    expect(formatCurrency(0, true)).toBe("$0");
    expect(formatCurrency(-2500, true)).toBe("-$2.5k");
    expect(formatCompactCurrency(1500)).toBe("$1.5k");
  });

  it("formatCurrency with decimals option", () => {
    expect(formatCurrency(42.5, { decimals: 2 })).toBe("$42.50");
    expect(formatCurrency(42.567, { decimals: 2 })).toBe("$42.57");
    expect(formatCurrency(-42.5, { decimals: 2, absolute: true })).toBe("$42.50");
  });
});

describe("Date Formatter Utilities - formatRefreshDate", () => {
  it("returns 'Never' for null or empty input", () => {
    expect(formatRefreshDate(null)).toBe("Never");
    expect(formatRefreshDate("")).toBe("Never");
  });

  it("returns 'Unknown' for invalid date strings", () => {
    expect(formatRefreshDate("not-a-date")).toBe("Unknown");
  });

  it("formats valid ISO date strings nicely", () => {
    const formatted = formatRefreshDate("2026-10-03T12:00:00Z");
    expect(formatted).toContain("2026");
    expect(formatted).toContain("Oct");
    expect(formatted).toContain("3");
  });
});
