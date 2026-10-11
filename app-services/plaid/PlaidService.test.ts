import test from "node:test";
import assert from "node:assert/strict";
import { PlaidClientService } from "./PlaidService";

test("PlaidClientService", async (t) => {
  const service = new PlaidClientService();

  await t.test("getConfig returns configuration on success", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: true,
        json: async () => ({ serverConfigured: true, clientId: "cid" }),
      } as any);

    try {
      const res = await service.getConfig();
      assert.equal(res.serverConfigured, true);
      assert.equal(res.clientId, "cid");
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("getConfig throws when fetch fails", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: false,
      } as any);

    try {
      await assert.rejects(async () => {
        await service.getConfig();
      }, /Failed to fetch Plaid configuration/);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
