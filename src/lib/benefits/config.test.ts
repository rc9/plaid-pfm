import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCardName,
  matchCardConfig,
  PRIORITIZED_CARD_CONFIGS,
} from './config';

test('Benefits Config - normalizeCardName', async (t) => {
  await t.test('includes SM in standard alphabet and spaces attached SM / ℠', () => {
    assert.equal(normalizeCardName('UnitedSM Explorer Card'), 'united sm explorer card');
    assert.equal(normalizeCardName('United QuestSM Card'), 'united quest sm card');
    assert.equal(normalizeCardName('United Club℠ Infinite Card'), 'united club sm infinite card');
  });

  await t.test('filters down to standard alphabet and removes extra ascii symbols like ® and ™', () => {
    assert.equal(normalizeCardName('Platinum Card®'), 'platinum card');
    assert.equal(normalizeCardName('Ultimate Rewards®'), 'ultimate rewards');
    assert.equal(normalizeCardName('Chase Sapphire Preferred® Card'), 'chase sapphire preferred card');
  });

  await t.test('cleans punctuation, extra spaces, and special symbols', () => {
    assert.equal(normalizeCardName('Prime Visa (Amazon Prime)'), 'prime visa amazon prime');
    assert.equal(normalizeCardName('American Express - Gold Card!'), 'american express gold card');
  });

  await t.test('handles empty or null inputs', () => {
    assert.equal(normalizeCardName(''), '');
    assert.equal(normalizeCardName(null), '');
    assert.equal(normalizeCardName(undefined), '');
  });
});

test('Benefits Config - matchCardConfig with Plaid account names', async (t) => {
  await t.test('matches UnitedSM Explorer Card correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'UnitedSM Explorer Card');
    assert.ok(card);
    assert.equal(card.id, 'chase_united_explorer');
    assert.equal(card.shortName, 'United Explorer');
  });

  await t.test('matches United QuestSM Card correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'United QuestSM Card');
    assert.ok(card);
    assert.equal(card.id, 'chase_united_quest');
    assert.equal(card.shortName, 'United Quest');
  });

  await t.test('matches Platinum Card® correctly', () => {
    const card = matchCardConfig('Platinum Card®', 'Platinum Card®');
    assert.ok(card);
    assert.equal(card.id, 'amex_platinum');
    assert.equal(card.shortName, 'Amex Platinum');
  });

  await t.test('matches American Express Gold Card correctly', () => {
    const card = matchCardConfig('American Express Gold Card', 'American Express Gold Card');
    assert.ok(card);
    assert.equal(card.id, 'amex_gold');
    assert.equal(card.shortName, 'Amex Gold');
  });

  await t.test('matches Prime Visa correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'Prime Visa');
    assert.ok(card);
    assert.equal(card.id, 'chase_amazon_prime');
    assert.equal(card.shortName, 'Prime Visa');
  });

  await t.test('matches Chase Ultimate Rewards® correctly', () => {
    const card = matchCardConfig('CREDIT CARD', 'Ultimate Rewards®');
    assert.ok(card);
    assert.equal(card.id, 'chase_ultimate_rewards');
    assert.equal(card.shortName, 'Ultimate Rewards');
  });

  await t.test('matches Chase Sapphire Preferred correctly', () => {
    const card = matchCardConfig('Chase Sapphire Preferred', 'Chase Sapphire Preferred Visa Signature');
    assert.ok(card);
    assert.equal(card.id, 'chase_sapphire_preferred');
    assert.equal(card.shortName, 'Sapphire Preferred');
  });

  await t.test('matches Capital One Venture X Rewards correctly', () => {
    const card = matchCardConfig('Capital One Venture X', 'Capital One Venture X Rewards');
    assert.ok(card);
    assert.equal(card.id, 'capital_one_venture_x');
    assert.equal(card.shortName, 'Venture X');
  });

  await t.test('returns null for non-credit and unconfigured accounts', () => {
    assert.equal(matchCardConfig('Spending Account', 'Spending Account'), null);
    assert.equal(matchCardConfig('Savings Account', 'Savings Account'), null);
    assert.equal(matchCardConfig('Individual', 'Individual'), null);
    assert.equal(matchCardConfig('CREDIT CARD', null), null);
    assert.equal(matchCardConfig('', ''), null);
  });
});

test('Benefits Config - Newer Creditor Data & Benefits Rules', async (t) => {
  await t.test('amex_gold includes 2024 refresh credits (Resy, Dunkin, updated dining partners)', () => {
    const amexGold = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_gold');
    assert.ok(amexGold);

    const resy = amexGold.benefits.find((b) => b.id === 'amex_gold_resy');
    assert.ok(resy);
    assert.equal(resy.period, 'semiannually');
    assert.equal(resy.limit, 50);

    const dunkin = amexGold.benefits.find((b) => b.id === 'amex_gold_dunkin');
    assert.ok(dunkin);
    assert.equal(dunkin.period, 'monthly');
    assert.equal(dunkin.limit, 7);

    const dining = amexGold.benefits.find((b) => b.id === 'amex_gold_dining');
    assert.ok(dining);
    assert.ok(dining.criteria.merchants?.includes('five guys'));
    assert.ok(dining.criteria.merchants?.includes('buffalo wild wings'));
  });

  await t.test('amex_platinum includes updated credits (Resy, lululemon, CLEAR+, entertainment)', () => {
    const plat = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_platinum');
    assert.ok(plat);

    const entertainment = plat.benefits.find((b) => b.id === 'amex_plat_digital_entertainment');
    assert.ok(entertainment);
    assert.equal(entertainment.limit, 25);

    const clear = plat.benefits.find((b) => b.id === 'amex_plat_clear');
    assert.ok(clear);
    assert.equal(clear.limit, 219);

    const lulu = plat.benefits.find((b) => b.id === 'amex_plat_lululemon');
    assert.ok(lulu);
    assert.equal(lulu.limit, 75);
    assert.equal(lulu.period, 'quarterly');

    const resy = plat.benefits.find((b) => b.id === 'amex_plat_resy');
    assert.ok(resy);
    assert.equal(resy.limit, 100);
    assert.equal(resy.period, 'quarterly');
  });

  await t.test('chase_united_quest includes 2025 refresh credits (Travel credit $200, rideshare, hotels, rental)', () => {
    const quest = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_quest');
    assert.ok(quest);

    const flightCredit = quest.benefits.find((b) => b.id === 'quest_flight_credit');
    assert.ok(flightCredit);
    assert.equal(flightCredit.limit, 200);

    const rideshare = quest.benefits.find((b) => b.id === 'quest_rideshare');
    assert.ok(rideshare);
    assert.equal(rideshare.limit, 8);
    assert.equal(rideshare.period, 'monthly');

    const hotel = quest.benefits.find((b) => b.id === 'quest_hotels');
    assert.ok(hotel);
    assert.equal(hotel.limit, 150);

    const rental = quest.benefits.find((b) => b.id === 'quest_car_rental');
    assert.ok(rental);
    assert.equal(rental.limit, 80);
  });

  await t.test('chase_united_explorer includes rideshare benefit', () => {
    const explorer = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_explorer');
    assert.ok(explorer);

    const rideshare = explorer.benefits.find((b) => b.id === 'explorer_rideshare');
    assert.ok(rideshare);
    assert.equal(rideshare.limit, 5);
    assert.equal(rideshare.period, 'monthly');
  });

  await t.test('chase_ultimate_rewards provides comprehensive Ultimate Rewards tracking', () => {
    const ur = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_ultimate_rewards');
    assert.ok(ur);

    const travelCredit = ur.benefits.find((b) => b.id === 'ur_travel_credit');
    assert.ok(travelCredit);
    assert.equal(travelCredit.limit, 50);

    const doordash = ur.benefits.find((b) => b.id === 'ur_doordash');
    assert.ok(doordash);
    assert.equal(doordash.limit, 5);
  });
});
