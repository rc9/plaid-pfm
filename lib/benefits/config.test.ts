import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCardName,
  matchCardConfig,
  PRIORITIZED_CARD_CONFIGS,
} from './config';
import { transactionMatchesCriteria } from './evaluator';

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

  await t.test('matches United Club℠ Infinite Card correctly', () => {
    const card1 = matchCardConfig('CREDIT CARD', 'United Club℠ Infinite Card');
    assert.ok(card1);
    assert.equal(card1.id, 'chase_united_club');
    assert.equal(card1.shortName, 'United Club');

    const card2 = matchCardConfig('CREDIT CARD', 'UnitedSM Club Card');
    assert.ok(card2);
    assert.equal(card2.id, 'chase_united_club');

    const card3 = matchCardConfig('United Club', null);
    assert.ok(card3);
    assert.equal(card3.id, 'chase_united_club');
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
  await t.test('amex_gold includes 2024 refresh credits (Resy, Dunkin, updated dining partners with Wonder)', () => {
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
    assert.ok(dining.criteria.merchants?.includes('wonder'));
  });

  await t.test('amex_platinum includes updated credits (Hotel $300 semiannual, Resy, Lululemon, Equinox, CLEAR+, entertainment)', () => {
    const plat = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_platinum');
    assert.ok(plat);

    const hotel = plat.benefits.find((b) => b.id === 'amex_plat_hotel');
    assert.ok(hotel);
    assert.equal(hotel.limit, 300);
    assert.equal(hotel.period, 'semiannually');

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

    const equinox = plat.benefits.find((b) => b.id === 'amex_plat_equinox');
    assert.ok(equinox);
    assert.equal(equinox.limit, 300);
    assert.equal(equinox.period, 'yearly');
  });

  await t.test('chase_united_club includes 2025/2026 refresh credits (hotels, rideshare, instacart, rental, jsx, award discount, pqp, welcome)', () => {
    const club = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_club');
    assert.ok(club);

    const hotel = club.benefits.find((b) => b.id === 'club_hotel_credit');
    assert.ok(hotel);
    assert.equal(hotel.limit, 200);
    assert.equal(hotel.period, 'yearly');

    const rideshare = club.benefits.find((b) => b.id === 'club_rideshare');
    assert.ok(rideshare);
    assert.equal(rideshare.limit, 12);
    assert.equal(rideshare.period, 'monthly');
    assert.deepEqual(rideshare.criteria?.merchants, ['uber', 'lyft', 'waymo']);

    const instacart = club.benefits.find((b) => b.id === 'club_instacart');
    assert.ok(instacart);
    assert.equal(instacart.limit, 20);
    assert.equal(instacart.period, 'monthly');

    const rental = club.benefits.find((b) => b.id === 'club_car_rental');
    assert.ok(rental);
    assert.equal(rental.limit, 100);

    const jsx = club.benefits.find((b) => b.id === 'club_jsx_flights');
    assert.ok(jsx);
    assert.equal(jsx.limit, 200);

    const awardDiscount = club.benefits.find((b) => b.id === 'club_award_discount');
    assert.ok(awardDiscount);
    assert.equal(awardDiscount.limit, 20000);
    assert.equal(awardDiscount.type, 'spend_threshold');

    const pqp = club.benefits.find((b) => b.id === 'club_pqp_bonus');
    assert.ok(pqp);
    assert.equal(pqp.type, 'spend_threshold');

    const welcome = club.benefits.find((b) => b.id === 'club_welcome');
    assert.ok(welcome);
    assert.equal(welcome.limit, 5000);
    assert.equal(welcome.type, 'signup_bonus');
  });

  await t.test('chase_united_quest includes refreshed credits (rideshare, hotels, rental, instacart, jsx)', () => {
    const quest = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_quest');
    assert.ok(quest);

    const rideshare = quest.benefits.find((b) => b.id === 'quest_rideshare');
    assert.ok(rideshare);
    assert.equal(rideshare.limit, 8);
    assert.equal(rideshare.period, 'monthly');
    assert.deepEqual(rideshare.criteria?.merchants, ['uber', 'lyft', 'waymo']);

    const hotel = quest.benefits.find((b) => b.id === 'quest_hotels');
    assert.ok(hotel);
    assert.equal(hotel.limit, 150);

    const rental = quest.benefits.find((b) => b.id === 'quest_car_rental');
    assert.ok(rental);
    assert.equal(rental.limit, 80);

    const instacart = quest.benefits.find((b) => b.id === 'quest_instacart');
    assert.ok(instacart);
    assert.equal(instacart.limit, 15);
    assert.equal(instacart.period, 'monthly');

    const jsx = quest.benefits.find((b) => b.id === 'quest_jsx_flights');
    assert.ok(jsx);
    assert.equal(jsx.limit, 150);
  });

  await t.test('chase_united_explorer includes full partner suite (travel spend, hotels, rideshare, rental, instacart, jsx)', () => {
    const explorer = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_explorer');
    assert.ok(explorer);

    const travelSpend = explorer.benefits.find((b) => b.id === 'explorer_travel_spend');
    assert.ok(travelSpend);
    assert.equal(travelSpend.limit, 10000);

    const hotel = explorer.benefits.find((b) => b.id === 'explorer_hotel_credit');
    assert.ok(hotel);
    assert.equal(hotel.limit, 100);

    const rideshare = explorer.benefits.find((b) => b.id === 'explorer_rideshare');
    assert.ok(rideshare);
    assert.equal(rideshare.limit, 5);
    assert.equal(rideshare.period, 'monthly');
    assert.deepEqual(rideshare.criteria?.merchants, ['uber', 'lyft', 'waymo']);

    const rental = explorer.benefits.find((b) => b.id === 'explorer_car_rental');
    assert.ok(rental);
    assert.equal(rental.limit, 50);

    const instacart = explorer.benefits.find((b) => b.id === 'explorer_instacart');
    assert.ok(instacart);
    assert.equal(instacart.limit, 10);
    assert.equal(instacart.period, 'monthly');

    const jsx = explorer.benefits.find((b) => b.id === 'explorer_jsx_flights');
    assert.ok(jsx);
    assert.equal(jsx.limit, 100);
  });

  await t.test('chase_sapphire_reserve includes comprehensive credits (travel, The Edit, select hotels, dining, StubHub, Lyft, DoorDash split, Global Entry)', () => {
    const csr = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_sapphire_reserve');
    assert.ok(csr);

    const travelCredit = csr.benefits.find((b) => b.id === 'csr_travel_credit');
    assert.ok(travelCredit);
    assert.equal(travelCredit.limit, 300);

    const theEdit = csr.benefits.find((b) => b.id === 'csr_the_edit');
    assert.ok(theEdit);
    assert.equal(theEdit.limit, 500);
    assert.equal(theEdit.period, 'yearly');

    const selectHotels = csr.benefits.find((b) => b.id === 'csr_select_hotels');
    assert.ok(selectHotels);
    assert.equal(selectHotels.limit, 250);

    const dining = csr.benefits.find((b) => b.id === 'csr_dining_credit');
    assert.ok(dining);
    assert.equal(dining.limit, 150);
    assert.equal(dining.period, 'semiannually');

    const stubhub = csr.benefits.find((b) => b.id === 'csr_stubhub');
    assert.ok(stubhub);
    assert.equal(stubhub.limit, 150);
    assert.equal(stubhub.period, 'semiannually');

    const lyft = csr.benefits.find((b) => b.id === 'csr_lyft');
    assert.ok(lyft);
    assert.equal(lyft.limit, 10);
    assert.equal(lyft.period, 'monthly');

    const foodCredit = csr.benefits.find((b) => b.id === 'csr_doordash_food');
    assert.ok(foodCredit);
    assert.equal(foodCredit.limit, 15);
    assert.equal(foodCredit.period, 'monthly');
    assert.ok(foodCredit.criteria.highLevelCategories?.includes('FOOD_AND_DRINK'));

    const groceryCredit = csr.benefits.find((b) => b.id === 'csr_doordash_grocery');
    assert.ok(groceryCredit);
    assert.equal(groceryCredit.limit, 20);
    assert.equal(groceryCredit.period, 'monthly');
    assert.equal(groceryCredit.rewardDescription, '$20 DoorDash Grocery Credit (2x$10)');

    const globalEntry = csr.benefits.find((b) => b.id === 'csr_global_entry');
    assert.ok(globalEntry);
    assert.equal(globalEntry.limit, 120);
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

  await t.test('rideshare benefits match Waymo transactions for Explorer and Club', () => {
    const explorer = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_explorer');
    const club = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_club');
    assert.ok(explorer);
    assert.ok(club);

    const explorerRideshare = explorer.benefits.find((b) => b.id === 'explorer_rideshare');
    const clubRideshare = club.benefits.find((b) => b.id === 'club_rideshare');
    assert.ok(explorerRideshare);
    assert.ok(clubRideshare);

    const waymoTx = {
      name: 'WAYMO TRIP SAN FRANCISCO',
      merchantName: 'Waymo',
      category: 'Travel',
      categoryDetailed: 'TRAVEL_TAXI',
    };

    assert.equal(transactionMatchesCriteria(waymoTx, explorerRideshare.criteria), true);
    assert.equal(transactionMatchesCriteria(waymoTx, clubRideshare.criteria), true);
  });

  await t.test('Plaid Diamond test card matches local Docker test accounts and respects Vercel prod gating', () => {
    // 1. Matches when not in production Vercel
    const matched = matchCardConfig('Plaid Credit Card', 'Plaid Diamond 12.5% APR Interest Credit Card');
    assert.ok(matched, 'Plaid Diamond test card matched in non-prod');
    assert.equal(matched.id, 'plaid_diamond');
    assert.equal(matched.name, 'Plaid Diamond Credit Card');
    assert.equal(matched.benefits.length, 5);

    // 2. Benefits criteria matching
    const fitness = matched.benefits.find((b) => b.id === 'plaid_diamond_fitness');
    assert.ok(fitness);
    assert.equal(
      transactionMatchesCriteria(
        { name: 'Touchstone Climbing', merchantName: 'Touchstone Climbing', category: 'PERSONAL_CARE' },
        fitness.criteria
      ),
      true
    );

    const flight = matched.benefits.find((b) => b.id === 'plaid_diamond_flights');
    assert.ok(flight);
    assert.equal(
      transactionMatchesCriteria(
        { name: 'United Airlines', merchantName: 'United Airlines', category: 'TRAVEL' },
        flight.criteria
      ),
      true
    );

    const dining = matched.benefits.find((b) => b.id === 'plaid_diamond_dining');
    assert.ok(dining);
    assert.equal(
      transactionMatchesCriteria(
        { name: 'KFC', merchantName: 'KFC', category: 'FOOD_AND_DRINK' },
        dining.criteria
      ),
      true
    );

    const cycling = matched.benefits.find((b) => b.id === 'plaid_diamond_cycling');
    assert.ok(cycling);
    assert.equal(
      transactionMatchesCriteria(
        { name: 'Madison Bicycle Shop', merchantName: 'Madison Bicycle Center', category: 'TRANSPORTATION' },
        cycling.criteria
      ),
      true
    );

    // 3. Excluded when VERCEL_ENV is 'production'
    const origEnv = process.env.VERCEL_ENV;
    try {
      process.env.VERCEL_ENV = 'production';
      const prodMatched = matchCardConfig('Plaid Credit Card', 'Plaid Diamond 12.5% APR Interest Credit Card');
      assert.equal(prodMatched, null, 'Test card must not match in production Vercel');
      assert.equal(
        PRIORITIZED_CARD_CONFIGS.some((c) => c.id === 'plaid_diamond'),
        false,
        'Test card must not be present in PRIORITIZED_CARD_CONFIGS in production Vercel'
      );
    } finally {
      process.env.VERCEL_ENV = origEnv;
    }
  });
});

