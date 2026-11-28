import { describe, it, expect } from "vitest";
import { filterCardBenefits, computeBenefitStatusCounts } from "./filters";
import { EvaluatedCardBenefits, EvaluatedBenefit } from "./types";
import { BenefitPeriod, BenefitStatus, BenefitType } from "./constants";

function createMockBenefit(overrides: Partial<EvaluatedBenefit>): EvaluatedBenefit {
  return {
    rule: {
      id: "mock_rule",
      name: "Mock Benefit",
      period: BenefitPeriod.MONTHLY,
      limit: 100,
      type: BenefitType.CREDIT,
      criteria: {},
    },
    spentAmount: 50,
    spentAmountRounded: 50,
    limitRounded: 100,
    remainingAmountRounded: 50,
    percentage: 50,
    status: BenefitStatus.ACTIVE,
    periodStart: "2026-10-01T00:00:00.000Z",
    periodEnd: "2026-10-31T23:59:59.999Z",
    daysRemaining: 21,
    isOneTime: false,
    ...overrides,
  };
}

function createMockCard(id: string, name: string): EvaluatedCardBenefits {
  return {
    account: {
      id,
      name,
      officialName: name,
      mask: "1234",
      colorGradient: null,
    },
    cardConfig: {
      id: `config_${id}`,
      name,
      matchNames: [name],
      benefits: [],
    },
    benefits: [
      createMockBenefit({
        rule: {
          id: `${id}_dining`,
          name: "Dining Credit",
          period: BenefitPeriod.MONTHLY,
          limit: 10,
          type: BenefitType.CREDIT,
          criteria: {},
        },
        spentAmount: 10,
        spentAmountRounded: 10,
        remainingAmountRounded: 0,
        percentage: 100,
        status: BenefitStatus.COMPLETED,
      }),
      createMockBenefit({
        rule: {
          id: `${id}_rideshare`,
          name: "Rideshare Credit",
          period: BenefitPeriod.MONTHLY,
          limit: 15,
          type: BenefitType.CREDIT,
          criteria: {},
        },
        spentAmount: 5,
        spentAmountRounded: 5,
        remainingAmountRounded: 10,
        percentage: 33,
        status: BenefitStatus.ACTIVE,
      }),
      createMockBenefit({
        rule: {
          id: `${id}_spend_threshold`,
          name: "Annual Spend Milestone",
          period: BenefitPeriod.YEARLY,
          limit: 10000,
          type: BenefitType.SPEND_THRESHOLD,
          criteria: {},
        },
        spentAmount: 2500,
        spentAmountRounded: 2500,
        remainingAmountRounded: 7500,
        percentage: 25,
        status: BenefitStatus.ACTIVE,
        daysRemaining: 75,
      }),
    ],
    previousBenefits: [
      createMockBenefit({
        rule: {
          id: `${id}_dining_prev_completed`,
          name: "Dining Credit (Past Month)",
          period: BenefitPeriod.MONTHLY,
          limit: 10,
          type: BenefitType.CREDIT,
          criteria: {},
        },
        spentAmount: 10,
        spentAmountRounded: 10,
        remainingAmountRounded: 0,
        percentage: 100,
        status: BenefitStatus.COMPLETED,
        periodLabel: "Sep 2026",
      }),
      createMockBenefit({
        rule: {
          id: `${id}_dining_prev_expired`,
          name: "Dining Credit (Missed Month)",
          period: BenefitPeriod.MONTHLY,
          limit: 10,
          type: BenefitType.CREDIT,
          criteria: {},
        },
        spentAmount: 0,
        spentAmountRounded: 0,
        remainingAmountRounded: 10,
        percentage: 0,
        status: BenefitStatus.EXPIRED,
        periodLabel: "Aug 2026",
      }),
    ],
    totalRealizedRounded: 15,
    totalLimitRounded: 10025,
  };
}

describe("Benefits Filter Engine - filterCardBenefits and computeBenefitStatusCounts", () => {
  const cardA = createMockCard("card_a", "Amex Gold");
  const cardB = createMockCard("card_b", "Chase Sapphire Reserve");
  const cards = [cardA, cardB];

  it("default filters: returns all current cycle benefits across all cards", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "all",
    });

    expect(results.length).toBe(2);
    expect(results[0].benefits.length).toBe(3);
    expect(results[1].benefits.length).toBe(3);
  });

  it("statusFilter = 'completed' (Maxed): returns only 100% maxed benefits", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "completed",
    });

    expect(results.length).toBe(2);
    expect(results[0].benefits.length).toBe(1);
    expect(results[0].benefits[0].status).toBe("completed");
    expect(results[0].benefits[0].rule.name).toBe("Dining Credit");

    expect(results[1].benefits.length).toBe(1);
    expect(results[1].benefits[0].status).toBe("completed");
  });

  it("statusFilter = 'active' (In Progress): returns only in-progress benefits", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "active",
    });

    expect(results.length).toBe(2);
    expect(results[0].benefits.length).toBe(2);
    expect(results[0].benefits.every((b) => b.status === "active")).toBe(true);
  });

  it("statusFilter = 'expiring': returns only active benefits expiring soon (daysRemaining <= 30)", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "expiring",
    });

    expect(results.length).toBe(2);
    expect(results[0].benefits.length).toBe(1);
    expect(results[0].benefits[0].rule.name).toBe("Rideshare Credit");
    expect(results[0].benefits[0].status).toBe("active");
    expect(results[0].benefits[0].daysRemaining).toBeLessThanOrEqual(30);

    expect(results[1].benefits.length).toBe(1);
    expect(results[1].benefits[0].rule.name).toBe("Rideshare Credit");
    expect(results[1].benefits[0].status).toBe("active");
    expect(results[1].benefits[0].daysRemaining).toBeLessThanOrEqual(30);
  });

  it("statusFilter = 'completed' with benefitTypeFilter = 'previous': returns completed past perks", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "previous",
      benefitStatusFilter: "completed",
    });

    expect(results.length).toBe(2);
    expect(results[0].benefits.length).toBe(1);
    expect(results[0].benefits[0].status).toBe("completed");
    expect(results[0].benefits[0].rule.name).toBe("Dining Credit (Past Month)");
  });

  it("selectedCardId filters down to the specified card", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "card_a",
      benefitTypeFilter: "all",
      benefitStatusFilter: "completed",
    });

    expect(results.length).toBe(1);
    expect(results[0].card.account.id).toBe("card_a");
    expect(results[0].benefits.length).toBe(1);
  });

  it("benefitTypeFilter combined with benefitStatusFilter", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "spend_threshold",
      benefitStatusFilter: "completed",
    });

    expect(results.length).toBe(0);

    const activeResults = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "spend_threshold",
      benefitStatusFilter: "active",
    });

    expect(activeResults.length).toBe(2);
    expect(activeResults[0].benefits[0].rule.type).toBe("spend_threshold");
  });

  it("computeBenefitStatusCounts computes counts correctly", () => {
    const counts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
    });

    expect(counts.active).toBe(4);
    expect(counts.completed).toBe(2);
    expect(counts.expiring).toBe(2);
    expect(counts.all).toBe(6);

    const cardCounts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "card_a",
      benefitTypeFilter: "all",
    });

    expect(cardCounts.active).toBe(2);
    expect(cardCounts.completed).toBe(1);
    expect(cardCounts.expiring).toBe(1);
    expect(cardCounts.all).toBe(3);

    const creditCounts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "credit",
    });

    expect(creditCounts.active).toBe(2);
    expect(creditCounts.completed).toBe(2);
    expect(creditCounts.expiring).toBe(2);
    expect(creditCounts.all).toBe(4);

    const prevCounts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "previous",
    });

    expect(prevCounts.active).toBe(0);
    expect(prevCounts.completed).toBe(2);
    expect(prevCounts.expiring).toBe(0);
    expect(prevCounts.all).toBe(4);
  });
});
