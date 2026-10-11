import test from "node:test";
import assert from "node:assert/strict";
import { AccountsClientService } from "./AccountsService";

test("AccountsClientService", async (t) => {
  const service = new AccountsClientService();

  await t.test("fetchAccounts returns accounts and links on success", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: true,
        json: async () => ({ accounts: [{ id: "acc1", name: "Checking" }], links: [] }),
      } as any);

    try {
      const res = await service.fetchAccounts();
      assert.equal(res.accounts.length, 1);
      assert.equal(res.accounts[0].name, "Checking");
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("fetchAccounts throws on error response", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: false,
        statusText: "Unauthorized",
      } as any);

    try {
      await assert.rejects(async () => {
        await service.fetchAccounts();
      }, /Failed to fetch accounts/);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
