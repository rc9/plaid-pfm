import { CardConfig } from './types';

export const DEFAULT_PAYMENT_EXCLUSIONS = [
  'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  'TRANSFER_IN_ACCOUNT_TRANSFER',
  'TRANSFER_OUT_ACCOUNT_TRANSFER',
  'INCOME_DIVIDENDS',
  'INCOME_INTEREST_EARNED',
];

export const PRODUCTION_CARD_CONFIGS: CardConfig[] = [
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
        period: 'monthly',
        limit: 10,
        type: 'credit',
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
        period: 'monthly',
        limit: 10,
        type: 'credit',
        creditType: 'purchase',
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
        id: 'amex_gold_dunkin',
        name: "$7 Monthly Dunkin' Credit",
        description:
          "Receive up to $7 in statement credits each month (up to $84 per calendar year) on purchases at U.S. Dunkin' locations.",
        period: 'monthly',
        limit: 7,
        type: 'credit',
        rewardDescription: "$7 Dunkin' Credit",
        criteria: {
          merchants: ['dunkin', 'dunkin donuts', "dunkin'"],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      // {
      //   id: 'amex_gold_welcome',
      //   name: 'Welcome Offer Bonus',
      //   description:
      //     'Earn 60,000 Membership Rewards points after spending $6,000 on eligible purchases in the first 6 months.',
      //   period: 'one_time',
      //   limit: 6000,
      //   type: 'signup_bonus',
      //   rewardDescription: '60,000 Membership Rewards® Points',
      //   timeLimitDays: 180,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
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
        period: 'yearly',
        limit: 200,
        type: 'credit',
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
        period: 'monthly',
        limit: 15,
        type: 'credit',
        creditType: 'purchase',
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
        period: 'monthly',
        limit: 25,
        type: 'credit',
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
        period: 'quarterly',
        limit: 100,
        type: 'credit',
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
        period: 'semiannually',
        limit: 300,
        type: 'credit',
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
        period: 'monthly',
        limit: 14,
        type: 'credit',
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
        period: 'yearly',
        limit: 219,
        type: 'credit',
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
        period: 'quarterly',
        limit: 75,
        type: 'credit',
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
        period: 'yearly',
        limit: 300,
        type: 'credit',
        rewardDescription: '$300 Equinox Credit',
        criteria: {
          merchants: ['equinox', 'equinox+'],
        },
      },
      // {
      //   id: 'amex_plat_welcome',
      //   name: 'Platinum Welcome Offer',
      //   description:
      //     'Earn 80,000 Membership Rewards points after spending $8,000 on eligible purchases in the first 6 months.',
      //   period: 'one_time',
      //   limit: 8000,
      //   type: 'signup_bonus',
      //   rewardDescription: '80,000 Membership Rewards® Points',
      //   timeLimitDays: 180,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_sapphire_reserve',
    name: 'Chase Sapphire Reserve®',
    shortName: 'Sapphire Reserve',
    matchNames: ['sapphire reserve', 'csr', 'chase sapphire reserve', 'sapphire reserve®'],
    cardGradient: 'from-blue-700 via-indigo-800 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'csr_travel_credit',
        name: '$300 Annual Travel Credit',
        description:
          'Automatically receive up to $300 in statement credits each account anniversary year for purchases in the travel category.',
        period: 'yearly',
        limit: 300,
        type: 'credit',
        rewardDescription: '$300 Travel Credit',
        criteria: {
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'csr_the_edit',
        name: '$500 Annual The Edit℠ Hotel Credit',
        description:
          'Get up to $500 annually in statement credits for prepaid bookings made with The Edit℠ (up to $250 per stay, 2-night minimum).',
        period: 'yearly',
        limit: 500,
        type: 'credit',
        rewardDescription: '$500 The Edit Hotel Credit',
        criteria: {
          merchants: ['the edit', 'chase travel', 'cxloyalty'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'csr_select_hotels',
        name: '$250 Annual Select Hotel Credit',
        description:
          'Get up to $250 in statement credits through December 31, 2026 on prepaid Chase Travel bookings for stays with IHG, Montage, Pendry, Omni, Virgin, Minor, and Pan Pacific hotels (2-night minimum).',
        period: 'yearly',
        limit: 250,
        type: 'credit',
        rewardDescription: '$250 Select Hotels Credit',
        criteria: {
          merchants: ['ihg', 'montage', 'pendry', 'omni', 'virgin hotels', 'minor hotels', 'pan pacific', 'chase travel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'csr_dining_credit',
        name: '$150 Semiannual Dining Credit',
        description:
          'Get up to $150 in statement credits Jan–Jun and Jul–Dec (up to $300 annually) for dining at Sapphire Reserve Exclusive Tables.',
        period: 'semiannually',
        limit: 150,
        type: 'credit',
        rewardDescription: '$150 Dining Credit ($300/yr)',
        criteria: {
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'csr_stubhub',
        name: '$150 Semiannual StubHub & viagogo Credit',
        description:
          'Get up to $150 in statement credits Jan 1–Jun 30 and Jul 1–Dec 31 (up to $300 annually) for ticket purchases on StubHub.com and viagogo.com.',
        period: 'semiannually',
        limit: 150,
        type: 'credit',
        rewardDescription: '$150 StubHub Credit ($300/yr)',
        criteria: {
          merchants: ['stubhub', 'viagogo'],
          highLevelCategories: ['ENTERTAINMENT'],
        },
      },
      {
        id: 'csr_lyft',
        name: '$10 Monthly Lyft Credit',
        description:
          'Get access to up to $10 in monthly in-app credits (up to $120 annually) to use on Lyft rides through September 30, 2027.',
        period: 'monthly',
        limit: 10,
        type: 'credit',
        rewardDescription: '$10 Lyft Credit',
        criteria: {
          merchants: ['lyft'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'csr_doordash_food',
        name: '$15 Monthly DoorDash Food Credit',
        description:
          'Receive up to $15 each month in DoorDash credits for restaurant dining orders with complimentary DashPass.',
        period: 'monthly',
        limit: 15,
        type: 'credit',
        creditType: 'purchase',
        rewardDescription: '$15 DoorDash Food Credit',
        criteria: {
          merchants: ['doordash', 'door dash', 'caviar'],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'csr_doordash_grocery',
        name: '$20 Monthly DoorDash Grocery Credit (2x$10)',
        description:
          'Receive two $10 credits each month (up to $20 total) for DoorDash grocery, convenience, and non-restaurant essentials orders.',
        period: 'monthly',
        limit: 20,
        type: 'credit',
        creditType: 'purchase',
        rewardDescription: '$20 DoorDash Grocery Credit (2x$10)',
        criteria: {
          merchants: ['doordash', 'door dash', 'caviar'],
          requireDoorDashContextWhenNonFood: true,
        },
      },
      {
        id: 'csr_global_entry',
        name: '$120 Global Entry / TSA PreCheck Credit',
        description:
          'Receive a statement credit of up to $120 every four years as reimbursement for the application fee charged to your card.',
        period: 'yearly',
        limit: 120,
        type: 'credit',
        rewardDescription: '$120 Global Entry / PreCheck Credit',
        criteria: {
          merchants: ['global entry', 'tsa precheck', 'tsa pre', 'nexus', 'cbp trust'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      // {
      //   id: 'csr_welcome',
      //   name: 'Sapphire Reserve Welcome Bonus',
      //   description:
      //     'Earn 60,000 bonus points after you spend $4,000 on purchases in the first 3 months from account opening.',
      //   period: 'one_time',
      //   limit: 4000,
      //   type: 'signup_bonus',
      //   rewardDescription: '60,000 Chase Ultimate Rewards® Points',
      //   timeLimitDays: 90,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_sapphire_preferred',
    name: 'Chase Sapphire Preferred® Card',
    shortName: 'Sapphire Preferred',
    matchNames: [
      'sapphire preferred',
      'csp',
      'chase sapphire preferred',
      'sapphire preferred®',
      'sapphire preferred visa',
    ],
    cardGradient: 'from-blue-600 via-indigo-700 to-slate-800',
    cardNetwork: 'VISA',
    benefits: [
        // doordash monthly $10
        // global_entry_stipend ($120)
      {
        id: 'csp_hotel_credit',
        name: '$50 Annual Chase Travel Hotel Credit',
        description:
          'Get up to $50 in statement credits each account anniversary year for hotel stays booked through Chase Travel.',
        period: 'yearly',
        limit: 50,
        type: 'credit',
        rewardDescription: '$50 Chase Hotel Credit',
        criteria: {
          merchants: ['chase travel', 'cxloyalty', 'chase hotel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      // {
      //   id: 'csp_welcome',
      //   name: 'Sapphire Preferred Welcome Bonus',
      //   description:
      //     'Earn 60,000 bonus points after you spend $4,000 on purchases in the first 3 months from account opening.',
      //   period: 'one_time',
      //   limit: 4000,
      //   type: 'signup_bonus',
      //   rewardDescription: '60,000 Chase Ultimate Rewards® Points',
      //   timeLimitDays: 90,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_united_quest',
    name: 'Chase United Quest℠ Card',
    shortName: 'United Quest',
    matchNames: [
      'united quest',
      'united quest sm',
      'united questsm',
      'united sm quest',
      'unitedsm quest',
      'quest card',
      'chase united quest',
      'united quest card',
      'united quest sm card',
      'united questsm card',
      'united sm quest card',
      'unitedsm quest card',
    ],
    cardGradient: 'from-cyan-700 via-blue-900 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      // {
      //   id: 'quest_flight_credit',
      //  // this is automatically deposited in travel bank, do not need to monitor
      //   name: '$200 Annual United TravelBank',
      //   description:
      //     'Up to $200 in United TravelBank cash credit each anniversary year for United and United Express flights.',
      //   period: 'yearly',
      //   limit: 200,
      //   type: 'credit',
      //   rewardDescription: '$200 United Travel Credit',
      //   criteria: {
      //     merchants: ['united airlines', 'united.com', 'united inflight', 'united travelbank'],
      //     highLevelCategories: ['TRAVEL'],
      //   },
      // },
      {
        id: 'quest_rideshare',
        name: '$8 Monthly Rideshare Credit',
        description:
          'Earn up to $8/month (plus $12 in December, up to $100 annually) in statement credits on rideshare purchases.',
        period: 'monthly',
        limit: 8,
        type: 'credit',
        rewardDescription: '$8 Rideshare Credit',
        criteria: {
          merchants: ['uber', 'lyft', 'waymo'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'quest_hotels',
        name: '$150 Annual Renowned Hotels Credit',
        description:
          'Earn up to $150 in annual statement credits on hotel bookings through the Renowned Hotels and Resorts for United platform.',
        period: 'yearly',
        limit: 150,
        type: 'credit',
        rewardDescription: '$150 Hotels Credit',
        criteria: {
          merchants: ['renowned hotels', 'renowned hotels & resorts', 'united hotels'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'quest_car_rental',
        name: '$80 Annual Avis/Budget Rental Credit',
        description:
          'Earn up to $80 in travel credits annually on Avis or Budget car rental purchases booked directly through mileageplustravel.united.com.',
        period: 'yearly',
        limit: 80,
        type: 'credit',
        rewardDescription: '$80 Car Rental Credit',
        criteria: {
          merchants: ['avis', 'budget rent a car', 'budget rent-a-car', 'mileageplustravel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'quest_instacart',
        name: '$15 Monthly Instacart Credit',
        description:
          'Receive up to $15 back each month (up to $180 per calendar year) for purchases made directly through Instacart with your United Quest Card.',
        period: 'monthly',
        limit: 15,
        type: 'credit',
        rewardDescription: '$15 Instacart Credit',
        criteria: {
          merchants: ['instacart'],
        },
      },
      {
        id: 'quest_jsx_flights',
        name: '$150 Annual JSX Flight Credit',
        description:
          'Receive up to $150 in statement credits each anniversary year on flights purchased directly through JSX with your United Quest Card.',
        period: 'yearly',
        limit: 150,
        type: 'credit',
        rewardDescription: '$150 JSX Flight Credit',
        criteria: {
          merchants: ['jsx', 'jsx air', 'jetsuite'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      // {
      //   id: 'quest_welcome_bonus',
      //   name: '80,000 Miles Welcome Bonus',
      //   description:
      //     'Earn 80,000 bonus miles after you spend $4,000 on purchases in the first 3 months your account is open.',
      //   period: 'one_time',
      //   limit: 4000,
      //   type: 'signup_bonus',
      //   rewardDescription: '80,000 United MileagePlus® Miles',
      //   timeLimitDays: 90,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_united_explorer',
    name: 'Chase United℠ Explorer Card',
    shortName: 'United Explorer',
    matchNames: [
      'united explorer',
      'united sm explorer',
      'unitedsm explorer',
      'united explorer sm',
      'united explorersm',
      'explorer card',
      'chase united explorer',
      'united sm explorer card',
      'unitedsm explorer card',
      'united explorer card',
      'united explorer sm card',
      'united explorersm card',
    ],
    cardGradient: 'from-blue-800 via-blue-950 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'explorer_travel_spend',
        name: '$100 Annual United Travel Spend Milestone',
        description:
          'Earn a $100 United travel credit after you spend $10,000 on purchases with your United Explorer Card within a calendar year.',
        period: 'yearly',
        limit: 10000,
        type: 'spend_threshold',
        rewardDescription: '$100 United Travel Credit',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'explorer_hotel_credit',
        name: '$100 Annual United Hotels Credit',
        description:
          'Receive up to $100 in statement credits each calendar year on prepaid hotel stays purchased directly through United Hotels with your United Explorer Card.',
        period: 'yearly',
        limit: 100,
        type: 'credit',
        rewardDescription: '$100 United Hotels Credit',
        criteria: {
          merchants: ['united hotels', 'renowned hotels'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'explorer_rideshare',
        name: '$5 Monthly Rideshare Credit',
        description:
          'Get up to $5 back as a statement credit each month for rideshare purchases ($60 annual maximum).',
        period: 'monthly',
        limit: 5,
        type: 'credit',
        rewardDescription: '$5 Rideshare Credit',
        criteria: {
          merchants: ['uber', 'lyft', 'waymo'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'explorer_car_rental',
        name: '$50 Annual Avis/Budget Rental Credit',
        description:
          'Receive up to $50 in United travel credits annually when you book Avis or Budget car rentals directly through mileageplustravel.united.com.',
        period: 'yearly',
        limit: 50,
        type: 'credit',
        rewardDescription: '$50 Car Rental Credit',
        criteria: {
          merchants: ['avis', 'budget rent a car', 'budget rent-a-car', 'mileageplustravel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'explorer_instacart',
        name: '$10 Monthly Instacart Credit',
        description:
          'Receive up to $10 in statement credits each month (up to $120 each calendar year) for purchases made directly through Instacart with your United Explorer Card.',
        period: 'monthly',
        limit: 10,
        type: 'credit',
        rewardDescription: '$10 Instacart Credit',
        criteria: {
          merchants: ['instacart'],
        },
      },
      {
        id: 'explorer_jsx_flights',
        name: '$100 Annual JSX Flight Credit',
        description:
          'Receive up to $100 in statement credits each anniversary year on flights purchased directly through JSX with your United Explorer Card.',
        period: 'yearly',
        limit: 100,
        type: 'credit',
        rewardDescription: '$100 JSX Flight Credit',
        criteria: {
          merchants: ['jsx', 'jsx air', 'jetsuite'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      // {
      //   id: 'explorer_welcome',
      //   name: '60,000 Miles Welcome Bonus',
      //   description:
      //     'Earn 60,000 bonus miles after you spend $3,000 on purchases in the first 3 months your account is open.',
      //   period: 'one_time',
      //   limit: 3000,
      //   type: 'signup_bonus',
      //   rewardDescription: '60,000 United MileagePlus® Miles',
      //   timeLimitDays: 90,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_amazon_prime',
    name: 'Prime Visa',
    shortName: 'Prime Visa',
    matchNames: [
      'prime visa',
      'prime visa card',
      'amazon prime',
      'amazon visa',
      'chase amazon',
      'chase prime visa',
    ],
    cardGradient: 'from-slate-700 via-sky-900 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      // {
      //   id: 'amazon_welcome',
      //   name: '$150 Amazon Gift Card Bonus',
      //   description: 'Instantly receive a $150 Amazon Gift Card upon approval.',
      //   period: 'one_time',
      //   limit: 1,
      //   type: 'signup_bonus',
      //   rewardDescription: '$150 Amazon Gift Card',
      //   timeLimitDays: 30,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_freedom_unlimited',
    name: 'Chase Freedom Unlimited®',
    shortName: 'Freedom Unlimited',
    matchNames: [
      'freedom unlimited',
      'cfu',
      'chase freedom unlimited',
      'freedom unlimited®',
    ],
    cardGradient: 'from-blue-600 via-cyan-700 to-indigo-900',
    cardNetwork: 'VISA',
    benefits: [
      // {
      //   id: 'cfu_welcome',
      //   name: '$200 Signup Bonus',
      //   description:
      //     'Earn a $200 bonus after you spend $500 on purchases in the first 3 months from account opening.',
      //   period: 'one_time',
      //   limit: 500,
      //   type: 'signup_bonus',
      //   rewardDescription: '$200 Bonus Cash Back',
      //   timeLimitDays: 90,
      //   criteria: {
      //     excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      //   },
      // },
    ],
  },
  {
    id: 'chase_freedom_flex',
    name: 'Chase Freedom Flex®',
    shortName: 'Freedom Flex',
    matchNames: ['freedom flex', 'cff', 'chase freedom flex', 'freedom flex®'],
    cardGradient: 'from-cyan-600 via-blue-700 to-indigo-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'cff_rotating_quarterly',
        name: '5% Quarterly Rotating Milestone',
        description:
          'Earn 5% cash back on up to $1,500 in combined purchases in rotating categories each quarter.',
        period: 'quarterly',
        limit: 1500,
        type: 'spend_threshold',
        rewardDescription: '5% Rotating Bonus ($75 Cap)',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'cff_welcome',
        name: '$200 Signup Bonus',
        description:
          'Earn a $200 bonus after you spend $500 on purchases in the first 3 months from account opening.',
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
    id: 'chase_united_club',
    name: 'Chase United Club℠ Infinite Card',
    shortName: 'United Club',
    matchNames: [
      'united club',
      'united club sm',
      'united clubsm',
      'united sm club',
      'unitedsm club',
      'club infinite',
      'united club infinite',
      'chase united club',
      'chase united club infinite',
      'united club card',
      'united club sm card',
      'united clubsm card',
      'united sm club card',
      'unitedsm club card',
    ],
    cardGradient: 'from-slate-800 via-zinc-900 to-black',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'club_hotel_credit',
        name: '$200 Annual Renowned Hotels Credit',
        description:
          'Receive up to $200 back in statement credits each anniversary year on hotel accommodations when you prepay directly through Renowned Hotels and Resorts with your United Club Card.',
        period: 'yearly',
        limit: 200,
        type: 'credit',
        rewardDescription: '$200 Renowned Hotels Credit',
        criteria: {
          merchants: ['renowned hotels', 'renowned hotels & resorts', 'united hotels'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'club_rideshare',
        name: '$12 Monthly Rideshare Credit',
        description:
          'Enroll to receive up to $150 back as statement credits each calendar year on rideshare purchases when paying with your United Club Card: up to $12 back each month Jan–Nov, and up to $18 back in December.',
        period: 'monthly',
        limit: 12,
        type: 'credit',
        rewardDescription: '$12 Rideshare Credit',
        criteria: {
          merchants: ['uber', 'lyft', 'waymo'],
          highLevelCategories: ['TRAVEL'],
        },
      },
        // club_instacart_membership - yearly
      {
        id: 'club_instacart',
        name: '$20 Monthly Instacart Credit',
        description:
          'Receive two $10 Instacart credits monthly (up to $240 total each calendar year) for purchases made directly through Instacart with your United Club Card.',
        period: 'monthly',
        limit: 20,
        type: 'credit',
        rewardDescription: '$20 Instacart Credit',
        criteria: {
          merchants: ['instacart'],
        },
      },
      {
        id: 'club_car_rental',
        name: '$100 Annual Avis/Budget Rental Credit',
        description:
          'Receive $50 in United TravelBank cash, up to $100 each anniversary year, for your 1st and 2nd Avis or Budget car rentals booked directly through mileageplustravel.united.com.',
        period: 'yearly',
        limit: 100,
        type: 'credit',
        rewardDescription: '$100 Car Rental Credit',
        criteria: {
          merchants: ['avis', 'budget rent a car', 'budget rent-a-car', 'mileageplustravel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'club_jsx_flights',
        name: '$200 Annual JSX Flight Credit',
        description:
          'Receive up to $200 in statement credits each anniversary year on flights purchased directly through JSX with your United Club Card.',
        period: 'yearly',
        limit: 200,
        type: 'credit',
        rewardDescription: '$200 JSX Flight Credit',
        criteria: {
          merchants: ['jsx', 'jsx air', 'jetsuite'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'club_award_discount',
        name: '10,000-Mile Award Flight Discount Milestone',
        description:
          'Earn a 10,000-mile award flight discount after $20,000 in purchases to use toward an eligible award flight (up to two times each calendar year).',
        period: 'yearly',
        limit: 20000,
        type: 'spend_threshold',
        rewardDescription: '10,000-Mile Award Discount',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'club_pqp_bonus',
        name: 'Premier Qualifying Points (PQP) Threshold',
        description:
          'Earn 1 Premier Qualifying Point (PQP) for every $15 spent on purchases with your Club Card, up to 28,000 PQP per calendar year.',
        period: 'yearly',
        limit: 15000,
        type: 'spend_threshold',
        rewardDescription: '1,000 PQP per $15,000 Spend',
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
      {
        id: 'club_welcome',
        name: '90,000 Miles Welcome Bonus',
        description:
          'Earn 90,000 bonus miles after you spend $5,000 on purchases in the first 3 months your account is open.',
        period: 'one_time',
        limit: 5000,
        type: 'signup_bonus',
        rewardDescription: '90,000 United MileagePlus® Miles',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
        // add $120 for global entry
    ],
  },
  {
    id: 'chase_ultimate_rewards',
    name: 'Chase Ultimate Rewards®',
    shortName: 'Ultimate Rewards',
    matchNames: [
      'ultimate rewards',
      'chase ultimate rewards',
      'ultimate rewards®',
      'ultimate rewards card',
    ],
    cardGradient: 'from-blue-700 via-indigo-900 to-slate-900',
    cardNetwork: 'VISA',
    benefits: [
      {
        id: 'ur_travel_credit',
        name: '$50 Annual Chase Travel Credit',
        description:
          'Receive up to $50 in statement credits each account year for hotel stays booked through Chase Travel.',
        period: 'yearly',
        limit: 50,
        type: 'credit',
        rewardDescription: '$50 Chase Travel Credit',
        criteria: {
          merchants: ['chase travel', 'cxloyalty', 'chase hotel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'ur_doordash',
        name: '$5 Monthly DoorDash Perks',
        description:
          'Enjoy DashPass delivery savings and credits on eligible dining orders.',
        period: 'monthly',
        limit: 5,
        type: 'credit',
        creditType: 'purchase',
        rewardDescription: '$5 DoorDash Perks',
        criteria: {
          merchants: ['doordash', 'door dash', 'caviar'],
          highLevelCategories: ['FOOD_AND_DRINK'],
        },
      },
      {
        id: 'ur_spend_milestone',
        name: 'Annual Dining & Travel Spend Milestone',
        description:
          'Track dining and travel expenditures towards Ultimate Rewards point multipliers.',
        period: 'yearly',
        limit: 10000,
        type: 'spend_threshold',
        rewardDescription: 'Tier 1 Point Milestone',
        criteria: {
          highLevelCategories: ['TRAVEL', 'FOOD_AND_DRINK'],
        },
      },
      {
        id: 'ur_welcome_bonus',
        name: 'Ultimate Rewards Welcome Offer',
        description:
          'Earn bonus Ultimate Rewards points after meeting the initial spending threshold in your first 3 months.',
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
        period: 'yearly',
        limit: 300,
        type: 'credit',
        rewardDescription: '$300 Travel Credit',
        criteria: {
          merchants: ['capital one travel', 'hopper'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'venture_x_anniversary',
        name: '10,000 Anniversary Miles Bonus',
        description:
          'Get 10,000 bonus miles (equal to $100 towards travel) every year starting on your first anniversary.',
        period: 'yearly',
        limit: 10000,
        type: 'spend_threshold',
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
        period: 'one_time',
        limit: 4000,
        type: 'signup_bonus',
        rewardDescription: '75,000 Capital One Miles',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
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
      period: 'monthly',
      limit: 50,
      type: 'credit',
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
      period: 'monthly',
      limit: 100,
      type: 'credit',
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
      period: 'monthly',
      limit: 20,
      type: 'credit',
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
      period: 'monthly',
      limit: 30,
      type: 'credit',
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
      period: 'monthly',
      limit: 15,
      type: 'credit',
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
      period: 'monthly',
      limit: 25,
      type: 'credit',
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
      period: 'monthly',
      limit: 25,
      type: 'credit',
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
      period: 'quarterly',
      limit: 50,
      type: 'credit',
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
      period: 'semiannually',
      limit: 150,
      type: 'credit',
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
      period: 'yearly',
      limit: 300,
      type: 'credit',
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
      period: 'one_time',
      limit: 3000,
      timeLimitDays: 90,
      type: 'signup_bonus',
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
      period: 'yearly',
      limit: 15000,
      type: 'spend_threshold',
      rewardDescription: '25,000 Bonus Points',
      criteria: {
        excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
      },
    },
  ],
};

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
 * Automatically appends PLAID_DIAMOND_TEST_CONFIG when NOT in production Vercel.
 */
export function getCardConfigs(): CardConfig[] {
  if (isNotProdVercel()) {
    return [...PRODUCTION_CARD_CONFIGS, PLAID_DIAMOND_TEST_CONFIG];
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
