import { CardConfig } from '../types';
import {
  BenefitPeriod,
  BenefitType,
  CreditType,
  DEFAULT_PAYMENT_EXCLUSIONS,
} from '../constants';

export const AMEX_CARD_CONFIGS: CardConfig[] = [
  {
    id: 'amex_gold',
    name: 'American Express® Gold Card',
    shortName: 'Amex Gold',
    matchNames: [
      'amex gold',
      'american express gold',
      'gold card',
      'american express gold card',
      'amex gold card',
    ],
    cardGradient: 'from-amber-400 via-yellow-500 to-amber-700',
    cardNetwork: 'AMEX',
    benefits: [
      {
        id: 'amex_gold_dining',
        name: '$10 Monthly Dining Credit',
        description:
          'Earn up to $10 in statement credits each month when you pay with your Gold Card at participating dining partners (Grubhub, The Cheesecake Factory, Goldbelly, Wine.com, Milk Bar, Five Guys, and Buffalo Wild Wings).',
        period: BenefitPeriod.MONTHLY,
        limit: 10,
        type: BenefitType.CREDIT,
        rewardDescription: '$10 Dining Credit',
        criteria: {
          merchants: [
            'grubhub',
            'seamless',
            'cheesecake',
            'goldbelly',
            'wine.com',
            'milk bar',
            'five guys',
            'buffalo wild wings',
            'wonder',
          ],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_gold_uber',
        name: '$10 Monthly Uber Cash',
        description: 'Get $10 in Uber Cash each month for Uber Rides or Uber Eats orders in the U.S.',
        period: BenefitPeriod.MONTHLY,
        limit: 10,
        type: BenefitType.CREDIT,
        creditType: CreditType.PURCHASE,
        rewardDescription: '$10 Uber Cash',
        criteria: {
          merchants: ['uber', 'uber eats', 'ubr*'],
          highLevelCategories: ['TRAVEL', 'FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_gold_resy',
        name: '$50 Semiannual Resy Credit',
        description:
          'Earn up to $50 in statement credits semi-annually (up to $100 per calendar year) when you dine at eligible Resy restaurants in the U.S.',
        period: BenefitPeriod.SEMIANNUALLY,
        limit: 50,
        type: BenefitType.CREDIT,
        rewardDescription: '$50 Resy Credit',
        criteria: {
          merchants: ['resy'],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_gold_dunkin',
        name: "$7 Monthly Dunkin' Credit",
        description:
          "Receive up to $7 in statement credits each month (up to $84 per calendar year) on purchases at U.S. Dunkin' locations.",
        period: BenefitPeriod.MONTHLY,
        limit: 7,
        type: BenefitType.CREDIT,
        rewardDescription: "$7 Dunkin' Credit",
        criteria: {
          merchants: ['dunkin', 'dunkin donuts', "dunkin'"],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_gold_welcome',
        name: 'Welcome Offer Bonus',
        description:
          'Earn 60,000 Membership Rewards points after spending $6,000 on eligible purchases in the first 6 months.',
        period: BenefitPeriod.ONE_TIME,
        limit: 6000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '60,000 Membership Rewards® Points',
        timeLimitDays: 180,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
  {
    id: 'amex_platinum',
    name: 'The Platinum Card® from American Express',
    shortName: 'Amex Platinum',
    matchNames: [
      'platinum card',
      'the platinum card',
      'amex platinum',
      'american express platinum',
      'platinum card®',
      'the platinum card®',
    ],
    cardGradient: 'from-slate-200 via-slate-400 to-zinc-600',
    cardNetwork: 'AMEX',
    benefits: [
      {
        id: 'amex_plat_airline_fee',
        name: '$200 Annual Airline Fee Credit',
        description:
          'Select one qualifying airline and receive up to $200 per calendar year in statement credits for incidental fees.',
        period: BenefitPeriod.YEARLY,
        limit: 200,
        type: BenefitType.CREDIT,
        rewardDescription: '$200 Airline Fee Credit',
        criteria: {
          merchants: [
            'delta',
            'united airlines',
            'american airlines',
            'jetblue',
            'southwest',
            'alaska airlines',
            'hawaiian airlines',
            'atmos airlines',
          ],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'amex_plat_uber',
        name: '$15 Monthly Uber Cash',
        description:
          'Enjoy $15 in Uber Cash each month ($35 in December, $200 total per year) for U.S. rides and eats.',
        period: BenefitPeriod.MONTHLY,
        limit: 15,
        type: BenefitType.CREDIT,
        creditType: CreditType.PURCHASE,
        rewardDescription: '$15 Uber Cash',
        criteria: {
          merchants: ['uber', 'uber eats', 'ubr*'],
          highLevelCategories: ['TRAVEL', 'FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_plat_digital_entertainment',
        name: '$25 Monthly Digital Entertainment Credit',
        description:
          'Get up to $25 back each month on eligible subscriptions including Disney+, Hulu, ESPN+, Peacock, The New York Times, The Wall Street Journal, Paramount+, and YouTube TV.',
        period: BenefitPeriod.MONTHLY,
        limit: 25,
        type: BenefitType.CREDIT,
        rewardDescription: '$25 Entertainment Credit',
        criteria: {
          merchants: [
            'disney',
            'hulu',
            'espn',
            'peacock',
            'new york times',
            'nyt',
            'wall street journal',
            'wsj',
            'paramount',
            'paramount+',
            'youtube tv',
          ],
        },
      },
      {
        id: 'amex_plat_resy',
        name: '$100 Quarterly Resy Credit',
        description:
          'Earn up to $100 in statement credits each quarter (up to $400 annually) when you dine at eligible Resy restaurants or book on Resy or Tock.',
        period: BenefitPeriod.QUARTERLY,
        limit: 100,
        type: BenefitType.CREDIT,
        rewardDescription: '$100 Resy Credit',
        criteria: {
          merchants: ['resy', 'tock'],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_plat_hotel',
        name: '$300 Semiannual Hotel Credit',
        description:
          'Get up to $300 back in statement credits each calendar year on prepaid Fine Hotels + Resorts® or The Hotel Collection bookings.',
        period: BenefitPeriod.SEMIANNUALLY,
        limit: 300,
        type: BenefitType.CREDIT,
        rewardDescription: '$300 Hotel Credit',
        criteria: {
          merchants: ['marriott', 'hyatt', 'ritz-carlton', 'fhr', 'hotel collection', 'the ritz-carlton'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'amex_plat_walmart',
        name: '$12.95 Monthly Walmart+ Credit',
        description: 'Cover monthly Walmart+ membership fees ($12.95 plus local sales tax) each month.',
        period: BenefitPeriod.MONTHLY,
        limit: 14,
        type: BenefitType.CREDIT,
        rewardDescription: '$12.95 Walmart+ Credit',
        criteria: {
          merchants: ['walmart+', 'walmart plus', 'walmart.com'],
        },
      },
      {
        id: 'amex_plat_clear',
        name: '$219 Annual CLEAR+ Credit',
        description:
          'Receive up to $219 in statement credits per calendar year to cover your CLEAR Plus membership.',
        period: BenefitPeriod.YEARLY,
        limit: 219,
        type: BenefitType.CREDIT,
        rewardDescription: '$219 CLEAR+ Credit',
        criteria: {
          merchants: ['clear', 'clearme', 'clearme.com'],
        },
      },
      {
        id: 'amex_plat_lululemon',
        name: '$75 Quarterly Lululemon Credit',
        description:
          'Earn up to $75 back in statement credits each quarter (up to $300 annually) for purchases at U.S. Lululemon retail stores.',
        period: BenefitPeriod.QUARTERLY,
        limit: 75,
        type: BenefitType.CREDIT,
        rewardDescription: '$75 Lululemon Credit',
        criteria: {
          merchants: ['lululemon'],
          highLevelCategories: ['SHOPPING'],
        },
      },
      {
        id: 'amex_plat_equinox',
        name: '$300 Annual Equinox Credit',
        description:
          'Get up to $300 in statement credits per calendar year on eligible Equinox club memberships or Equinox+ subscription.',
        period: BenefitPeriod.YEARLY,
        limit: 300,
        type: BenefitType.CREDIT,
        rewardDescription: '$300 Equinox Credit',
        criteria: {
          merchants: ['equinox', 'equinox+'],
        },
      },
      {
        id: 'amex_plat_welcome',
        name: 'Platinum Welcome Offer',
        description:
          'Earn 80,000 Membership Rewards points after spending $8,000 on eligible purchases in the first 6 months.',
        period: BenefitPeriod.ONE_TIME,
        limit: 8000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '80,000 Membership Rewards® Points',
        timeLimitDays: 180,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
];
