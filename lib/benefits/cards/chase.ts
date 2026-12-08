import { CardConfig } from '../types';
import {
  BenefitPeriod,
  BenefitType,
  CreditType,
  DEFAULT_PAYMENT_EXCLUSIONS,
} from '../constants';

export const CHASE_CARD_CONFIGS: CardConfig[] = [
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
        period: BenefitPeriod.YEARLY,
        limit: 300,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 500,
        type: BenefitType.CREDIT,
        rewardDescription: '$500 The Edit Hotel Credit',
        criteria: {
          merchants: ['the edit', 'chase travel', 'cxloyalty'],
        },
      },
      {
        id: 'csr_select_hotels',
        name: '$250 Select Hotel Credit',
        description:
          'Get up to $250 in statement credits through December 31, 2026 on prepaid Chase Travel bookings for stays with IHG, Montage, Pendry, Omni, Virgin, Minor, and Pan Pacific hotels (2-night minimum).',
        period: BenefitPeriod.ONE_TIME,
        endDate: '2026-12-31',
        limit: 250,
        type: BenefitType.CREDIT,
        rewardDescription: '$250 Select Hotels Credit',
        criteria: {
          merchants: ['ihg', 'montage', 'pendry', 'omni', 'virgin hotels', 'minor hotels', 'pan pacific', 'chase travel', 'hotel credit'],
        },
      },
      {
        id: 'csr_dining_credit',
        name: '$150 Semiannual Dining Credit',
        description:
          'Get up to $150 in statement credits Jan–Jun and Jul–Dec (up to $300 annually) for dining at Sapphire Reserve Exclusive Tables.',
        period: BenefitPeriod.SEMIANNUALLY,
        limit: 150,
        type: BenefitType.CREDIT,
        creditType: CreditType.REBATE,
        rewardDescription: '$150 Dining Credit ($300/yr)',
        criteria: {
          descriptionKeywords: ['dining credit'],
        },
      },
      {
        id: 'csr_stubhub',
        name: '$150 Semiannual StubHub & viagogo Credit',
        description:
          'Get up to $150 in statement credits Jan 1–Jun 30 and Jul 1–Dec 31 (up to $300 annually) for ticket purchases on StubHub.com and viagogo.com.',
        period: BenefitPeriod.SEMIANNUALLY,
        limit: 150,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 10,
        type: BenefitType.CREDIT,
        creditType: CreditType.PURCHASE,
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
        period: BenefitPeriod.MONTHLY,
        limit: 15,
        type: BenefitType.CREDIT,
        creditType: CreditType.PURCHASE,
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
        period: BenefitPeriod.MONTHLY,
        limit: 20,
        type: BenefitType.CREDIT,
        creditType: CreditType.PURCHASE,
        rewardDescription: '$20 DoorDash Grocery Credit (2x$10)',
        criteria: {
          merchants: ['doordash', 'door dash', 'caviar'],
          requireDoorDashContextWhenNonFood: true,
        },
      },
      {
        id: 'csr_peloton',
        name: '$10 Monthly Peloton Credit',
        description:
          'Get up to $10 in statement credits each month (up to $120 annually) on eligible Peloton memberships through December 31, 2027.',
        period: BenefitPeriod.MONTHLY,
        limit: 10,
        type: BenefitType.CREDIT,
        creditType: CreditType.REBATE,
        rewardDescription: '$10 Peloton Credit',
        criteria: {
          merchants: ['peloton'],
        },
      },
      {
        id: 'csr_global_entry',
        name: '$120 Global Entry / TSA PreCheck Credit',
        description:
          'Receive a statement credit of up to $120 every four years as reimbursement for the application fee charged to your card.',
        period: BenefitPeriod.YEARLY,
        limit: 120,
        type: BenefitType.CREDIT,
        rewardDescription: '$120 Global Entry / PreCheck Credit',
        criteria: {
          merchants: ['global entry', 'tsa precheck', 'tsa pre', 'nexus', 'cbp trust'],
        },
      },
      {
        id: 'csr_welcome',
        name: 'Sapphire Reserve Welcome Bonus',
        description:
          'Earn 60,000 bonus points after you spend $4,000 on purchases in the first 3 months from account opening.',
        period: BenefitPeriod.ONE_TIME,
        limit: 4000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '60,000 Chase Ultimate Rewards® Points',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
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
        period: BenefitPeriod.YEARLY,
        limit: 50,
        type: BenefitType.CREDIT,
        rewardDescription: '$50 Chase Hotel Credit',
        criteria: {
          merchants: ['chase travel', 'cxloyalty', 'chase hotel'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'csp_welcome',
        name: 'Sapphire Preferred Welcome Bonus',
        description:
          'Earn 60,000 bonus points after you spend $4,000 on purchases in the first 3 months from account opening.',
        period: BenefitPeriod.ONE_TIME,
        limit: 4000,
        type: BenefitType.SIGNUP_BONUS,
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
        period: BenefitPeriod.MONTHLY,
        limit: 8,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 150,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 80,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 15,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 150,
        type: BenefitType.CREDIT,
        rewardDescription: '$150 JSX Flight Credit',
        criteria: {
          merchants: ['jsx', 'jsx air', 'jetsuite'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'quest_welcome_bonus',
        name: '80,000 Miles Welcome Bonus',
        description:
          'Earn 80,000 bonus miles after you spend $4,000 on purchases in the first 3 months your account is open.',
        period: BenefitPeriod.ONE_TIME,
        limit: 4000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '80,000 United MileagePlus® Miles',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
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
        period: BenefitPeriod.YEARLY,
        limit: 10000,
        type: BenefitType.SPEND_THRESHOLD,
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
        period: BenefitPeriod.YEARLY,
        limit: 100,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 5,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 50,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 10,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 100,
        type: BenefitType.CREDIT,
        rewardDescription: '$100 JSX Flight Credit',
        criteria: {
          merchants: ['jsx', 'jsx air', 'jetsuite'],
          highLevelCategories: ['TRAVEL'],
        },
      },
      {
        id: 'explorer_welcome',
        name: '60,000 Miles Welcome Bonus',
        description:
          'Earn 60,000 bonus miles after you spend $3,000 on purchases in the first 3 months your account is open.',
        period: BenefitPeriod.ONE_TIME,
        limit: 3000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '60,000 United MileagePlus® Miles',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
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
      {
        id: 'amazon_welcome',
        name: '$150 Amazon Gift Card Bonus',
        description: 'Instantly receive a $150 Amazon Gift Card upon approval.',
        period: BenefitPeriod.ONE_TIME,
        limit: 1,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '$150 Amazon Gift Card',
        timeLimitDays: 30,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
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
      {
        id: 'cfu_welcome',
        name: '$200 Signup Bonus',
        description:
          'Earn a $200 bonus after you spend $500 on purchases in the first 3 months from account opening.',
        period: BenefitPeriod.ONE_TIME,
        limit: 500,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '$200 Bonus Cash Back',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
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
        period: BenefitPeriod.QUARTERLY,
        limit: 1500,
        type: BenefitType.SPEND_THRESHOLD,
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
        period: BenefitPeriod.ONE_TIME,
        limit: 500,
        type: BenefitType.SIGNUP_BONUS,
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
        period: BenefitPeriod.YEARLY,
        limit: 200,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 12,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 20,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 100,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 200,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.YEARLY,
        limit: 20000,
        type: BenefitType.SPEND_THRESHOLD,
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
        period: BenefitPeriod.YEARLY,
        limit: 15000,
        type: BenefitType.SPEND_THRESHOLD,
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
        period: BenefitPeriod.ONE_TIME,
        limit: 5000,
        type: BenefitType.SIGNUP_BONUS,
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
        period: BenefitPeriod.YEARLY,
        limit: 50,
        type: BenefitType.CREDIT,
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
        period: BenefitPeriod.MONTHLY,
        limit: 5,
        type: BenefitType.CREDIT,
        creditType: CreditType.PURCHASE,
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
        period: BenefitPeriod.YEARLY,
        limit: 10000,
        type: BenefitType.SPEND_THRESHOLD,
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
        period: BenefitPeriod.ONE_TIME,
        limit: 4000,
        type: BenefitType.SIGNUP_BONUS,
        rewardDescription: '60,000 Chase Ultimate Rewards® Points',
        timeLimitDays: 90,
        criteria: {
          excludeDetailedCategories: DEFAULT_PAYMENT_EXCLUSIONS,
        },
      },
    ],
  },
];
