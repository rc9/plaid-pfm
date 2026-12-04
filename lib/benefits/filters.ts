import {
  EvaluatedCardBenefits,
  EvaluatedBenefit,
  BenefitTypeFilter,
  BenefitStatusFilter,
} from "./types";
import { BenefitStatus } from "./constants";

export interface FilterCardBenefitsOptions {
  cards: EvaluatedCardBenefits[];
  selectedCardId?: string;
  benefitTypeFilter?: BenefitTypeFilter;
  benefitStatusFilter?: BenefitStatusFilter;
}

export interface CardWithMatchingBenefits {
  card: EvaluatedCardBenefits;
  benefits: EvaluatedBenefit[];
}

/**
 * Returns true if a benefit is currently in progress and expiring soon
 * (period ends within 30 days, matching backend expiringThisMonthCount logic).
 */
export function isExpiringBenefit(benefit: EvaluatedBenefit): boolean {
  return benefit.status === BenefitStatus.ACTIVE && benefit.daysRemaining <= 30;
}

/**
 * Filters card benefits by selected card account, benefit category/type,
 * and completion status (all, active/in progress, completed/maxed, expiring soon).
 */
export function filterCardBenefits({
  cards,
  selectedCardId = "all",
  benefitTypeFilter = "all",
  benefitStatusFilter = "all",
}: FilterCardBenefitsOptions): CardWithMatchingBenefits[] {
  const filteredCards =
    selectedCardId === "all"
      ? cards
      : cards.filter((c) => c.account.id === selectedCardId);

  const isPrevious = benefitTypeFilter === "previous";

  return filteredCards
    .map((card) => {
      let candidateBenefits: EvaluatedBenefit[];

      if (isPrevious) {
        candidateBenefits = (card.previousBenefits || []).filter(
          (b) => b.status !== BenefitStatus.INELIGIBLE
        );
      } else {
        candidateBenefits = card.benefits.filter((b) => b.status !== BenefitStatus.INELIGIBLE);
      }

      // Apply type filter if specific perk category selected
      if (benefitTypeFilter !== "all" && benefitTypeFilter !== "previous") {
        candidateBenefits = candidateBenefits.filter(
          (b) => b.rule.type === benefitTypeFilter
        );
      }

      // Apply status filter
      if (benefitStatusFilter === "active") {
        candidateBenefits = candidateBenefits.filter((b) => b.status === BenefitStatus.ACTIVE);
      } else if (benefitStatusFilter === "completed") {
        candidateBenefits = candidateBenefits.filter((b) => b.status === BenefitStatus.COMPLETED);
      } else if (benefitStatusFilter === "expiring") {
        candidateBenefits = candidateBenefits.filter((b) => isExpiringBenefit(b));
      }

      return {
        card,
        benefits: candidateBenefits,
      };
    })
    .filter((item) => item.benefits.length > 0);
}

export interface BenefitStatusCounts {
  all: number;
  active: number;
  completed: number;
  expiring: number;
}

/**
 * Computes the count of benefits by completion status for the selected cards and type filter.
 */
export function computeBenefitStatusCounts({
  cards,
  selectedCardId = "all",
  benefitTypeFilter = "all",
}: Omit<FilterCardBenefitsOptions, "benefitStatusFilter">): BenefitStatusCounts {
  const filteredCards =
    selectedCardId === "all"
      ? cards
      : cards.filter((c) => c.account.id === selectedCardId);

  const isPrevious = benefitTypeFilter === "previous";

  let active = 0;
  let completed = 0;
  let expiring = 0;
  let all = 0;

  for (const card of filteredCards) {
    if (isPrevious) {
      for (const b of card.previousBenefits || []) {
        if (b.status === BenefitStatus.INELIGIBLE) continue;
        all++;
        if (b.status === BenefitStatus.COMPLETED) completed++;
        else if (b.status === BenefitStatus.ACTIVE) active++;
      }
    } else {
      // Current cycle benefits
      for (const b of card.benefits) {
        if (b.status === BenefitStatus.INELIGIBLE) continue;
        if (benefitTypeFilter !== "all" && b.rule.type !== benefitTypeFilter) {
          continue;
        }
        all++;
        if (b.status === BenefitStatus.COMPLETED) {
          completed++;
        } else if (b.status === BenefitStatus.ACTIVE) {
          active++;
          if (isExpiringBenefit(b)) {
            expiring++;
          }
        }
      }
    }
  }

  return { all, active, completed, expiring };
}
