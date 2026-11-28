import { CardConfig } from './types';
import { BenefitPeriod, BenefitType, DEFAULT_PAYMENT_EXCLUSIONS } from './constants';
import { AMEX_CARD_CONFIGS } from './cards/amex';
import { CHASE_CARD_CONFIGS } from './cards/chase';
import { CAPITAL_ONE_CARD_CONFIGS } from './cards/capital_one';

export { DEFAULT_PAYMENT_EXCLUSIONS, AMEX_CARD_CONFIGS, CHASE_CARD_CONFIGS, CAPITAL_ONE_CARD_CONFIGS };

export const PRODUCTION_CARD_CONFIGS: CardConfig[] = [
  ...AMEX_CARD_CONFIGS,
  ...CHASE_CARD_CONFIGS,
  ...CAPITAL_ONE_CARD_CONFIGS,
];

/**
 * Example card benefit configuration for the standard Plaid Sandbox / test credit card:
 * "Plaid Credit Card" (official name: "Plaid Diamond 12.5% APR Interest Credit Card").
 * Tailored to match the recurring transactions in the local test Docker PostgreSQL instance:
 * Touchstone Climbing ($78.50/mo), United Airlines ($500/mo), KFC ($500/mo), Madison Bicycle Shop ($500/mo).
 */
export const PLAID_DIAMOND_TEST_CONFIG: CardConfig = {
  id: 'plaid_diamond',
  name: 'Plaid Diamond Credit Card',
  shortName: 'Plaid Diamond',
  matchNames: [
    'plaid credit card',
    'plaid diamond',
    'plaid diamond 12.5% apr interest credit card',
    'diamond credit card',
    'student rewards card',
    'tartan student rewards visa',
    'student rewards',
  ],
  cardGradient: 'from-blue-400 via-cyan-500 to-teal-600',
  cardNetwork: 'VISA',
  benefits: [
    {
      id: 'plaid_diamond_fitness',
      name: '$50 Monthly Fitness & Climbing Credit',
      description:
        'Earn up to $50 each month in statement credits for fitness and climbing gym memberships (including Touchstone Climbing).',
      period: BenefitPeriod.MONTHLY,
      limit: 50,
      type: BenefitType.CREDIT,
      rewardDescription: '$50 Fitness Credit',
      criteria: {
        merchants: ['touchstone', 'touchstone climbing', 'climbing'],
        highLevelCategories: ['PERSONAL_CARE'],
      },
    },
    {
      id: 'plaid_diamond_flights',
      name: '$100 Monthly Flight Credit',
      description:
        'Earn up to $100 back in statement credits each month on purchases directly with partner airlines (including United Airlines).',
      period: BenefitPeriod.MONTHLY,
      limit: 100,
      type: BenefitType.CREDIT,
      rewardDescription: '$100 Flight Credit',
      criteria: {
        merchants: ['united airlines', 'united'],
        highLevelCategories: ['TRAVEL'],
      },
    },
    {
      id: 'plaid_diamond_dining',
      name: '$20 Monthly Fast Dining Credit',
      description:
        'Receive up to $20 back each month in statement credits on fast dining and takeout purchases.',
      period: BenefitPeriod.MONTHLY,
      limit: 20,
      type: BenefitType.CREDIT,
      rewardDescription: '$20 Dining Credit',
      criteria: {
        merchants: ['kfc'],
        highLevelCategories: ['FOOD_AND_DRINK'],
      },
    },
    {
      id: 'plaid_diamond_tech_utility',
      name: '$30 Monthly Tech & Internet Credit',
      description:
        'Receive up to $30 back each month in statement credits for home internet, cable, and tech utility services (including Tectra Inc).',
      period: BenefitPeriod.MONTHLY,
      limit: 30,
      type: BenefitType.CREDIT,
      rewardDescription: '$30 Tech Credit',
      criteria: {
        merchants: ['tectra', 'tectra inc'],
        highLevelCategories: ['RENT_AND_UTILITIES'],
      },
    },
    {
      id: 'plaid_diamond_streaming',
      name: '$15 Monthly Digital Entertainment & Music Credit',
      description:
        'Receive up to $15 back each month on eligible music, streaming, and entertainment subscriptions (including Spotify).',
      period: BenefitPeriod.MONTHLY,
      limit: 15,
      type: BenefitType.CREDIT,
      rewardDescription: '$15 Streaming Credit',
      criteria: {
        merchants: ['spotify'],
        highLevelCategories: ['ENTERTAINMENT'],
      },
    },
    {
      id: 'plaid_diamond_groceries',
      name: '$25 Monthly Grocery & Essentials Credit',
      description:
        "Get up to $25 in monthly statement credits on grocery purchases at supermarkets and specialty grocers (including Trader Joe's).",
      period: BenefitPeriod.MONTHLY,
      limit: 25,
      type: BenefitType.CREDIT,
      rewardDescription: '$25 Grocery Credit',
      criteria: {
        merchants: ['trader joe', "trader joe's"],
        highLevelCategories: ['FOOD_AND_DRINK'],
      },
    },
    {
      id: 'plaid_diamond_gas',
      name: '$25 Monthly Gas & Transit Credit',
      description:
        'Earn up to $25 back each month on fuel and transit expenses (including Shell).',
      period: BenefitPeriod.MONTHLY,
      limit: 25,
      type: BenefitType.CREDIT,
      rewardDescription: '$25 Gas Credit',
      criteria: {
        merchants: ['shell'],
        highLevelCategories: ['TRANSPORTATION'],
      },
    },
    {
      id: 'plaid_diamond_cycling',
      name: '$50 Quarterly Cycling & Micromobility Credit',
      description:
        'Earn up to $50 per calendar quarter on bike shop, rental, and micromobility purchases (including Madison Bicycle Shop).',
      period: BenefitPeriod.QUARTERLY,
      limit: 50,
      type: BenefitType.CREDIT,
      rewardDescription: '$50 Cycling Credit',
      criteria: {
        merchants: ['madison bicycle', 'bicycle'],
        highLevelCategories: ['TRANSPORTATION'],
      },
    },
    {
      id: 'plaid_diamond_adventure',
      name: '$150 Semiannual Adventure & Travel Credit',
      description:
        'Earn up to $150 in statement credits every 6 months (Jan–Jun and Jul–Dec) on flights, bike equipment, and outdoor climbing.',
      period: BenefitPeriod.SEMIANNUALLY,
      limit: 150,
      type: BenefitType.CREDIT,
      rewardDescription: '$150 Adventure Credit',
      criteria: {
        merchants: ['united airlines', 'united', 'madison bicycle', 'touchstone climbing', 'touchstone'],
        highLevelCategories: ['TRAVEL', 'TRANSPORTATION', 'PERSONAL_CARE'],
      },
    },
    {
      id: 'plaid_diamond_annual_travel',
      name: '$300 Annual Airline & Travel Credit',
      description:
        'Get up to $300 in automatic statement credits each calendar year for flight and airline incidental purchases.',
      period: BenefitPeriod.YEARLY,
      limit: 300,
      type: BenefitType.CREDIT,
      rewardDescription: '$300 Travel Credit',
      criteria: {
        merchants: ['united airlines', 'united'],
        highLevelCategories: ['TRAVEL'],
      },
    },
    {
      id: 'plaid_diamond_welcome_bonus',
      name: '60,000 Bonus Points Welcome Offer',
      description:
        'Earn 60,000 bonus points after spending $3,000 on purchases in the first 90 days from account opening.',
      period: BenefitPeriod.ONE_TIME,
      limit: 3000,
      timeLimitDays: 90,
      type: BenefitType.SIGNUP_BONUS,
      rewardDescription: '60,000 Bonus Points',
      criteria: {
        excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      },
    },
    {
      id: 'plaid_diamond_spend_threshold',
      name: '$15,000 Annual Diamond Milestone',
      description:
        'Spend $15,000 annually across eligible purchases to unlock Diamond Premier status perks and 25,000 bonus points.',
      period: BenefitPeriod.YEARLY,
      limit: 15000,
      type: BenefitType.SPEND_THRESHOLD,
      rewardDescription: '25,000 Bonus Points',
      criteria: {
        excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      },
    },
  ],
};

/**
 * Additional non-production test cards for validating welcome offer durations and heuristics
 * (e.g. 180-day extended welcome offers and 30-day starter welcome offers).
 */
export const PLAID_WELCOME_TEST_CONFIG: CardConfig = {
  id: 'plaid_welcome_test',
  name: 'Plaid Welcome Rewards Test Card',
  shortName: 'Plaid Welcome Test',
  matchNames: [
    'plaid welcome test',
    'plaid welcome rewards',
    'plaid welcome rewards test card',
  ],
  cardGradient: 'from-violet-500 via-purple-600 to-indigo-800',
  cardNetwork: 'VISA',
  benefits: [
    {
      id: 'plaid_welcome_test_bonus',
      name: '100,000 Points 6-Month Welcome Offer',
      description:
        'Test benefit: earn 100,000 bonus points after spending $5,000 on eligible purchases in the first 180 days from account opening.',
      period: BenefitPeriod.ONE_TIME,
      limit: 5000,
      timeLimitDays: 180,
      type: BenefitType.SIGNUP_BONUS,
      rewardDescription: '100,000 Test Bonus Points',
      criteria: {
        excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      },
    },
  ],
};

export const PLAID_STARTER_TEST_CONFIG: CardConfig = {
  id: 'plaid_starter_test',
  name: 'Plaid Starter Rewards Test Card',
  shortName: 'Plaid Starter Test',
  matchNames: [
    'plaid starter test',
    'plaid starter rewards',
    'plaid starter rewards test card',
  ],
  cardGradient: 'from-emerald-500 via-teal-600 to-cyan-800',
  cardNetwork: 'VISA',
  benefits: [
    {
      id: 'plaid_starter_welcome_bonus',
      name: '$150 Starter Welcome Bonus',
      description:
        'Test benefit: earn a $150 welcome bonus after spending $500 on eligible purchases in the first 30 days from account opening.',
      period: BenefitPeriod.ONE_TIME,
      limit: 500,
      timeLimitDays: 30,
      type: BenefitType.SIGNUP_BONUS,
      rewardDescription: '$150 Starter Bonus Cash Back',
      criteria: {
        excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      },
    },
  ],
};

export const TEST_CARD_CONFIGS: CardConfig[] = [
  PLAID_DIAMOND_TEST_CONFIG,
  PLAID_WELCOME_TEST_CONFIG,
  PLAID_STARTER_TEST_CONFIG,
];

/**
 * Returns true if the current environment is NOT production Vercel.
 * Vercel sets process.env.VERCEL_ENV === "production" for production deployments.
 * Test and sandbox benefits are only included when the environment is not production Vercel.
 */
export function isNotProdVercel(): boolean {
  return process.env.VERCEL_ENV !== 'production';
}

/**
 * Returns prioritized card configs.
 * Automatically appends TEST_CARD_CONFIGS when NOT in production Vercel.
 */
export function getCardConfigs(): CardConfig[] {
  if (isNotProdVercel()) {
    return [...PRODUCTION_CARD_CONFIGS, ...TEST_CARD_CONFIGS];
  }
  return PRODUCTION_CARD_CONFIGS;
}

/**
 * Dynamic prioritized card configurations array.
 * Reflects environment-specific configs (excludes test cards in production Vercel).
 */
export const PRIORITIZED_CARD_CONFIGS: CardConfig[] = new Proxy(PRODUCTION_CARD_CONFIGS, {
  get(target, prop, receiver) {
    const list = getCardConfigs();
    const val = Reflect.get(list, prop, receiver);
    return typeof val === 'function' ? val.bind(list) : val;
  },
});

/**
 * Normalizes an account or card name by:
 * - Converting legal symbols like ℠ to standard alphabet "sm"
 * - Properly spacing attached "SM" (e.g. "UnitedSM" -> "United SM")
 * - Filtering down to standard alphabet characters (a-z, 0-9, and space), removing extra ASCII/Unicode symbols (like ® or ™)
 * - Lowercasing and collapsing whitespace
 */
export function normalizeCardName(str?: string | null): string {
  if (!str) return '';
  return str
    .replace(/℠/g, ' sm ')
    .replace(/™/g, ' tm ')
    .replace(/([a-zA-Z0-9])sm\b/gi, '$1 sm')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Primary mapping from canonical official names to card configuration IDs.
 * Used for fast direct lookup of credit card benefits.
 */
export const OFFICIAL_NAME_TO_CARD_ID_MAP: Record<string, string> = {
  'Prime Visa': 'chase_amazon_prime',
  'United Explorer': 'chase_united_explorer',
  'American Express Gold Card': 'amex_gold',
  'United Quest': 'chase_united_quest',
  'Freedom Unlimited': 'chase_freedom_unlimited',
  'Platinum Card®': 'amex_platinum',
  'Chase Sapphire Reserve': 'chase_sapphire_reserve',
  'Capital One Venture X Rewards': 'capital_one_venture_x',
};

/**
 * Fast lookup map from exact or normalized card/match name and official names to CardConfig.
 * Caches separately for production and non-production environments to respect dynamic VERCEL_ENV checks.
 */
let cachedProdCardConfigMap: Map<string, CardConfig> | null = null;
let cachedNonProdCardConfigMap: Map<string, CardConfig> | null = null;

function buildCardConfigMap(): Map<string, CardConfig> {
  const map = new Map<string, CardConfig>();
  const configs = getCardConfigs();
  const configById = new Map<string, CardConfig>();
  for (const card of configs) {
    configById.set(card.id, card);
  }

  // 1. Map explicit official names directly to card configs
  for (const [officialName, cardId] of Object.entries(OFFICIAL_NAME_TO_CARD_ID_MAP)) {
    const card = configById.get(cardId);
    if (card) {
      map.set(officialName, card);
      map.set(officialName.toLowerCase().trim(), card);
      map.set(normalizeCardName(officialName), card);
    }
  }

  // 2. Map card IDs, names, short names, and matchNames
  for (const card of configs) {
    map.set(card.name, card);
    map.set(card.name.toLowerCase().trim(), card);
    map.set(normalizeCardName(card.name), card);
    map.set(card.id, card);
    if (card.shortName) {
      map.set(card.shortName, card);
      map.set(card.shortName.toLowerCase().trim(), card);
      map.set(normalizeCardName(card.shortName), card);
    }
    for (const matchName of card.matchNames) {
      map.set(matchName, card);
      map.set(matchName.toLowerCase().trim(), card);
      map.set(normalizeCardName(matchName), card);
    }
  }
  return map;
}

export function getCardConfigMap(): Map<string, CardConfig> {
  const isNotProd = isNotProdVercel();
  if (isNotProd) {
    if (!cachedNonProdCardConfigMap) {
      cachedNonProdCardConfigMap = buildCardConfigMap();
    }
    return cachedNonProdCardConfigMap;
  }

  if (!cachedProdCardConfigMap) {
    cachedProdCardConfigMap = buildCardConfigMap();
  }
  return cachedProdCardConfigMap;
}

/**
 * Finds a matching card configuration given account name or official name.
 * Evaluates against both raw and normalized variations, including and excluding "SM".
 */
export function matchCardConfig(name: string, officialName?: string | null): CardConfig | null {
  const rawList = [officialName || '', name || ''].filter((s) => s.trim().length > 0);
  if (rawList.length === 0) return null;

  // Build target variations:
  // 1. Raw lowercased
  // 2. Normalized to standard alphabet (includes "sm" separated)
  // 3. Compact with "sm" attached (e.g. "unitedsm explorer card")
  // 4. Normalized without "sm" (e.g. "united explorer card")
  const targetSet = new Set<string>();

  for (const raw of rawList) {
    const rawLower = raw.toLowerCase().trim();
    targetSet.add(rawLower);

    const norm = normalizeCardName(raw);
    if (norm) {
      targetSet.add(norm);

      // Variation with "sm" removed
      const withoutSm = norm.replace(/\bsm\b/g, ' ').replace(/\s+/g, ' ').trim();
      if (withoutSm) targetSet.add(withoutSm);

      // Variation with attached "sm"
      const compactSm = norm.replace(/(\w+)\s+sm\b/g, '$1sm');
      if (compactSm) targetSet.add(compactSm);
    }
  }

  const targets = Array.from(targetSet);

  // 1. Fast O(1) exact map lookup across candidate target variations
  const configMap = getCardConfigMap();
  for (const target of targets) {
    const directMatch = configMap.get(target);
    if (directMatch) {
      return directMatch;
    }
  }

  // 2. Substring matching fallback across prioritized card configs
  for (const card of getCardConfigs()) {
    for (const matchName of card.matchNames) {
      const lowerMatch = matchName.toLowerCase().trim();
      const normMatch = normalizeCardName(matchName);

      const isMatched = targets.some((target) => {
        if (!target) return false;
        return (
          target.includes(lowerMatch) ||
          (Boolean(normMatch) && target.includes(normMatch))
        );
      });

      if (isMatched) {
        return card;
      }
    }
  }

  return null;
}
