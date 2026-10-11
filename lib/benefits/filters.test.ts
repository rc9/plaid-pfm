import test from "node:test";
import assert from "node:assert/strict";
import { filterCardBenefits, computeBenefitStatusCounts } from "./filters";
import { EvaluatedCardBenefits, EvaluatedBenefit } from "./types";

function createMockBenefit(overrides: Partial<EvaluatedBenefit>): EvaluatedBenefit {
  return {
    rule: {
      id: "mock_rule",
      name: "Mock Benefit",
      period: "monthly",
      limit: 100,
      type: "credit",
      criteria: {},
    },
    spentAmount: 50,
    spentAmountRounded: 50,
    limitRounded: 100,
    remainingAmountRounded: 50,
    percentage: 50,
    status: "active",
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
          period: "monthly",
          limit: 10,
          type: "credit",
          criteria: {},
        },
        spentAmount: 10,
        spentAmountRounded: 10,
        remainingAmountRounded: 0,
        percentage: 100,
        status: "completed",
      }),
      createMockBenefit({
        rule: {
          id: `${id}_rideshare`,
          name: "Rideshare Credit",
          period: "monthly",
          limit: 15,
          type: "credit",
          criteria: {},
        },
        spentAmount: 5,
        spentAmountRounded: 5,
        remainingAmountRounded: 10,
        percentage: 33,
        status: "active",
      }),
      createMockBenefit({
        rule: {
          id: `${id}_spend_threshold`,
          name: "Annual Spend Milestone",
          period: "yearly",
          limit: 10000,
          type: "spend_threshold",
          criteria: {},
        },
        spentAmount: 2500,
        spentAmountRounded: 2500,
        remainingAmountRounded: 7500,
        percentage: 25,
        status: "active",
        daysRemaining: 75,
      }),
    ],
    previousBenefits: [
      createMockBenefit({
        rule: {
          id: `${id}_dining_prev_completed`,
          name: "Dining Credit (Past Month)",
          period: "monthly",
          limit: 10,
          type: "credit",
          criteria: {},
        },
        spentAmount: 10,
        spentAmountRounded: 10,
        remainingAmountRounded: 0,
        percentage: 100,
        status: "completed",
        periodLabel: "Sep 2026",
      }),
      createMockBenefit({
        rule: {
          id: `${id}_dining_prev_expired`,
          name: "Dining Credit (Missed Month)",
          period: "monthly",
          limit: 10,
          type: "credit",
          criteria: {},
        },
        spentAmount: 0,
        spentAmountRounded: 0,
        remainingAmountRounded: 10,
        percentage: 0,
        status: "expired",
        periodLabel: "Aug 2026",
      }),
    ],
    totalRealizedRounded: 15,
    totalLimitRounded: 10025,
  };
}

test("Benefits Filter Engine - filterCardBenefits and computeBenefitStatusCounts", async (t) => {
  const cardA = createMockCard("card_a", "Amex Gold");
  const cardB = createMockCard("card_b", "Chase Sapphire Reserve");
  const cards = [cardA, cardB];

  await t.test("default filters: returns all current cycle benefits across all cards", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "all",
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 3);
    assert.equal(results[1].benefits.length, 3);
  });

  await t.test("statusFilter = 'completed' (Maxed): returns only 100% maxed benefits", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "completed",
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 1);
    assert.equal(results[0].benefits[0].status, "completed");
    assert.equal(results[0].benefits[0].rule.name, "Dining Credit");

    assert.equal(results[1].benefits.length, 1);
    assert.equal(results[1].benefits[0].status, "completed");
  });

  await t.test("statusFilter = 'active' (In Progress): returns only in-progress benefits", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "active",
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 2);
    assert.ok(results[0].benefits.every((b) => b.status === "active"));
  });

  await t.test("statusFilter = 'expiring': returns only active benefits expiring soon (daysRemaining <= 30)", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "expiring",
    });

    // 2 cards, each with 1 expiring benefit (Rideshare Credit with 21d left; spend milestone with 75d left is excluded)
    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 1);
    assert.equal(results[0].benefits[0].rule.name, "Rideshare Credit");
    assert.equal(results[0].benefits[0].status, "active");
    assert.ok(results[0].benefits[0].daysRemaining <= 30);

    assert.equal(results[1].benefits.length, 1);
    assert.equal(results[1].benefits[0].rule.name, "Rideshare Credit");
    assert.equal(results[1].benefits[0].status, "active");
    assert.ok(results[1].benefits[0].daysRemaining <= 30);
  });

  await t.test("statusFilter = 'expired': returns expired perks across current and historical cycles", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
      benefitStatusFilter: "expired",
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 1);
    assert.equal(results[0].benefits[0].status, "expired");
    assert.equal(results[0].benefits[0].rule.name, "Dining Credit (Missed Month)");
  });

  await t.test("statusFilter = 'expired' with benefitTypeFilter = 'previous': returns expired previous perks", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "previous",
      benefitStatusFilter: "expired",
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 1);
    assert.equal(results[0].benefits[0].status, "expired");
  });

  await t.test("statusFilter = 'completed' with benefitTypeFilter = 'previous': returns completed past perks", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "previous",
      benefitStatusFilter: "completed",
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].benefits.length, 1);
    assert.equal(results[0].benefits[0].status, "completed");
    assert.equal(results[0].benefits[0].rule.name, "Dining Credit (Past Month)");
  });

  await t.test("selectedCardId filters down to the specified card", () => {
    const results = filterCardBenefits({
      cards,
      selectedCardId: "card_a",
      benefitTypeFilter: "all",
      benefitStatusFilter: "completed",
    });

    assert.equal(results.length, 1);
    assert.equal(results[0].card.account.id, "card_a");
    assert.equal(results[0].benefits.length, 1);
  });

  await t.test("benefitTypeFilter combined with benefitStatusFilter", () => {
    // Looking for spend threshold that is completed: should be 0 because spend threshold is active
    const results = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "spend_threshold",
      benefitStatusFilter: "completed",
    });

    assert.equal(results.length, 0);

    // Looking for spend threshold that is active: should be 1 per card
    const activeResults = filterCardBenefits({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "spend_threshold",
      benefitStatusFilter: "active",
    });

    assert.equal(activeResults.length, 2);
    assert.equal(activeResults[0].benefits[0].rule.type, "spend_threshold");
  });

  await t.test("computeBenefitStatusCounts computes counts correctly", () => {
    // Across all cards and all types:
    // Per card: 2 active (rideshare, spend_threshold), 1 completed (dining), 1 expired (prev missed)
    // 2 cards total: active = 4, completed = 2, expired = 2
    const counts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "all",
    });

    assert.equal(counts.active, 4);
    assert.equal(counts.completed, 2);
    assert.equal(counts.expiring, 2); // 1 per card (rideshare with 21d remaining)
    assert.equal(counts.expired, 2);
    assert.equal(counts.all, 8);

    // Filtered by specific card:
    const cardCounts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "card_a",
      benefitTypeFilter: "all",
    });

    assert.equal(cardCounts.active, 2);
    assert.equal(cardCounts.completed, 1);
    assert.equal(cardCounts.expiring, 1);
    assert.equal(cardCounts.expired, 1);
    assert.equal(cardCounts.all, 4);

    // Filtered by credits only:
    const creditCounts = computeBenefitStatusCounts({
      cards,
      selectedCardId: "all",
      benefitTypeFilter: "credit",
    });

    assert.equal(creditCounts.active, 2); // 1 per card (rideshare)
    assert.equal(creditCounts.completed, 2); // 1 per card (dining)
    assert.equal(creditCounts.expiring, 2); // 1 per card (rideshare)
    assert.equal(creditCounts.expired, 2); // 1 per card (prev missed dining)
  });
});
