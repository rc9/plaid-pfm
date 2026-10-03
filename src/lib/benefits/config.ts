import { CardConfig } from './types';

export const DEFAULT_PAYMENT_EXCLUSIONS = [
  'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  'TRANSFER_IN_ACCOUNT_TRANSFER',
  'TRANSFER_OUT_ACCOUNT_TRANSFER',
  'INCOME_DIVIDENDS',
  'INCOME_INTEREST_EARNED',
];

export const PRIORITIZED_CARD_CONFIGS: CardConfig[] = [
  {
    id: 'amex_gold',
    name: 'American Express® Gold Card',
    matchNames: ['amex gold', 'american express gold', 'gold card'],
    cardGradient: 'from-amber-400 via-yellow-500 to-amber-700',
    cardNetwork: 'AMEX',
    benefits: [
      {
        id: 'amex_gold_dining',
        name: '$10 Monthly Dining Credit',
        description: 'Earn up to $10 in statement credits each month when you pay with your Gold Card at participating dining partners.',
        period: 'monthly',
        limit: 10,
        type: 'credit',
        rewardDescription: '$10 Dining Credit',
        criteria: {
          merchants: ['grubhub', 'seamless', 'cheesecake', 'goldbelly', 'wine.com', 'milk bar', 'shake shack'],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_gold_uber',
        name: '$10 Monthly Uber Cash',
        description: 'Get $10 in Uber Cash each month for Uber Rides or Uber Eats orders in the U.S.',
        period: 'monthly',
        limit: 10,
        type: 'credit',
        rewardDescription: '$10 Uber Cash',
        criteria: {
          merchants: ['uber', 'uber eats', 'ubr*'],
          highLevelCategories: ['TRAVEL', 'FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_gold_welcome',
        name: 'Welcome Offer Bonus',
        description: 'Earn 60,000 Membership Rewards points after spending $4,000 on eligible purchases in the first 6 months.',
        period: 'one_time',
        limit: 4000,
        type: 'signup_bonus',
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
    matchNames: ['platinum card', 'amex platinum', 'american express platinum'],
    cardGradient: 'from-slate-200 via-slate-400 to-zinc-600',
    cardNetwork: 'AMEX',
    benefits: [
      {
        id: 'amex_plat_airline_fee',
        name: '$200 Annual Airline Fee Credit',
        description: 'Select one qualifying airline and receive up to $200 per calendar year in statement credits for incidental fees.',
        period: 'yearly',
        limit: 200,
        type: 'credit',
        rewardDescription: '$200 Airline Fee Credit',
        criteria: {
          merchants: ['delta', 'united airlines', 'american airlines', 'jetblue', 'southwest', 'alaska airlines'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'amex_plat_uber',
        name: '$15 Monthly Uber Cash',
        description: 'Enjoy $15 in Uber Cash each month ($35 in December) for U.S. rides and eats.',
        period: 'monthly',
        limit: 15,
        type: 'credit',
        rewardDescription: '$15 Uber Cash',
        criteria: {
          merchants: ['uber', 'uber eats', 'ubr*'],
          highLevelCategories: ['TRAVEL', 'FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_plat_saks',
        name: '$50 Semiannual Saks Fifth Avenue Credit',
        description: 'Get up to $50 in statement credits semiannually for purchases at Saks Fifth Avenue (Jan-Jun and Jul-Dec).',
        period: 'semiannually',
        limit: 50,
        type: 'credit',
        rewardDescription: '$50 Saks Credit',
        criteria: {
          merchants: ['saks', 'saks fifth avenue'],
        },
      },
      {
        id: 'amex_plat_digital_entertainment',
        name: '$20 Monthly Digital Entertainment Credit',
        description: 'Get up to $20 back each month on eligible subscriptions including Disney+, Hulu, ESPN+, Peacock, The New York Times, and The Wall Street Journal.',
        period: 'monthly',
        limit: 20,
        type: 'credit',
        rewardDescription: '$20 Entertainment Credit',
        criteria: {
          merchants: ['disney', 'hulu', 'espn', 'peacock', 'new york times', 'nyt', 'wall street journal', 'wsj', 'audible'],
        },
      },
      {
        id: 'amex_plat_walmart',
        name: '$12.95 Monthly Walmart+ Credit',
        description: 'Cover monthly Walmart+ membership fees ($12.95 plus applicable local sales tax) each month.',
        period: 'monthly',
        limit: 13,
        type: 'credit',
        rewardDescription: '$12.95 Walmart+ Credit',
        criteria: {
          merchants: ['walmart+', 'walmart plus', 'walmart.com'],
        },
      },
      {
        id: 'amex_plat_resy',
        name: '$100 Semi-Annual Resy Credit',
        description: 'Earn up to $50 in statement credits semiannually when you dine at eligible Resy restaurants or make bookings on Resy.',
        period: 'semiannually',
        limit: 50,
        type: 'credit',
        rewardDescription: '$50 Resy Credit',
        criteria: {
          merchants: ['resy'],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'amex_plat_hotel',
        name: '$200 Annual Hotel Credit',
        description: 'Get up to $200 back in statement credits each calendar year on prepaid Fine Hotels + Resorts® or The Hotel Collection bookings.',
        period: 'yearly',
        limit: 200,
        type: 'credit',
        rewardDescription: '$200 Hotel Credit',
        criteria: {
          merchants: ['marriott', 'hyatt', 'ritz-carlton', 'fhr', 'hotel collection', 'the ritz-carlton'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'amex_plat_welcome',
        name: 'Platinum Welcome Offer',
        description: 'Earn 80,000 Membership Rewards points after spending $8,000 on eligible purchases in the first 6 months.',
        period: 'one_time',
        limit: 8000,
        type: 'signup_bonus',
        rewardDescription: '80,000 Membership Rewards® Points',
        timeLimitDays: 180,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
  {
    id: 'chase_sapphire_reserve',
    name: 'Chase Sapphire Reserve®',
    matchNames: ['sapphire reserve', 'csr', 'chase sapphire reserve'],
    cardGradient: 'from-blue-700 via-indigo-800 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'csr_travel_credit',
        name: '$300 Annual Travel Credit',
        description: 'Automatically receive up to $300 in statement credits each account anniversary year for purchases in the travel category.',
        period: 'yearly',
        limit: 300,
        type: 'credit',
        rewardDescription: '$300 Travel Credit',
        criteria: {
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'csr_welcome',
        name: 'Sapphire Welcome Bonus',
        description: 'Earn 60,000 bonus points after you spend $4,000 on purchases in the first 3 months from account opening.',
        period: 'one_time',
        limit: 4000,
        type: 'signup_bonus',
        rewardDescription: '60,000 Chase Ultimate Rewards® Points',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
  {
    id: 'chase_united_quest',
    name: 'Chase United Quest℠ Card',
    matchNames: ['united quest', 'quest card', 'chase united quest'],
    cardGradient: 'from-cyan-700 via-blue-900 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'quest_flight_credit',
        name: '$125 Annual United Purchase Credit',
        description: 'Up to $125 in statement credits each anniversary year for United purchases.',
        period: 'yearly',
        limit: 125,
        type: 'credit',
        rewardDescription: '$125 United Flight Credit',
        criteria: {
          merchants: ['united airlines', 'united.com', 'united inflight'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'quest_pqp_bonus',
        name: '500 PQP Spending Threshold',
        description: 'Earn 500 Premier Qualifying Points (PQP) for every $12,000 in net purchases, up to 6,000 PQP per calendar year.',
        period: 'yearly',
        limit: 12000,
        type: 'spend_threshold',
        rewardDescription: '500 Premier Qualifying Points (PQP)',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'quest_welcome_bonus',
        name: '80,000 Miles Welcome Bonus',
        description: 'Earn 80,000 bonus miles after you spend $4,000 on purchases in the first 3 months your account is open.',
        period: 'one_time',
        limit: 4000,
        type: 'signup_bonus',
        rewardDescription: '80,000 United MileagePlus® Miles',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
  {
    id: 'chase_freedom_unlimited',
    name: 'Chase Freedom Unlimited®',
    matchNames: ['freedom unlimited', 'cfu', 'chase freedom unlimited'],
    cardGradient: 'from-blue-600 via-cyan-700 to-indigo-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'cfu_welcome',
        name: '$200 Signup Bonus',
        description: 'Earn a $200 bonus after you spend $500 on purchases in the first 3 months from account opening.',
        period: 'one_time',
        limit: 500,
        type: 'signup_bonus',
        rewardDescription: '$200 Bonus Cash Back',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
  {
    id: 'chase_amazon_prime',
    name: 'Prime Visa (Amazon Prime)',
    matchNames: ['amazon prime', 'prime visa', 'amazon visa', 'chase amazon'],
    cardGradient: 'from-slate-700 via-sky-900 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'amazon_spend_bonus',
        name: 'Annual Amazon Prime Spend Milestone',
        description: 'Track cumulative spend at Amazon & Whole Foods toward reward tiers.',
        period: 'yearly',
        limit: 10000,
        type: 'spend_threshold',
        rewardDescription: 'Top Tier 5% Cash Back Milestone',
        criteria: {
          merchants: ['amazon', 'whole foods', 'amazon prime', 'amzn'],
        },
      },
    ],
  },
  {
    id: 'chase_united_explorer',
    name: 'Chase United℠ Explorer Card',
    matchNames: ['united explorer', 'explorer card', 'chase united explorer'],
    cardGradient: 'from-blue-800 via-blue-950 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'explorer_pqp_bonus',
        name: '500 PQP Spending Threshold',
        description: 'Earn 500 Premier Qualifying Points (PQP) for every $12,000 in net card spend, up to 1,000 PQP per calendar year.',
        period: 'yearly',
        limit: 12000,
        type: 'spend_threshold',
        rewardDescription: '500 Premier Qualifying Points (PQP)',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'explorer_inflight_savings',
        name: '25% United Inflight Purchase Savings',
        description: '25% back as statement credit on purchases of food, beverages, and Wi-Fi on United flights.',
        period: 'yearly',
        limit: 100,
        type: 'credit',
        rewardDescription: 'Inflight Food & Wi-Fi Savings',
        criteria: {
          merchants: ['united inflight', 'united airlines wifi'],
        },
      },
    ],
  },
  {
    id: 'chase_united_club',
    name: 'Chase United Club℠ Infinite Card',
    matchNames: ['united club', 'club infinite', 'chase united club'],
    cardGradient: 'from-slate-800 via-zinc-900 to-black',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'club_pqp_bonus',
        name: '1,000 PQP Spending Threshold',
        description: 'Earn 1,000 Premier Qualifying Points (PQP) for every $24,000 in net card spend, up to 10,000 PQP per calendar year.',
        period: 'yearly',
        limit: 24000,
        type: 'spend_threshold',
        rewardDescription: '1,000 Premier Qualifying Points (PQP)',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'club_ihg_credit',
        name: '$75 IHG Hotels Statement Credit',
        description: 'Earn up to $75 in statement credits for IHG Hotels and Resorts purchases every calendar year.',
        period: 'yearly',
        limit: 75,
        type: 'credit',
        rewardDescription: '$75 IHG Hotels Credit',
        criteria: {
          merchants: ['ihg', 'holiday inn', 'intercontinental', 'crowne plaza', 'kimpton'],
          highLevelCategories: ['TRAVEL'],
        },
      },
    ],
  },
];

/**
 * Finds a matching card configuration given account name or official name.
 */
export function matchCardConfig(name: string, officialName?: string | null): CardConfig | null {
  const targets = [name, officialName || ''].map((s) => s.toLowerCase());

  for (const card of PRIORITIZED_CARD_CONFIGS) {
    for (const matchName of card.matchNames) {
      const lower = matchName.toLowerCase();
      if (targets.some((target) => target.includes(lower))) {
        return card;
      }
    }
  }

  return null;
}
