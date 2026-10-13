import test from "node:test";
import assert from "node:assert/strict";
import { AccountsClientService, updateAccountNameApi } from "./AccountsService";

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

  await t.test("updateAccountName sends PATCH request and returns updated account", async () => {
    const originalFetch = global.fetch;
    let requestedUrl = "";
    let requestedOptions: any = null;

    global.fetch = async (url: any, options: any) => {
      requestedUrl = String(url);
      requestedOptions = options;
      return {
        ok: true,
        json: async () => ({ account: { id: "acc1", name: "Renamed Account" } }),
      } as any;
    };

    try {
      const updated = await service.updateAccountName("acc1", "  Renamed Account  ");
      assert.equal(requestedUrl, "/api/accounts/acc1");
      assert.equal(requestedOptions.method, "PATCH");
      assert.deepEqual(JSON.parse(requestedOptions.body), { name: "Renamed Account" });
      assert.equal(updated.name, "Renamed Account");
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("updateAccountName throws when response is not ok", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: false,
        json: async () => ({ error: "Account not found" }),
      } as any);

    try {
      await assert.rejects(async () => {
        await service.updateAccountName("acc_invalid", "New Name");
      }, /Account not found/);
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("updateAccountNameApi helper delegates to accountsClientService", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: true,
        json: async () => ({ account: { id: "acc1", name: "Delegated Name" } }),
      } as any);

    try {
      const updated = await updateAccountNameApi("acc1", "Delegated Name");
      assert.equal(updated.name, "Delegated Name");
    } finally {
      global.fetch = originalFetch;
    }
  });
});
