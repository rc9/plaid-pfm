import test from "node:test";
import assert from "node:assert/strict";
import { BillsClientService } from "./BillsService";

test("BillsClientService", async (t) => {
  const service = new BillsClientService();

  await t.test("getBills queries endpoint with optional month", async () => {
    let requestedUrl = "";
    const originalFetch = global.fetch;
    global.fetch = async (url: any) => {
      requestedUrl = String(url);
      return {
        ok: true,
        json: async () => ({ month: "2026-10", bills: [], summary: {} }),
      } as any;
    };

    try {
      const res = await service.getBills("2026-10");
      assert.equal(res.month, "2026-10");
      assert.ok(requestedUrl.includes("month=2026-10"));
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("markPaid sends POST with isPaid", async () => {
    let method = "";
    let body = "";
    const originalFetch = global.fetch;
    global.fetch = async (_url: any, init: any) => {
      method = init?.method;
      body = init?.body;
      return {
        ok: true,
        json: async () => ({ id: "bill1", isPaid: true }),
      } as any;
    };

    try {
      const res = await service.markPaid("bill1", true);
      assert.equal(res.isPaid, true);
      assert.equal(method, "POST");
      assert.ok(body.includes('"isPaid":true'));
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("updateDueDate sends PATCH with dueDateOverride", async () => {
    let method = "";
    let body = "";
    let requestedUrl = "";
    const originalFetch = global.fetch;
    global.fetch = async (url: any, init: any) => {
      requestedUrl = String(url);
      method = init?.method;
      body = init?.body;
      return {
        ok: true,
        json: async () => ({ id: "bill1", dueDate: "2026-10-18", dueDateOverride: "2026-10-25", isDueDateOverridden: true }),
      } as any;
    };

    try {
      const res = await service.updateDueDate("bill1", "2026-10-25");
      assert.equal(res.dueDateOverride, "2026-10-25");
      assert.equal(method, "PATCH");
      assert.ok(requestedUrl.includes("/api/bills/bill1"));
      assert.ok(body.includes('"dueDateOverride":"2026-10-25"'));
    } finally {
      global.fetch = originalFetch;
    }
  });
});
