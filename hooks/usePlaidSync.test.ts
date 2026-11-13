import { describe, it, expect } from "vitest";
import { formatRefreshDate } from "@/lib/format";

describe("usePlaidSync - formatRefreshDate helper integration", () => {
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
