export enum BenefitPeriod {
  MONTHLY = 'monthly',
  QUARTERLY = 'quarterly',
  SEMIANNUALLY = 'semiannually',
  YEARLY = 'yearly',
  ONE_TIME = 'one_time',
}

export enum BenefitType {
  CREDIT = 'credit',
  SPEND_THRESHOLD = 'spend_threshold',
  SIGNUP_BONUS = 'signup_bonus',
}

export enum CreditType {
  REBATE = 'rebate',
  PURCHASE = 'purchase',
}

export enum BenefitStatus {
  ACTIVE = 'active',
  COMPLETED = 'completed',
  EXPIRED = 'expired',
  INELIGIBLE = 'ineligible',
}

export const TERMINAL_BENEFIT_STATUSES = new Set<BenefitStatus>([
  BenefitStatus.INELIGIBLE,
  BenefitStatus.COMPLETED,
  BenefitStatus.EXPIRED,
]);

export const DEFAULT_PAYMENT_EXCLUSIONS = [
  'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  'TRANSFER_IN_ACCOUNT_TRANSFER',
  'TRANSFER_OUT_ACCOUNT_TRANSFER',
  'INCOME_DIVIDENDS',
  'INCOME_INTEREST_EARNED',
];
