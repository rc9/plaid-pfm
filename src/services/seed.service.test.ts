import test from "node:test";
import assert from "node:assert/strict";
import { SeedService } from "./seed.service";
import { SAMPLE_OVERRIDE_ACCOUNTS } from "@/lib/mock-data";

test("SeedService", async (t) => {
  await t.test("getSampleOverrideAccounts returns SAMPLE_OVERRIDE_ACCOUNTS", () => {
    const service = new SeedService();
    const result = service.getSampleOverrideAccounts();
    assert.deepEqual(result, SAMPLE_OVERRIDE_ACCOUNTS);
  });

  await t.test("seedUserData seeds demo data by default", async () => {
    let calledForce: boolean | null = null;
    let calledUserId: string | null = null;

    const mockSeedDemo = async (force: boolean, userId: string) => {
      calledForce = force;
      calledUserId = userId;
    };

    const service = new SeedService(mockSeedDemo);
    const result = await service.seedUserData("user_123");

    assert.equal(calledForce, true);
    assert.equal(calledUserId, "user_123");
    assert.deepEqual(result, {
      success: true,
      message: "Demo data seeded successfully!",
    });
  });

  await t.test("seedUserData respects force option for demo data", async () => {
    let calledForce: boolean | null = null;
    let calledUserId: string | null = null;

    const mockSeedDemo = async (force: boolean, userId: string) => {
      calledForce = force;
      calledUserId = userId;
    };

    const service = new SeedService(mockSeedDemo);
    const result = await service.seedUserData("user_456", { force: false });

    assert.equal(calledForce, false);
    assert.equal(calledUserId, "user_456");
    assert.equal(result.success, true);
  });

  await t.test("seedUserData seeds custom override accounts when customData is provided", async () => {
    let calledConfig: any = null;
    let calledUserId: string | null = null;

    const mockSeedOverrides = async (config: any, userId: string) => {
      calledConfig = config;
      calledUserId = userId;
      return { accountsCount: 3, transactionsCount: 42 };
    };

    const dummySeedDemo = async () => {
      throw new Error("Should not be called");
    };

    const service = new SeedService(dummySeedDemo, mockSeedOverrides);
    const customConfig = { version: 1, override_accounts: [] };
    const result = await service.seedUserData("user_789", { customData: customConfig });

    assert.deepEqual(calledConfig, customConfig);
    assert.equal(calledUserId, "user_789");
    assert.deepEqual(result, {
      success: true,
      message: "Custom sample data seeded successfully! (3 accounts, 42 transactions)",
    });
  });
});
