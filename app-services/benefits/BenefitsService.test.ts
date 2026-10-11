import test from "node:test";
import assert from "node:assert/strict";
import { BenefitsClientService } from "./BenefitsService";

test("BenefitsClientService", async (t) => {
  const service = new BenefitsClientService();

  await t.test("getBenefits returns dashboard data on success", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () =>
      ({
        ok: true,
        json: async () => ({ cards: [], totalRealizedRounded: 250, totalTargetRounded: 500 }),
      } as any);

    try {
      const res = await service.getBenefits();
      assert.equal(res.totalRealizedRounded, 250);
      assert.equal(res.totalTargetRounded, 500);
    } finally {
      global.fetch = originalFetch;
    }
  });

  await t.test("reloadBenefits issues POST request", async () => {
    let method = "";
    const originalFetch = global.fetch;
    global.fetch = async (_url: any, init: any) => {
      method = init?.method;
      return {
        ok: true,
        json: async () => ({ cards: [] }),
      } as any;
    };

    try {
      await service.reloadBenefits();
      assert.equal(method, "POST");
    } finally {
      global.fetch = originalFetch;
    }
  });
});
