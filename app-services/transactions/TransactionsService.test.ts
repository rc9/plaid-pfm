import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { TransactionsClientService } from "./TransactionsService";

describe("TransactionsClientService", () => {
  let service: TransactionsClientService;

  beforeEach(() => {
    service = new TransactionsClientService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("getTransactions constructs query params and parses response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ transactions: [], total: 0 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.getTransactions({ limit: 50, type: "expense" });
    expect(res.total).toBe(0);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("limit=50"));
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("type=expense"));
  });

  it("getStats throws on error response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        statusText: "Server Error",
      })
    );

    await expect(service.getStats()).rejects.toThrow(/Failed to fetch stats/);
  });
});
