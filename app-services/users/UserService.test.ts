import test from "node:test";
import assert from "node:assert/strict";
import { UserClientService } from "./UserService";

test("UserClientService", async (t) => {
  const service = new UserClientService();

  await t.test("getSession returns user on successful fetch", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: true,
        json: async () => ({ user: { id: "u1", email: "test@example.com" } }),
      } as any);

    try {
      const res = await service.getSession();
      assert.equal(res.user?.id, "u1");
      assert.equal(res.user?.email, "test@example.com");
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("getSession returns user: null when fetch response is not ok", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: false,
      } as any);

    try {
      const res = await service.getSession();
      assert.equal(res.user, null);
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("logout calls /api/auth/logout with POST", async () => {
    let calledUrl = "";
    let calledMethod = "";
    const originalFetch = global.fetch;
    global.fetch = async (url: any, init: any) => {
      calledUrl = String(url);
      calledMethod = init?.method;
      return { ok: true } as any;
    };

    try {
      const success = await service.logout();
      assert.equal(success, true);
      assert.equal(calledUrl, "/api/auth/logout");
      assert.equal(calledMethod, "POST");
    } finally {
      global.fetch = originalFetch;
    }
  });
});
