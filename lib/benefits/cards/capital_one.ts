import { CardConfig } from '../types';
import {
  BenefitPeriod,
  BenefitType,
  CreditType,
  DEFAULT_PAYMENT_EXCLUSIONS,
} from '../constants';

export const CAPITAL_ONE_CARD_CONFIGS: CardConfig[] = [
  {
    id: 'capital_one_venture_x',
    name: 'Capital One Venture X Rewards',
    shortName: 'Venture X',
    matchNames: [
      'venture x',
      'capital one venture x',
      'venture x rewards',
      'capital one venture x rewards',
    ],
    cardGradient: 'from-purple-500 via-indigo-500 to-blue-600',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'venture_x_travel',
        name: '$300 Annual Travel Credit',
        description:
          'Receive up to $300 in statement credits each anniversary year for bookings made through Capital One Travel.',
        period: BenefitPeriod.YEARLY,
        limit: 300,
        type: BenefitType.CREDIT,
        creditType: CreditType.REBATE,
        rewardDescription: '$300 Travel Credit',
        criteria: {
          merchants: ['capital one travel', 'hopper'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'venture_x_global_entry',
        name: '$120 Global Entry / TSA PreCheck Credit',
        description:
          'Receive up to $120 in statement credits every four years as reimbursement for the Global Entry or TSA PreCheck application fee charged to your card.',
        period: BenefitPeriod.YEARLY,
        limit: 120,
        type: BenefitType.CREDIT,
        creditType: CreditType.REBATE,
        rewardDescription: '$120 Global Entry / PreCheck Credit',
        criteria: {
          merchants: ['global entry', 'tsa precheck', 'tsa pre', 'nexus', 'cbp trust'],
        },
      },
      {
        id: 'venture_x_anniversary',
        name: '10,000 Anniversary Miles Bonus',
        description:
          'Get 10,000 bonus miles (equal to $100 towards travel) every year starting on your first anniversary.',
        period: BenefitPeriod.YEARLY,
        limit: 10000,
        type: BenefitType.SPEND_THRESHOLD,
        rewardDescription: '10,000 Bonus Miles ($100 Value)',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'venture_x_welcome',
        name: '75,000 Miles Welcome Offer',
        description:
          'Earn 75,000 bonus miles after you spend $4,000 on purchases in the first 3 months from account opening.',
        period: BenefitPeriod.ONE_TIME,
        limit: 4000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '75,000 Capital One Miles',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
];
