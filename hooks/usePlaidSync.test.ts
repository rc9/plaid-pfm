import test from "node:test";
import assert from "node:assert/strict";
import { formatRefreshDate } from "@/lib/format";

test("usePlaidSync - formatRefreshDate helper integration", async (t) => {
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
