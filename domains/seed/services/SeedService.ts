import {
  seedDemoData,
  seedPlaidOverrideAccounts,
  SAMPLE_OVERRIDE_ACCOUNTS,
} from "@/lib/mock-data";
import { screenCache } from "@/lib/cache/screen-cache";

export interface SeedOptions {
  force?: boolean;
  customData?: any;
}

export interface SeedResult {
  success: boolean;
  message: string;
}

export class SeedService {
  constructor(
    private readonly seedDemo: (force: boolean, userId: string) => Promise<any> = seedDemoData,
    private readonly seedOverrides: (config: any, userId: string) => Promise<{ accountsCount: number; transactionsCount: number }> = seedPlaidOverrideAccounts
  ) {}

  /**
   * Returns sample Plaid override accounts schema for user reference.
   */
  getSampleOverrideAccounts() {
    return SAMPLE_OVERRIDE_ACCOUNTS;
  }

  /**
   * Seeds demo data or custom override accounts for a user.
   */
  async seedUserData(userId: string, options: SeedOptions = {}): Promise<SeedResult> {
    const { force = true, customData } = options;

    if (customData) {
      const result = await this.seedOverrides(customData, userId);
      screenCache.invalidateUser(userId);
      return {
        success: true,
        message: `Custom sample data seeded successfully! (${result.accountsCount} accounts, ${result.transactionsCount} transactions)`,
      };
    }

    await this.seedDemo(force, userId);
    screenCache.invalidateUser(userId);
    return {
      success: true,
      message: "Demo data seeded successfully!",
    };
  }
}

export const seedService = new SeedService();
