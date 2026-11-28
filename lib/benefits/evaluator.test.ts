import { describe, it, expect } from "vitest";
import {
  shouldReloadBenefitsForAccount,
  transactionMatchesCriteria,
  evaluateWelcomeOfferEligibility,
} from "./evaluator";
import { BenefitCriteria, BenefitRule } from "./types";
import { BenefitPeriod, BenefitType } from "./constants";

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

  it("returns false when all benefit states are ineligible or finalized one_time even with past periodEnd and newer transactions", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-09-01T00:00:00.000Z"),
        lastTransactionDateApplied: null,
        periodEnd: new Date("2026-08-01T00:00:00.000Z"),
        status: "ineligible",
        isOneTime: true,
      },
      {
        updatedAt: new Date("2026-09-15T00:00:00.000Z"),
        lastTransactionDateApplied: "2026-09-14",
        periodEnd: new Date("2026-09-30T00:00:00.000Z"),
        status: "completed",
        isOneTime: true,
      },
    ];

    const newerTx = {
      updatedAt: new Date("2026-10-03T10:15:00.000Z"),
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, newerTx, referenceNow)).toBe(false);
    expect(shouldReloadBenefitsForAccount(benefitStates, null, referenceNow)).toBe(false);
  });

  it("ignores terminal ineligible state timestamps when checking active recurring benefits", () => {
    const benefitStates = [
      {
        updatedAt: new Date("2026-10-03T11:00:00.000Z"), // terminal state updated later
        lastTransactionDateApplied: null,
        periodEnd: new Date("2026-05-01T00:00:00.000Z"),
        status: "ineligible",
        isOneTime: true,
      },
      {
        updatedAt: new Date("2026-10-03T09:00:00.000Z"), // active recurring updated before new tx
        lastTransactionDateApplied: "2026-10-01",
        periodEnd: new Date("2026-10-31T23:59:59.999Z"),
        status: "active",
        isOneTime: false,
      },
    ];

    const newerTx = {
      updatedAt: new Date("2026-10-03T10:00:00.000Z"),
      date: "2026-10-02",
    };

    expect(shouldReloadBenefitsForAccount(benefitStates, newerTx, referenceNow)).toBe(true);
  });
});

describe("Benefits Evaluator - evaluateWelcomeOfferEligibility", () => {
  const referenceNow = new Date("2026-10-03T12:00:00.000Z");
  const rule90: BenefitRule = {
    id: "test_90d_welcome",
    name: "90-Day Welcome",
    period: BenefitPeriod.ONE_TIME,
    limit: 4000,
    timeLimitDays: 90,
    type: BenefitType.SIGNUP_BONUS,
    criteria: {},
  };
  const rule180: BenefitRule = {
    id: "test_180d_welcome",
    name: "180-Day Welcome",
    period: BenefitPeriod.ONE_TIME,
    limit: 6000,
    timeLimitDays: 180,
    type: BenefitType.SIGNUP_BONUS,
    criteria: {},
  };

  it("marks genuinely new cards with 0 or recent transactions as eligible", () => {
    const resEmpty = evaluateWelcomeOfferEligibility({
      rule: rule90,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      transactions: [],
      now: referenceNow,
    });
    expect(resEmpty.eligible).toBe(true);
    expect(resEmpty.reason).toBe("eligible");

    const resRecent = evaluateWelcomeOfferEligibility({
      rule: rule180,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      transactions: [
        { date: "2026-09-20", amount: 300, name: "Whole Foods" },
        { date: "2026-09-25", amount: 300, name: "Payment - Thank You", categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" },
      ],
      now: referenceNow,
    });
    expect(resRecent.eligible).toBe(true);
  });

  it("marks accounts ineligible when window already elapsed", () => {
    const res = evaluateWelcomeOfferEligibility({
      rule: rule90,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      transactions: [{ date: "2026-06-01", amount: 120, name: "Airline" }],
      now: referenceNow,
    });
    expect(res.eligible).toBe(false);
    expect(res.reason).toBe("window_elapsed");
  });

  it("marks accounts ineligible under Plaid Trial 2-3 month history depth even on 180-day offers", () => {
    const res = evaluateWelcomeOfferEligibility({
      rule: rule180,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      // 75 days before link: within 180d window, but >= 60d pre-link Plaid Trial lookback
      transactions: [{ date: "2026-07-18", amount: 250, name: "Dining" }],
      now: referenceNow,
    });
    expect(res.eligible).toBe(false);
    expect(res.reason).toBe("prelink_history_depth");
  });

  it("marks accounts ineligible when liability lastPaymentDate predates earliest transaction", () => {
    const res = evaluateWelcomeOfferEligibility({
      rule: rule90,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      lastPaymentDate: "2026-08-20",
      transactions: [{ date: "2026-09-01", amount: 150, name: "Grocery" }],
      now: referenceNow,
    });
    expect(res.eligible).toBe(false);
    expect(res.reason).toBe("liability_payment_predates_history");
  });

  it("marks accounts ineligible when early payment in limited history pays off pre-window balance", () => {
    const res = evaluateWelcomeOfferEligibility({
      rule: rule180,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      transactions: [
        { date: "2026-08-20", amount: 40, name: "Coffee Shop" },
        {
          date: "2026-08-25",
          amount: -650,
          name: "AUTOPAY PAYMENT - THANK YOU",
          categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
        },
      ],
      now: referenceNow,
    });
    expect(res.eligible).toBe(false);
    expect(res.reason).toBe("early_payment_predates_history");
  });

  it("marks accounts ineligible when multiple pre-link payment months exist even in < 60 days", () => {
    const res = evaluateWelcomeOfferEligibility({
      rule: rule180,
      accountCreatedAt: "2026-10-01T00:00:00.000Z",
      transactions: [
        { date: "2026-08-15", amount: 500, name: "Flight" },
        { date: "2026-08-28", amount: -500, name: "Payment - Thank You", categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" },
        { date: "2026-09-05", amount: 400, name: "Hotel" },
        { date: "2026-09-25", amount: -400, name: "Payment - Thank You", categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" },
      ],
      now: referenceNow,
    });
    expect(res.eligible).toBe(false);
    expect(res.reason).toBe("multiple_prelink_payment_cycles");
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
