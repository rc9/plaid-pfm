import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { BillsClientService } from "./BillsService";

describe("BillsClientService", () => {
  let service: BillsClientService;

  beforeEach(() => {
    service = new BillsClientService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("getBills queries endpoint with optional month", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ month: "2026-10", bills: [], summary: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.getBills("2026-10");
    expect(res.month).toBe("2026-10");
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("month=2026-10"));
  });

  it("markPaid sends POST with isPaid", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "bill1", isPaid: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.markPaid("bill1", true);
    expect(res.isPaid).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/bills/bill1/paid"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ isPaid: true }),
      })
    );
  });

  it("updateDueDate sends PATCH with dueDate", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "bill1", dueDate: "2026-10-25", isDueDateOverridden: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.updateDueDate("bill1", "2026-10-25");
    expect(res.dueDate).toBe("2026-10-25");
    expect(res.isDueDateOverridden).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/bills/bill1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ dueDate: "2026-10-25" }),
      })
    );
  });
});
