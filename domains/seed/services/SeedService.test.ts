import { describe, it, expect, vi } from "vitest";
import { SeedService } from "./SeedService";
import { SAMPLE_OVERRIDE_ACCOUNTS } from "@/lib/mock-data";

describe("SeedService", () => {
  it("getSampleOverrideAccounts returns SAMPLE_OVERRIDE_ACCOUNTS", () => {
    const service = new SeedService();
    const result = service.getSampleOverrideAccounts();
    expect(result).toEqual(SAMPLE_OVERRIDE_ACCOUNTS);
  });

  it("seedUserData seeds demo data by default", async () => {
    const mockSeedDemo = vi.fn().mockResolvedValue(undefined);

    const service = new SeedService(mockSeedDemo);
    const result = await service.seedUserData("user_123");

    expect(mockSeedDemo).toHaveBeenCalledWith(true, "user_123");
    expect(result).toEqual({
      success: true,
      message: "Demo data seeded successfully!",
    });
  });

  it("seedUserData respects force option for demo data", async () => {
    const mockSeedDemo = vi.fn().mockResolvedValue(undefined);

    const service = new SeedService(mockSeedDemo);
    const result = await service.seedUserData("user_456", { force: false });

    expect(mockSeedDemo).toHaveBeenCalledWith(false, "user_456");
    expect(result.success).toBe(true);
  });

  it("seedUserData seeds custom override accounts when customData is provided", async () => {
    const mockSeedOverrides = vi.fn().mockResolvedValue({ accountsCount: 3, transactionsCount: 42 });
    const dummySeedDemo = vi.fn().mockRejectedValue(new Error("Should not be called"));

    const service = new SeedService(dummySeedDemo, mockSeedOverrides);
    const customConfig = { version: 1, override_accounts: [] };
    const result = await service.seedUserData("user_789", { customData: customConfig });

    expect(mockSeedOverrides).toHaveBeenCalledWith(customConfig, "user_789");
    expect(result).toEqual({
      success: true,
      message: "Custom sample data seeded successfully! (3 accounts, 42 transactions)",
    });
  });
});
