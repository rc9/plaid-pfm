/**
 * Higher-level Category Mapping and Taxonomy for Plaid & PFM Transactions.
 *
 * Maps granular categories and Plaid Personal Finance Categories (PFC)
 * to high-level category groupings with normalized icons.
 */

export type HighLevelCategoryId =
  | "food"
  | "housing"
  | "transport"
  | "shopping"
  | "entertainment"
  | "health"
  | "income"
  | "travel"
  | "investment"
  | "savings"
  | "loan"
  | "general";

export interface CategoryMeta {
  id: HighLevelCategoryId;
  name: string;
  highLevelCategory: string;
  icon: HighLevelCategoryId;
}

interface CategoryDefinition {
  id: HighLevelCategoryId;
  name: string;
  keywords: string[];
  plaidPfcPrefixes?: string[];
}

const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    id: "food",
    name: "Food & Dining",
    keywords: [
      "food",
      "dining",
      "restaurant",
      "grocer",
      "supermarket",
      "coffee",
      "cafe",
      "bakery",
      "bar",
      "drinks",
      "fast food",
      "takeout",
      "meal",
    ],
    plaidPfcPrefixes: ["FOOD_AND_DRINK"],
  },
  {
    id: "housing",
    name: "Housing & Utilities",
    keywords: [
      "housing",
      "rent",
      "mortgage",
      "real estate",
      "property",
      "utility",
      "utilities",
      "electric",
      "water",
      "power",
      "internet",
      "home improvement",
      "household",
    ],
    plaidPfcPrefixes: ["RENT_AND_UTILITIES", "HOME_IMPROVEMENT"],
  },
  {
    id: "travel",
    name: "Travel",
    keywords: [
      "travel",
      "flight",
      "airline",
      "aviation",
      "hotel",
      "lodging",
      "airbnb",
      "motel",
      "vacation",
      "cruise",
      "resort",
    ],
    plaidPfcPrefixes: ["TRAVEL"],
  },
  {
    id: "loan",
    name: "Loans & Debt",
    keywords: [
      "student loan",
      "loan",
      "debt",
      "credit card payment",
      "financing",
      "interest charge",
      "overdraft",
      "bank fee",
      "late fee",
    ],
    plaidPfcPrefixes: ["LOAN_PAYMENTS", "BANK_FEES"],
  },
  {
    id: "transport",
    name: "Transportation",
    keywords: [
      "transport",
      "auto",
      "car",
      "gasoline",
      "gas",
      "fuel",
      "uber",
      "lyft",
      "waymo",
      "taxi",
      "rideshare",
      "transit",
      "subway",
      "train",
      "bus",
      "parking",
      "toll",
      "vehicle",
    ],
    plaidPfcPrefixes: ["TRANSPORTATION"],
  },
  {
    id: "investment",
    name: "Investments",
    keywords: [
      "invest",
      "investment",
      "stock",
      "dividend",
      "brokerage",
      "401k",
      "ira",
      "crypto",
      "trading",
      "securities",
      "equity",
    ],
    plaidPfcPrefixes: ["INVESTMENTS"],
  },
  {
    id: "savings",
    name: "Savings & Interest",
    keywords: ["interest", "yield", "savings", "apy", "hysa"],
    plaidPfcPrefixes: ["INCOME_INTEREST_EARNED"],
  },
  {
    id: "shopping",
    name: "Shopping",
    keywords: [
      "shop",
      "shopping",
      "tech",
      "electronic",
      "electronics",
      "amazon",
      "retail",
      "apparel",
      "clothing",
      "shoes",
      "department store",
      "merchandise",
      "marketplace",
    ],
    plaidPfcPrefixes: ["GENERAL_MERCHANDISE"],
  },
  {
    id: "entertainment",
    name: "Entertainment",
    keywords: [
      "entertainment",
      "stream",
      "streaming",
      "netflix",
      "hulu",
      "spotify",
      "movie",
      "cinema",
      "theater",
      "gaming",
      "game",
      "music",
      "concert",
      "recreation",
      "subscription",
    ],
    plaidPfcPrefixes: ["ENTERTAINMENT"],
  },
  {
    id: "health",
    name: "Health & Fitness",
    keywords: [
      "health",
      "fitness",
      "gym",
      "medical",
      "doctor",
      "dentist",
      "pharmacy",
      "hospital",
      "clinic",
      "wellness",
      "therapy",
      "spa",
      "salon",
    ],
    plaidPfcPrefixes: ["MEDICAL", "PERSONAL_CARE"],
  },
  {
    id: "income",
    name: "Income",
    keywords: [
      "income",
      "salary",
      "wage",
      "wages",
      "paycheck",
      "payroll",
      "deposit",
      "bonus",
      "commission",
      "tax refund",
    ],
    plaidPfcPrefixes: ["INCOME", "TRANSFER_IN"],
  },
];

const DEFAULT_CATEGORY_META: CategoryMeta = {
  id: "general",
  name: "General",
  highLevelCategory: "General",
  icon: "general",
};

// Fast lookup maps
const ID_TO_META = new Map<string, CategoryMeta>();
const EXACT_MATCH_MAP = new Map<string, CategoryMeta>();

for (const def of CATEGORY_DEFINITIONS) {
  const meta: CategoryMeta = {
    id: def.id,
    name: def.name,
    highLevelCategory: def.name,
    icon: def.id,
  };
  ID_TO_META.set(def.id, meta);
  EXACT_MATCH_MAP.set(def.name.toLowerCase(), meta);
  EXACT_MATCH_MAP.set(def.id.toLowerCase(), meta);

  if (def.plaidPfcPrefixes) {
    for (const prefix of def.plaidPfcPrefixes) {
      EXACT_MATCH_MAP.set(prefix.toLowerCase(), meta);
    }
  }
}

/**
 * Maps a raw category or detailed subcategory name to a high-level category & icon.
 */
export function getCategoryMeta(
  rawCategory: string | null | undefined
): CategoryMeta {
  if (!rawCategory || typeof rawCategory !== "string") {
    return DEFAULT_CATEGORY_META;
  }

  const trimmed = rawCategory.trim();
  if (!trimmed) {
    return DEFAULT_CATEGORY_META;
  }

  const lower = trimmed.toLowerCase();

  // 1. Direct ID / exact high-level category match
  const exact = EXACT_MATCH_MAP.get(lower);
  if (exact) {
    return exact;
  }

  // 2. Plaid PFC pattern match (e.g. FOOD_AND_DRINK_RESTAURANT -> food)
  const normalizedPfc = trimmed.toUpperCase().replace(/\s+/g, "_");
  for (const def of CATEGORY_DEFINITIONS) {
    if (def.plaidPfcPrefixes) {
      for (const prefix of def.plaidPfcPrefixes) {
        if (
          normalizedPfc === prefix ||
          normalizedPfc.startsWith(`${prefix}_`) ||
          normalizedPfc.startsWith(prefix)
        ) {
          return ID_TO_META.get(def.id)!;
        }
      }
    }
  }

  // 3. Keyword substring match
  for (const def of CATEGORY_DEFINITIONS) {
    for (const kw of def.keywords) {
      if (lower.includes(kw)) {
        return ID_TO_META.get(def.id)!;
      }
    }
  }

  return DEFAULT_CATEGORY_META;
}

function findCategoryDefinitionForTarget(target: string): CategoryDefinition | undefined {
  const trimmed = target.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  const normalizedPfc = trimmed.toUpperCase().replace(/\s+/g, "_");

  for (const def of CATEGORY_DEFINITIONS) {
    if (def.id.toLowerCase() === lower) {
      return def;
    }
    if (def.plaidPfcPrefixes) {
      for (const prefix of def.plaidPfcPrefixes) {
        if (
          normalizedPfc === prefix ||
          normalizedPfc.startsWith(`${prefix}_`)
        ) {
          return def;
        }
      }
    }
  }

  for (const def of CATEGORY_DEFINITIONS) {
    if (def.keywords.some((kw) => lower.includes(kw))) {
      return def;
    }
  }

  return undefined;
}

/**
 * Checks whether a transaction's raw category matches a target category rule
 * using only Plaid PFC prefixes and category keywords (never display names).
 */
export function categoryMatchesTarget(
  rawCategory: string | null | undefined,
  target: string
): boolean {
  if (!rawCategory || typeof rawCategory !== "string") return false;
  const trimmedRaw = rawCategory.trim();
  const trimmedTarget = target.trim();
  if (!trimmedRaw || !trimmedTarget) return false;

  const normalizedRaw = trimmedRaw.toUpperCase().replace(/\s+/g, "_");
  const normalizedTarget = trimmedTarget.toUpperCase().replace(/\s+/g, "_");

  if (
    normalizedRaw === normalizedTarget ||
    normalizedRaw.startsWith(`${normalizedTarget}_`)
  ) {
    return true;
  }

  const def = findCategoryDefinitionForTarget(trimmedTarget);
  if (!def) return false;

  if (def.plaidPfcPrefixes) {
    for (const prefix of def.plaidPfcPrefixes) {
      if (
        normalizedRaw === prefix ||
        normalizedRaw.startsWith(`${prefix}_`)
      ) {
        return true;
      }
    }
  }

  const lowerRaw = trimmedRaw.toLowerCase();
  return def.keywords.some((kw) => lowerRaw.includes(kw));
}

/**
 * Returns metadata for all supported high-level categories.
 */
export function getAllHighLevelCategories(): CategoryMeta[] {
  return CATEGORY_DEFINITIONS.map((def) => ID_TO_META.get(def.id)!);
}
