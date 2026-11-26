import { describe, it, expect } from "vitest";
import { shouldReloadBenefitsForAccount, transactionMatchesCriteria } from "./evaluator";
import { BenefitCriteria } from "./types";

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

  it("returns false when latest transaction is older than benefit update timestamp even if lastTransactionDateApplied is null or older", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-03T10:30:00.000Z"),
        lastTransactionDateApplied: null, // Perk has not been used yet
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
      {
        updatedAt: new Date("2026-10-03T10:30:00.000Z"),
        lastTransactionDateApplied: "2026-10-01",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
      },
    ];

    const latestTx = {
      updatedAt: new Date("2026-10-03T10:00:00.000Z"), // older than benefit update
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, latestTx, referenceNow)).toBe(false);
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

describe("Benefits Evaluator - transactionMatchesCriteria DoorDash Context", () => {
  const groceryCriteria: BenefitCriteria = {
    merchants: ["doordash", "door dash", "caviar"],
    requireDoorDashContextWhenNonFood: true,
  };

  it("matches DoorDash pharmacy/grocery orders even when category is non-food (e.g. MEDICAL)", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "DoorDash*Walgreens",
          merchantName: "Walgreens",
          category: "MEDICAL",
          categoryDetailed: "MEDICAL_PHARMACIES_AND_SUPPLEMENTS",
        },
        groceryCriteria
      )
    ).toBe(true);
  });

  it("rejects non-food purchases at same merchant when DoorDash context is missing", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "Walgreens Store #1024",
          merchantName: "Walgreens",
          category: "MEDICAL",
          categoryDetailed: "MEDICAL_PHARMACIES_AND_SUPPLEMENTS",
        },
        groceryCriteria
      )
    ).toBe(false);
  });

  it("matches food & drink orders regardless of requireDoorDashContextWhenNonFood", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "DoorDash*Chipotle",
          merchantName: "Chipotle",
          category: "FOOD_AND_DRINK",
        },
        groceryCriteria
      )
    ).toBe(true);
  });
});

describe("Benefits Evaluator - transactionMatchesCriteria High-Level Categories", () => {
  const foodCriteria: BenefitCriteria = {
    highLevelCategories: ["FOOD_AND_DRINK"],
  };

  it("matches Plaid PFC high-level category FOOD_AND_DRINK even when highLevelCategory is normalized to Food & Dining", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "DINING CREDIT $300/YEAR",
          merchantName: null,
          category: "FOOD_AND_DRINK",
          categoryDetailed: "FOOD_AND_DRINK_RESTAURANT",
          highLevelCategory: "Food & Dining",
        },
        foodCriteria
      )
    ).toBe(true);
  });

  it("matches when only categoryDetailed has FOOD_AND_DRINK prefix", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "Local Bistro",
          merchantName: null,
          category: null,
          categoryDetailed: "FOOD_AND_DRINK_RESTAURANT",
        },
        foodCriteria
      )
    ).toBe(true);
  });

  it("matches via category keywords without relying on display name", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "Local Bistro",
          merchantName: null,
          category: "Restaurant",
        },
        foodCriteria
      )
    ).toBe(true);
  });

  it("does not match when only highLevelCategory display name is provided without prefix/keyword category", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "Local Bistro",
          merchantName: null,
          category: null,
          highLevelCategory: "Food & Dining",
        },
        foodCriteria
      )
    ).toBe(false);
  });

  it("does not match unrelated categories", () => {
    expect(
      transactionMatchesCriteria(
        {
          name: "Delta Air Lines",
          merchantName: "Delta",
          category: "TRAVEL",
          categoryDetailed: "TRAVEL_FLIGHTS",
          highLevelCategory: "Travel",
        },
        foodCriteria
      )
    ).toBe(false);
  });
});
