import test from "node:test";
import assert from "node:assert/strict";
import { formatCurrency, formatWholeDollar, formatCompactCurrency, formatRefreshDate } from "./format";

test("Currency Formatter Utilities", async (t) => {
  await t.test("formatWholeDollar formats with zero decimals and USD", () => {
    assert.equal(formatWholeDollar(1234.56), "$1,235");
    assert.equal(formatWholeDollar(100), "$100");
    assert.equal(formatWholeDollar(0), "$0");
    assert.equal(formatWholeDollar(-0), "$0");
    assert.equal(formatWholeDollar(-0.2), "$0");
    assert.equal(formatWholeDollar(-150.8), "-$151");
  });

  await t.test("formatCurrency defaults to whole dollars", () => {
    assert.equal(formatCurrency(2500), "$2,500");
    assert.equal(formatCurrency(0), "$0");
    assert.equal(formatCurrency(-0), "$0");
    assert.equal(formatCurrency(-0.4), "$0");
  });

  await t.test("formatCurrency compact mode", () => {
    assert.equal(formatCurrency(1500, true), "$1.5k");
    assert.equal(formatCurrency(1000, true), "$1k");
    assert.equal(formatCurrency(24500, true), "$24.5k");
    assert.equal(formatCurrency(500, true), "$500");
    assert.equal(formatCurrency(0, true), "$0");
    assert.equal(formatCurrency(-2500, true), "-$2.5k");
    assert.equal(formatCompactCurrency(1500), "$1.5k");
  });

  await t.test("formatCurrency with decimals option", () => {
    assert.equal(formatCurrency(42.5, { decimals: 2 }), "$42.50");
    assert.equal(formatCurrency(42.567, { decimals: 2 }), "$42.57");
    assert.equal(formatCurrency(-42.5, { decimals: 2, absolute: true }), "$42.50");
  });
});

test("Date Formatter Utilities - formatRefreshDate", async (t) => {
  await t.test("returns 'Never' for null or empty input", () => {
    assert.equal(formatRefreshDate(null), "Never");
    assert.equal(formatRefreshDate(""), "Never");
  });

  await t.test("returns 'Unknown' for invalid date strings", () => {
    assert.equal(formatRefreshDate("not-a-date"), "Unknown");
  });

  await t.test("formats valid ISO date strings nicely", () => {
    const formatted = formatRefreshDate("2026-10-03T12:00:00Z");
    assert.ok(formatted.includes("2026"));
    assert.ok(formatted.includes("Oct"));
    assert.ok(formatted.includes("3"));
  });
});
