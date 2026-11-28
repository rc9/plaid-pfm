import { describe, it, expect } from 'vitest';
import {
  normalizeCardName,
  matchCardConfig,
  getCardConfigs,
  getCardConfigMap,
  PRIORITIZED_CARD_CONFIGS,
  PRODUCTION_CARD_CONFIGS,
  TEST_CARD_CONFIGS,
} from './config';

describe('Benefits Config - normalizeCardName', () => {
  it('includes SM in standard alphabet and spaces attached SM / ℠', () => {
    expect(normalizeCardName('UnitedSM Explorer Card')).toBe('united sm explorer card');
    expect(normalizeCardName('United QuestSM Card')).toBe('united quest sm card');
    expect(normalizeCardName('United Club℠ Infinite Card')).toBe('united club sm infinite card');
  });

  it('filters down to standard alphabet and removes extra ascii symbols like ® and ™', () => {
    expect(normalizeCardName('Platinum Card®')).toBe('platinum card');
    expect(normalizeCardName('Ultimate Rewards®')).toBe('ultimate rewards');
    expect(normalizeCardName('Chase Sapphire Preferred® Card')).toBe('chase sapphire preferred card');
  });

  it('cleans punctuation, extra spaces, and special symbols', () => {
    expect(normalizeCardName('Prime Visa (Amazon Prime)')).toBe('prime visa amazon prime');
    expect(normalizeCardName('American Express - Gold Card!')).toBe('american express gold card');
  });

  it('handles empty or null inputs', () => {
    expect(normalizeCardName('')).toBe('');
    expect(normalizeCardName(null)).toBe('');
    expect(normalizeCardName(undefined)).toBe('');
  });
});

describe('Benefits Config - matchCardConfig with Plaid account names', () => {
  it('matches UnitedSM Explorer Card correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'UnitedSM Explorer Card');
    expect(card).toBeDefined();
    expect(card!.id).toBe('chase_united_explorer');
    expect(card!.shortName).toBe('United Explorer');
  });

  it('matches United QuestSM Card correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'United QuestSM Card');
    expect(card).toBeDefined();
    expect(card!.id).toBe('chase_united_quest');
    expect(card!.shortName).toBe('United Quest');
  });

  it('matches Platinum Card® correctly', () => {
    const card = matchCardConfig('Platinum Card®', 'Platinum Card®');
    expect(card).toBeDefined();
    expect(card!.id).toBe('amex_platinum');
    expect(card!.shortName).toBe('Amex Platinum');
  });

  it('matches American Express Gold Card correctly', () => {
    const card = matchCardConfig('American Express Gold Card', 'American Express Gold Card');
    expect(card).toBeDefined();
    expect(card!.id).toBe('amex_gold');
    expect(card!.shortName).toBe('Amex Gold');
  });

  it('matches Prime Visa correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'Prime Visa');
    expect(card).toBeDefined();
    expect(card!.id).toBe('chase_amazon_prime');
    expect(card!.shortName).toBe('Prime Visa');
  });

  it('matches Chase Ultimate Rewards® correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'Ultimate Rewards®');
    expect(card).toBeDefined();
    expect(card!.id).toBe('chase_ultimate_rewards');
    expect(card!.shortName).toBe('Ultimate Rewards');
  });

  it('matches Chase Sapphire Preferred correctly', () => {
    const card = matchCardConfig('Chase Sapphire Preferred', 'Chase Sapphire Preferred Visa Signature');
    expect(card).toBeDefined();
    expect(card!.id).toBe('chase_sapphire_preferred');
    expect(card!.shortName).toBe('Sapphire Preferred');
  });

  it('matches Capital One Venture X Rewards correctly', () => {
    const card = matchCardConfig('Capital One Venture X', 'Capital One Venture X Rewards');
    expect(card).toBeDefined();
    expect(card!.id).toBe('capital_one_venture_x');
    expect(card!.shortName).toBe('Venture X');
  });

  it('matches United Club℠ Infinite Card correctly', () => {
    const card1 = matchCardConfig('CREDIT CARD', 'United Club℠ Infinite Card');
    expect(card1).toBeDefined();
    expect(card1!.id).toBe('chase_united_club');
    expect(card1!.shortName).toBe('United Club');

    const card2 = matchCardConfig('CREDIT CARD', 'UnitedSM Club Card');
    expect(card2).toBeDefined();
    expect(card2!.id).toBe('chase_united_club');

    const card3 = matchCardConfig('United Club', null);
    expect(card3).toBeDefined();
    expect(card3!.id).toBe('chase_united_club');
  });

  it('returns null for non-credit and unconfigured accounts', () => {
    expect(matchCardConfig('Spending Account', 'Spending Account')).toBeNull();
    expect(matchCardConfig('Savings Account', 'Savings Account')).toBeNull();
    expect(matchCardConfig('Individual', 'Individual')).toBeNull();
    expect(matchCardConfig('CREDIT CARD', null)).toBeNull();
    expect(matchCardConfig('', '')).toBeNull();
  });

  it('matches all 7 official names directly via map lookup', () => {
    const testCases: Array<{ name: string; officialName: string; expectedId: string; expectedShortName: string }> = [
      { name: 'CREDIT CARD', officialName: 'Prime Visa', expectedId: 'chase_amazon_prime', expectedShortName: 'Prime Visa' },
      { name: 'United Explorer', officialName: 'United Explorer', expectedId: 'chase_united_explorer', expectedShortName: 'United Explorer' },
      { name: 'American Express Gold Card', officialName: 'American Express Gold Card', expectedId: 'amex_gold', expectedShortName: 'Amex Gold' },
      { name: 'United Quest', officialName: 'United Quest', expectedId: 'chase_united_quest', expectedShortName: 'United Quest' },
      { name: 'Freedom Unlimited', officialName: 'Freedom Unlimited', expectedId: 'chase_freedom_unlimited', expectedShortName: 'Freedom Unlimited' },
      { name: 'Platinum Card®', officialName: 'Platinum Card®', expectedId: 'amex_platinum', expectedShortName: 'Amex Platinum' },
      { name: 'Chase Sapphire Reserve', officialName: 'Chase Sapphire Reserve', expectedId: 'chase_sapphire_reserve', expectedShortName: 'Sapphire Reserve' },
    ];

    for (const tc of testCases) {
      const card = matchCardConfig(tc.name, tc.officialName);
      expect(card).toBeDefined();
      expect(card!.id).toBe(tc.expectedId);
      expect(card!.shortName).toBe(tc.expectedShortName);
    }
  });
});

describe('Benefits Config - getCardConfigs & getCardConfigMap', () => {
  it('includes test cards in non-production and excludes them when VERCEL_ENV is production', () => {
    expect(getCardConfigs().some((c) => c.id === 'plaid_diamond')).toBe(true);
    expect(getCardConfigs().some((c) => c.id === 'plaid_welcome_test')).toBe(true);
    expect(getCardConfigs().some((c) => c.id === 'plaid_starter_test')).toBe(true);
    expect(matchCardConfig('Plaid Credit Card', 'Plaid Diamond 12.5% APR Interest Credit Card')?.id).toBe(
      'plaid_diamond'
    );
    expect(matchCardConfig('Plaid Welcome Rewards Test Card', null)?.id).toBe('plaid_welcome_test');
    expect(matchCardConfig('Plaid Starter Rewards Test Card', null)?.id).toBe('plaid_starter_test');
    expect(getCardConfigMap().has('plaid_diamond')).toBe(true);
    expect(getCardConfigMap().has('plaid_welcome_test')).toBe(true);

    const origEnv = process.env.VERCEL_ENV;
    try {
      process.env.VERCEL_ENV = 'production';
      expect(getCardConfigs().some((c) => c.id === 'plaid_diamond')).toBe(false);
      expect(getCardConfigs().some((c) => c.id === 'plaid_welcome_test')).toBe(false);
      expect(getCardConfigs().some((c) => c.id === 'plaid_starter_test')).toBe(false);
      expect(PRIORITIZED_CARD_CONFIGS.some((c) => c.id === 'plaid_diamond')).toBe(false);
      expect(matchCardConfig('Plaid Credit Card', 'Plaid Diamond 12.5% APR Interest Credit Card')).toBeNull();
      expect(matchCardConfig('Plaid Welcome Rewards Test Card', null)).toBeNull();
      expect(getCardConfigMap().has('plaid_diamond')).toBe(false);
    } finally {
      process.env.VERCEL_ENV = origEnv;
    }
  });
});

describe('Benefits Config - Structural Invariants', () => {
  it('ensures all production and test cards and benefits have unique IDs and valid fields', () => {
    const cardIds = new Set<string>();
    const benefitIds = new Set<string>();

    for (const card of [...PRODUCTION_CARD_CONFIGS, ...TEST_CARD_CONFIGS]) {
      expect(card.id).toMatch(/^[a-z0-9_]+$/);
      expect(cardIds.has(card.id)).toBe(false);
      cardIds.add(card.id);

      expect(card.matchNames.length).toBeGreaterThan(0);
      for (const m of card.matchNames) {
        expect(m).toBe(m.toLowerCase());
      }

      for (const benefit of card.benefits) {
        expect(benefit.id).toMatch(/^[a-z0-9_]+$/);
        expect(benefitIds.has(benefit.id)).toBe(false);
        benefitIds.add(benefit.id);
        expect(benefit.limit).toBeGreaterThan(0);
      }
    }
  });
});
