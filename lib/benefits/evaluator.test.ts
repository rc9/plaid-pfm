import { describe, it, expect } from "vitest";
import { shouldReloadBenefitsForAccount } from "./evaluator";

describe("Benefits Evaluator - shouldReloadBenefitsForAccount", () => {
  const referenceNow = new Date("2026-10-03T12:00:00.000Z");

  it("returns true when latest transaction timestamp is newer than benefit update timestamp", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-03T10:00:00.000Z"),
        lastTransactionDateApplied: "2026-10-02",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
    ];

    const latestTx = {
      updatedAt: new Date("2026-10-03T10:05:00.000Z"), // 5 minutes after benefit update
      createdAt: new Date("2026-10-03T10:05:00.000Z"),
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, latestTx, referenceNow)).toBe(true);
  });

  it("returns false when benefit update timestamp is newer than latest transaction timestamp", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-03T10:30:00.000Z"), // updated after transaction
        lastTransactionDateApplied: "2026-10-02",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
    ];

    const latestTx = {
      updatedAt: new Date("2026-10-03T10:05:00.000Z"),
      createdAt: new Date("2026-10-03T10:05:00.000Z"),
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, latestTx, referenceNow)).toBe(false);
  });

  it("returns true when benefit states array is empty and an account transaction exists", () => {
    const benefitStates: any[] = [];
    const latestTx = {
      updatedAt: new Date("2026-10-03T10:05:00.000Z"),
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, latestTx, referenceNow)).toBe(true);
  });

  it("returns false when no transactions exist and benefit period is still active", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-01T00:00:00.000Z"),
        lastTransactionDateApplied: null,
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
    ];

    expect(shouldReloadBenefitsForAccount(benefitStates, null, referenceNow)).toBe(false);
  });

  it("returns true when no transactions exist but benefit period has expired (period rollover)", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-09-01T00:00:00.000Z"),
        lastTransactionDateApplied: null,
        periodEnd: new Date("2026-09-30T23:59:59.999Z"), // Expired end of Sept
      },
    ];

    expect(shouldReloadBenefitsForAccount(benefitStates, null, referenceNow)).toBe(true);
  });

  it("returns true when latest transaction date is newer than last applied transaction date", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-03T10:30:00.000Z"),
        lastTransactionDateApplied: "2026-10-01",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
    ];

    const latestTx = {
      updatedAt: new Date("2026-10-03T10:00:00.000Z"),
      date: "2026-10-02", // newer date than 2026-10-01
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, latestTx, referenceNow)).toBe(true);
  });

  it("multiple benefit states: correctly compares against latest benefit update timestamp", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-01T08:00:00.000Z"),
        lastTransactionDateApplied: "2026-10-02",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
      {
        updatedAt: new Date("2026-10-03T09:00:00.000Z"), // latest is 09:00
        lastTransactionDateApplied: "2026-10-02",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
    ];

    // Transaction updated at 09:30 is newer than latest benefit state (09:00)
    const newerTx = {
      updatedAt: new Date("2026-10-03T09:30:00.000Z"),
      date: "2026-10-02",
    };
    expect(shouldReloadBenefitsForAccount(benefitStates, newerTx, referenceNow)).toBe(true);

    // Transaction updated at 08:30 is older than latest benefit state (09:00)
    const olderTx = {
      updatedAt: new Date("2026-10-03T08:30:00.000Z"),
      date: "2026-10-02",
    };
    expect(shouldReloadBenefitsForAccount(benefitStates, olderTx, referenceNow)).toBe(false);
  });

  it("handles ISO date strings as well as Date objects", () => {
    const benefitStates = [
      {
        updatedAt: "2026-10-03T10:00:00.000Z",
        lastTransactionDateApplied: "2026-10-02",
        periodEnd: "2026-10-31T23:59:59.999Z",
      },
    ];

    const latestTx = {
      updatedAt: "2026-10-03T10:15:00.000Z",
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, latestTx, referenceNow)).toBe(true);
  });
});
