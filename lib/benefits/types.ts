import { BenefitPeriod, BenefitType, CreditType, BenefitStatus } from './constants';

export { BenefitPeriod, BenefitType, CreditType, BenefitStatus };

export type BenefitTypeFilter = 'all' | 'credit' | 'spend_threshold' | 'signup_bonus' | 'previous';

export type BenefitStatusFilter = 'all' | 'active' | 'completed' | 'expiring';

export interface BenefitCriteria {
  /** Array of substrings to match against Plaid transaction merchantName or name (case-insensitive) */
  merchants?: string[];
  /** High-level categories to match (e.g. 'TRAVEL', 'FOOD_AND_DRINK', 'SHOPPING') */
  highLevelCategories?: string[];
  /** Exclude specific detailed categories (e.g. credit card payments, transfers) */
  excludeDetailedCategories?: string[];
  /** Additional name/description keywords */
  descriptionKeywords?: string[];
  /**
   * If true, requires DoorDash context (merchant/name/description keywords) when category is not FOOD_AND_DRINK.
   */
  requireDoorDashContextWhenNonFood?: boolean;
}

export interface BenefitRule {
  id: string;
  name: string;
  description?: string;
  period: BenefitPeriod;
  limit: number;
  type: BenefitType;
  /**
   * For 'credit' benefit types: whether realized via rebate statement credits / cash back
   * or direct qualifying purchases (e.g. DoorDash, Uber stipends).
   * Defaults to 'rebate' for credits if unspecified.
   */
  creditType?: CreditType;
  /** Human-readable reward label (e.g., '80,000 Bonus Miles', '500 PQP Bonus', '$10 Dining Credit') */
  rewardDescription?: string;
  /** For 'one_time'/'signup_bonus': time limit in days from account opening date */
  timeLimitDays?: number;
  /** Optional fixed expiration date (YYYY-MM-DD) for one-time promotional credits */
  endDate?: string;
  criteria: BenefitCriteria;
}

export interface CardConfig {
  id: string;
  name: string;
  shortName?: string;
  /** Substrings to match against account.name or account.official_name (case-insensitive) */
  matchNames: string[];
  cardGradient?: string;
  cardNetwork?: string;
  benefits: BenefitRule[];
}

export interface AccountBenefitStateRecord {
  id: string;
  accountId: string;
  benefitId: string;
  periodStart: Date;
  periodEnd: Date;
  spentAmount: number;
  lastTransactionDateApplied: string | null;
  updatedAt: Date;
}

export interface EvaluatedBenefit {
  rule: BenefitRule;
  spentAmount: number;
  /** Formatted/rounded to whole dollars to save room */
  spentAmountRounded: number;
  limitRounded: number;
  remainingAmountRounded: number;
  percentage: number;
  status: BenefitStatus;
  periodStart: string;
  periodEnd: string;
  periodLabel?: string;
  daysRemaining: number;
  isOneTime: boolean;
  dailyPaceNeededRounded?: number;
  lastTransactionDateApplied?: string | null;
  matchingTransactionIds?: string[];
  matchingTransactions?: Array<{
    id: string;
    name: string;
    merchantName?: string | null;
    amount: number;
    date: string;
    category?: string | null;
  }>;
}

export interface EvaluatedCardBenefits {
  account: {
    id: string;
    name: string;
    officialName: string | null;
    mask: string | null;
    colorGradient: string | null;
  };
  cardConfig: CardConfig;
  benefits: EvaluatedBenefit[];
  previousBenefits: EvaluatedBenefit[];
  totalRealizedRounded: number;
  totalLimitRounded: number;
}

export interface BenefitsDashboardData {
  totalRealizedRounded: number;
  totalTargetRounded: number;
  realizedPercentage: number;
  activePerksCount: number;
  completedPerksCount: number;
  expiringThisMonthCount: number;
  cards: EvaluatedCardBenefits[];
  lastSyncedAt?: string | null;
  totalPreviousRealizedRounded?: number;
  totalPreviousTargetRounded?: number;
  previousCompletedCount?: number;
}
