import test from "node:test";
import assert from "node:assert/strict";
import { TransactionsClientService } from "./TransactionsService";

test("TransactionsClientService", async (t) => {
  const service = new TransactionsClientService();

  await t.test("getTransactions constructs query params and parses response", async () => {
    let requestedUrl = "";
    const originalFetch = global.fetch;
    global.fetch = async (url: any) => {
      requestedUrl = String(url);
      return {
        ok: true,
        json: async () => ({ transactions: [], total: 0 }),
      } as any;
    };

    try {
      const res = await service.getTransactions({ limit: 50, type: "expense" });
      assert.equal(res.total, 0);
      assert.ok(requestedUrl.includes("limit=50"));
      assert.ok(requestedUrl.includes("type=expense"));
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("getStats throws on error response", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: false,
        statusText: "Server Error",
      } as any);

    try {
      await assert.rejects(async () => {
        await service.getStats();
      }, /Failed to fetch stats/);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
