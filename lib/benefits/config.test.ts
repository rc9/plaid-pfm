import { describe, it, expect } from 'vitest';
import {
  normalizeCardName,
  matchCardConfig,
  PRIORITIZED_CARD_CONFIGS,
  PRODUCTION_CARD_CONFIGS,
} from './config';
import { transactionMatchesCriteria } from './evaluator';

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

describe('Benefits Config - Newer Creditor Data & Benefits Rules', () => {
  it('amex_gold includes 2024 refresh credits (Resy, Dunkin, updated dining partners with Wonder)', () => {
    const amexGold = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_gold');
    expect(amexGold).toBeDefined();

    const resy = amexGold!.benefits.find((b) => b.id === 'amex_gold_resy');
    expect(resy).toBeDefined();
    expect(resy!.period).toBe('semiannually');
    expect(resy!.limit).toBe(50);

    const dunkin = amexGold!.benefits.find((b) => b.id === 'amex_gold_dunkin');
    expect(dunkin).toBeDefined();
    expect(dunkin!.period).toBe('monthly');
    expect(dunkin!.limit).toBe(7);

    const dining = amexGold!.benefits.find((b) => b.id === 'amex_gold_dining');
    expect(dining).toBeDefined();
    expect(dining!.criteria.merchants?.includes('five guys')).toBe(true);
    expect(dining!.criteria.merchants?.includes('buffalo wild wings')).toBe(true);
    expect(dining!.criteria.merchants?.includes('wonder')).toBe(true);
  });

  it('amex_platinum includes updated credits (Hotel $300 semiannual, Resy, Lululemon, Equinox, CLEAR+, entertainment)', () => {
    const plat = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_platinum');
    expect(plat).toBeDefined();

    const hotel = plat!.benefits.find((b) => b.id === 'amex_plat_hotel');
    expect(hotel).toBeDefined();
    expect(hotel!.limit).toBe(300);
    expect(hotel!.period).toBe('semiannually');

    const entertainment = plat!.benefits.find((b) => b.id === 'amex_plat_digital_entertainment');
    expect(entertainment).toBeDefined();
    expect(entertainment!.limit).toBe(25);

    const clear = plat!.benefits.find((b) => b.id === 'amex_plat_clear');
    expect(clear).toBeDefined();
    expect(clear!.limit).toBe(219);

    const lulu = plat!.benefits.find((b) => b.id === 'amex_plat_lululemon');
    expect(lulu).toBeDefined();
    expect(lulu!.limit).toBe(75);
    expect(lulu!.period).toBe('quarterly');

    const resy = plat!.benefits.find((b) => b.id === 'amex_plat_resy');
    expect(resy).toBeDefined();
    expect(resy!.limit).toBe(100);
    expect(resy!.period).toBe('quarterly');

    const equinox = plat!.benefits.find((b) => b.id === 'amex_plat_equinox');
    expect(equinox).toBeDefined();
    expect(equinox!.limit).toBe(300);
    expect(equinox!.period).toBe('yearly');
  });

  it('chase_united_club includes 2025/2026 refresh credits (hotels, rideshare, instacart, rental, jsx, award discount, pqp, welcome)', () => {
    const club = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_club');
    expect(club).toBeDefined();

    const hotel = club!.benefits.find((b) => b.id === 'club_hotel_credit');
    expect(hotel).toBeDefined();
    expect(hotel!.limit).toBe(200);
    expect(hotel!.period).toBe('yearly');

    const rideshare = club!.benefits.find((b) => b.id === 'club_rideshare');
    expect(rideshare).toBeDefined();
    expect(rideshare!.limit).toBe(12);
    expect(rideshare!.period).toBe('monthly');
    expect(rideshare!.criteria?.merchants).toEqual(['uber', 'lyft', 'waymo']);

    const instacart = club!.benefits.find((b) => b.id === 'club_instacart');
    expect(instacart).toBeDefined();
    expect(instacart!.limit).toBe(20);
    expect(instacart!.period).toBe('monthly');

    const rental = club!.benefits.find((b) => b.id === 'club_car_rental');
    expect(rental).toBeDefined();
    expect(rental!.limit).toBe(100);

    const jsx = club!.benefits.find((b) => b.id === 'club_jsx_flights');
    expect(jsx).toBeDefined();
    expect(jsx!.limit).toBe(200);

    const awardDiscount = club!.benefits.find((b) => b.id === 'club_award_discount');
    expect(awardDiscount).toBeDefined();
    expect(awardDiscount!.limit).toBe(20000);
    expect(awardDiscount!.type).toBe('spend_threshold');

    const pqp = club!.benefits.find((b) => b.id === 'club_pqp_bonus');
    expect(pqp).toBeDefined();
    expect(pqp!.type).toBe('spend_threshold');

    const welcome = club!.benefits.find((b) => b.id === 'club_welcome');
    expect(welcome).toBeDefined();
    expect(welcome!.limit).toBe(5000);
    expect(welcome!.type).toBe('signup_bonus');
  });

  it('chase_united_quest includes refreshed credits (rideshare, hotels, rental, instacart, jsx)', () => {
    const quest = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_quest');
    expect(quest).toBeDefined();

    const rideshare = quest!.benefits.find((b) => b.id === 'quest_rideshare');
    expect(rideshare).toBeDefined();
    expect(rideshare!.limit).toBe(8);
    expect(rideshare!.period).toBe('monthly');
    expect(rideshare!.criteria?.merchants).toEqual(['uber', 'lyft', 'waymo']);

    const hotel = quest!.benefits.find((b) => b.id === 'quest_hotels');
    expect(hotel).toBeDefined();
    expect(hotel!.limit).toBe(150);

    const rental = quest!.benefits.find((b) => b.id === 'quest_car_rental');
    expect(rental).toBeDefined();
    expect(rental!.limit).toBe(80);

    const instacart = quest!.benefits.find((b) => b.id === 'quest_instacart');
    expect(instacart).toBeDefined();
    expect(instacart!.limit).toBe(15);
    expect(instacart!.period).toBe('monthly');

    const jsx = quest!.benefits.find((b) => b.id === 'quest_jsx_flights');
    expect(jsx).toBeDefined();
    expect(jsx!.limit).toBe(150);
  });

  it('chase_united_explorer includes full partner suite (travel spend, hotels, rideshare, rental, instacart, jsx)', () => {
    const explorer = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_explorer');
    expect(explorer).toBeDefined();

    const travelSpend = explorer!.benefits.find((b) => b.id === 'explorer_travel_spend');
    expect(travelSpend).toBeDefined();
    expect(travelSpend!.limit).toBe(10000);

    const hotel = explorer!.benefits.find((b) => b.id === 'explorer_hotel_credit');
    expect(hotel).toBeDefined();
    expect(hotel!.limit).toBe(100);

    const rideshare = explorer!.benefits.find((b) => b.id === 'explorer_rideshare');
    expect(rideshare).toBeDefined();
    expect(rideshare!.limit).toBe(5);
    expect(rideshare!.period).toBe('monthly');
    expect(rideshare!.criteria?.merchants).toEqual(['uber', 'lyft', 'waymo']);

    const rental = explorer!.benefits.find((b) => b.id === 'explorer_car_rental');
    expect(rental).toBeDefined();
    expect(rental!.limit).toBe(50);

    const instacart = explorer!.benefits.find((b) => b.id === 'explorer_instacart');
    expect(instacart).toBeDefined();
    expect(instacart!.limit).toBe(10);
    expect(instacart!.period).toBe('monthly');

    const jsx = explorer!.benefits.find((b) => b.id === 'explorer_jsx_flights');
    expect(jsx).toBeDefined();
    expect(jsx!.limit).toBe(100);
  });

  it('chase_sapphire_reserve includes comprehensive credits (travel, The Edit, select hotels, dining, StubHub, Lyft, DoorDash split, Global Entry)', () => {
    const csr = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_sapphire_reserve');
    expect(csr).toBeDefined();

    const travelCredit = csr!.benefits.find((b) => b.id === 'csr_travel_credit');
    expect(travelCredit).toBeDefined();
    expect(travelCredit!.limit).toBe(300);

    const theEdit = csr!.benefits.find((b) => b.id === 'csr_the_edit');
    expect(theEdit).toBeDefined();
    expect(theEdit!.limit).toBe(500);
    expect(theEdit!.period).toBe('yearly');

    const selectHotels = csr!.benefits.find((b) => b.id === 'csr_select_hotels');
    expect(selectHotels).toBeDefined();
    expect(selectHotels!.limit).toBe(250);

    const dining = csr!.benefits.find((b) => b.id === 'csr_dining_credit');
    expect(dining).toBeDefined();
    expect(dining!.limit).toBe(150);
    expect(dining!.period).toBe('semiannually');

    const stubhub = csr!.benefits.find((b) => b.id === 'csr_stubhub');
    expect(stubhub).toBeDefined();
    expect(stubhub!.limit).toBe(150);
    expect(stubhub!.period).toBe('semiannually');

    const lyft = csr!.benefits.find((b) => b.id === 'csr_lyft');
    expect(lyft).toBeDefined();
    expect(lyft!.limit).toBe(10);
    expect(lyft!.period).toBe('monthly');

    const foodCredit = csr!.benefits.find((b) => b.id === 'csr_doordash_food');
    expect(foodCredit).toBeDefined();
    expect(foodCredit!.limit).toBe(15);
    expect(foodCredit!.period).toBe('monthly');
    expect(foodCredit!.creditType).toBe('purchase');
    expect(foodCredit!.criteria.highLevelCategories?.includes('FOOD_AND_DRINK')).toBe(true);

    const groceryCredit = csr!.benefits.find((b) => b.id === 'csr_doordash_grocery');
    expect(groceryCredit).toBeDefined();
    expect(groceryCredit!.limit).toBe(20);
    expect(groceryCredit!.period).toBe('monthly');
    expect(groceryCredit!.creditType).toBe('purchase');
    expect(groceryCredit!.rewardDescription).toBe('$20 DoorDash Grocery Credit (2x$10)');
    expect(groceryCredit!.criteria.requireDoorDashContextWhenNonFood).toBe(true);

    const globalEntry = csr!.benefits.find((b) => b.id === 'csr_global_entry');
    expect(globalEntry).toBeDefined();
    expect(globalEntry!.limit).toBe(120);
  });

  it('chase_ultimate_rewards provides comprehensive Ultimate Rewards tracking', () => {
    const ur = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_ultimate_rewards');
    expect(ur).toBeDefined();

    const travelCredit = ur!.benefits.find((b) => b.id === 'ur_travel_credit');
    expect(travelCredit).toBeDefined();
    expect(travelCredit!.limit).toBe(50);

    const doordash = ur!.benefits.find((b) => b.id === 'ur_doordash');
    expect(doordash).toBeDefined();
    expect(doordash!.limit).toBe(5);
    expect(doordash!.creditType).toBe('purchase');
  });

  it('chase_sapphire_reserve DoorDash grocery requires DoorDash context when category is not food & drink', () => {
    const csr = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_sapphire_reserve');
    const groceryCredit = csr!.benefits.find((b) => b.id === 'csr_doordash_grocery');
    expect(groceryCredit).toBeDefined();

    // 1. Walgreens via DoorDash with MEDICAL category -> matches
    const doordashWalgreens = {
      name: 'DoorDash*Walgreens',
      merchantName: 'Walgreens',
      category: 'MEDICAL',
      categoryDetailed: 'MEDICAL_PHARMACIES_AND_SUPPLEMENTS',
    };
    expect(transactionMatchesCriteria(doordashWalgreens, groceryCredit!.criteria)).toBe(true);

    // 2. Direct Walgreens in-store with MEDICAL category without DoorDash context -> does NOT match
    const inStoreWalgreens = {
      name: 'Walgreens Store #1234',
      merchantName: 'Walgreens',
      category: 'MEDICAL',
      categoryDetailed: 'MEDICAL_PHARMACIES_AND_SUPPLEMENTS',
    };
    expect(transactionMatchesCriteria(inStoreWalgreens, groceryCredit!.criteria)).toBe(false);

    // 3. DoorDash order with FOOD_AND_DRINK category -> matches
    const doordashFood = {
      name: 'DoorDash*Chipotle',
      merchantName: 'Chipotle',
      category: 'FOOD_AND_DRINK',
    };
    expect(transactionMatchesCriteria(doordashFood, groceryCredit!.criteria)).toBe(true);
  });

  it('amex uber stipends are classified as purchase credits', () => {
    const gold = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_gold');
    const goldUber = gold!.benefits.find((b) => b.id === 'amex_gold_uber');
    expect(goldUber).toBeDefined();
    expect(goldUber!.limit).toBe(10);
    expect(goldUber!.creditType).toBe('purchase');

    const plat = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'amex_platinum');
    const platUber = plat!.benefits.find((b) => b.id === 'amex_plat_uber');
    expect(platUber).toBeDefined();
    expect(platUber!.limit).toBe(15);
    expect(platUber!.creditType).toBe('purchase');
  });

  it('rideshare benefits match Waymo transactions for Explorer and Club', () => {
    const explorer = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_explorer');
    const club = PRIORITIZED_CARD_CONFIGS.find((c) => c.id === 'chase_united_club');
    expect(explorer).toBeDefined();
    expect(club).toBeDefined();

    const explorerRideshare = explorer!.benefits.find((b) => b.id === 'explorer_rideshare');
    const clubRideshare = club!.benefits.find((b) => b.id === 'club_rideshare');
    expect(explorerRideshare).toBeDefined();
    expect(clubRideshare).toBeDefined();

    const waymoTx = {
      name: 'WAYMO TRIP SAN FRANCISCO',
      merchantName: 'Waymo',
      category: 'Travel',
      categoryDetailed: 'TRAVEL_TAXI',
    };

    expect(transactionMatchesCriteria(waymoTx, explorerRideshare!.criteria)).toBe(true);
    expect(transactionMatchesCriteria(waymoTx, clubRideshare!.criteria)).toBe(true);
  });

  it('Plaid Diamond test card matches local Docker test accounts and respects Vercel prod gating', () => {
    // 1. Matches when not in production Vercel
    const matched = matchCardConfig('Plaid Credit Card', 'Plaid Diamond 12.5% APR Interest Credit Card');
    expect(matched).toBeDefined();
    expect(matched!.id).toBe('plaid_diamond');
    expect(matched!.name).toBe('Plaid Diamond Credit Card');
    expect(matched!.benefits.length).toBe(12);

    // 2. Benefits criteria matching for Docker test account transactions
    const fitness = matched!.benefits.find((b) => b.id === 'plaid_diamond_fitness');
    expect(fitness).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'Touchstone Climbing', merchantName: 'Touchstone Climbing', category: 'PERSONAL_CARE' },
        fitness!.criteria
      )
    ).toBe(true);

    const flight = matched!.benefits.find((b) => b.id === 'plaid_diamond_flights');
    expect(flight).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'United Airlines', merchantName: 'United Airlines', category: 'TRAVEL' },
        flight!.criteria
      )
    ).toBe(true);

    const dining = matched!.benefits.find((b) => b.id === 'plaid_diamond_dining');
    expect(dining).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'KFC', merchantName: 'KFC', category: 'FOOD_AND_DRINK' },
        dining!.criteria
      )
    ).toBe(true);

    const techUtility = matched!.benefits.find((b) => b.id === 'plaid_diamond_tech_utility');
    expect(techUtility).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'Tectra Inc', merchantName: 'Tectra Inc', category: 'RENT_AND_UTILITIES' },
        techUtility!.criteria
      )
    ).toBe(true);

    const streaming = matched!.benefits.find((b) => b.id === 'plaid_diamond_streaming');
    expect(streaming).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'Spotify', merchantName: 'Spotify', category: 'ENTERTAINMENT' },
        streaming!.criteria
      )
    ).toBe(true);

    const groceries = matched!.benefits.find((b) => b.id === 'plaid_diamond_groceries');
    expect(groceries).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: "Trader Joe's", merchantName: "Trader Joe's", category: 'FOOD_AND_DRINK' },
        groceries!.criteria
      )
    ).toBe(true);

    const gas = matched!.benefits.find((b) => b.id === 'plaid_diamond_gas');
    expect(gas).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'Shell', merchantName: 'Shell Oil', category: 'TRANSPORTATION' },
        gas!.criteria
      )
    ).toBe(true);

    const cycling = matched!.benefits.find((b) => b.id === 'plaid_diamond_cycling');
    expect(cycling).toBeDefined();
    expect(
      transactionMatchesCriteria(
        { name: 'Madison Bicycle Shop', merchantName: 'Madison Bicycle Center', category: 'TRANSPORTATION' },
        cycling!.criteria
      )
    ).toBe(true);

    const adventure = matched!.benefits.find((b) => b.id === 'plaid_diamond_adventure');
    expect(adventure).toBeDefined();
    expect(adventure!.period).toBe('semiannually');
    expect(
      transactionMatchesCriteria(
        { name: 'United Airlines', merchantName: 'United', category: 'TRAVEL' },
        adventure!.criteria
      )
    ).toBe(true);

    const annualTravel = matched!.benefits.find((b) => b.id === 'plaid_diamond_annual_travel');
    expect(annualTravel).toBeDefined();
    expect(annualTravel!.period).toBe('yearly');
    expect(annualTravel!.limit).toBe(300);

    const welcomeBonus = matched!.benefits.find((b) => b.id === 'plaid_diamond_welcome_bonus');
    expect(welcomeBonus).toBeDefined();
    expect(welcomeBonus!.period).toBe('one_time');
    expect(welcomeBonus!.type).toBe('signup_bonus');
    expect(welcomeBonus!.limit).toBe(3000);

    // 3. Tartan student rewards test card also matches
    const studentCardMatched = matchCardConfig('Student Rewards Card', 'Tartan Student Rewards Visa');
    expect(studentCardMatched).toBeDefined();
    expect(studentCardMatched!.id).toBe('plaid_diamond');

    // 4. Excluded when VERCEL_ENV is 'production'
    const origEnv = process.env.VERCEL_ENV;
    try {
      process.env.VERCEL_ENV = 'production';
      const prodMatched = matchCardConfig('Plaid Credit Card', 'Plaid Diamond 12.5% APR Interest Credit Card');
      expect(prodMatched).toBeNull();
      expect(PRIORITIZED_CARD_CONFIGS.some((c) => c.id === 'plaid_diamond')).toBe(false);
    } finally {
      process.env.VERCEL_ENV = origEnv;
    }
  });
});

describe('Benefits Config - Capital One Venture X', () => {
  it('includes travel, Global Entry/TSA PreCheck, anniversary, and welcome benefits', () => {
    const vx = PRODUCTION_CARD_CONFIGS.find((c) => c.id === 'capital_one_venture_x');
    expect(vx).toBeDefined();
    expect(vx!.cardNetwork).toBe('VISA');

    const travel = vx!.benefits.find((b) => b.id === 'venture_x_travel');
    expect(travel).toBeDefined();
    expect(travel!.limit).toBe(300);
    expect(travel!.period).toBe('yearly');
    expect(travel!.type).toBe('credit');
    expect(travel!.creditType).toBe('rebate');
    expect(
      transactionMatchesCriteria(
        { name: 'CAPITAL ONE TRAVEL', merchantName: 'Capital One Travel', category: 'TRAVEL' },
        travel!.criteria
      )
    ).toBe(true);

    const globalEntry = vx!.benefits.find((b) => b.id === 'venture_x_global_entry');
    expect(globalEntry).toBeDefined();
    expect(globalEntry!.limit).toBe(120);
    expect(globalEntry!.period).toBe('yearly');
    expect(globalEntry!.type).toBe('credit');
    expect(globalEntry!.creditType).toBe('rebate');
    expect(
      transactionMatchesCriteria(
        { name: 'CBP TRUSTED TRAVELER GLOBAL ENTRY', merchantName: 'Global Entry', category: 'TRAVEL' },
        globalEntry!.criteria
      )
    ).toBe(true);
    expect(
      transactionMatchesCriteria(
        { name: 'UNITED AIRLINES', merchantName: 'United Airlines', category: 'TRAVEL' },
        globalEntry!.criteria
      )
    ).toBe(false);

    const anniversary = vx!.benefits.find((b) => b.id === 'venture_x_anniversary');
    expect(anniversary).toBeDefined();
    expect(anniversary!.limit).toBe(10000);
    expect(anniversary!.period).toBe('yearly');
    expect(anniversary!.type).toBe('spend_threshold');
    expect(
      transactionMatchesCriteria(
        {
          name: 'CAPITAL ONE PAYMENT',
          categoryDetailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
        },
        anniversary!.criteria
      )
    ).toBe(false);

    const welcome = vx!.benefits.find((b) => b.id === 'venture_x_welcome');
    expect(welcome).toBeDefined();
    expect(welcome!.limit).toBe(4000);
    expect(welcome!.period).toBe('one_time');
    expect(welcome!.type).toBe('signup_bonus');
    expect(welcome!.timeLimitDays).toBe(90);
  });
});

describe('Benefits Config - Structural Invariants', () => {
  it('ensures all production cards and benefits have unique IDs and valid fields', () => {
    const cardIds = new Set<string>();
    const benefitIds = new Set<string>();

    for (const card of PRODUCTION_CARD_CONFIGS) {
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
