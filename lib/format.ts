export interface FormatCurrencyOptions {
  /** Number of decimal places (e.g. 0 for whole dollars, 2 for transactions). Defaults to 0. */
  decimals?: number;
  /** Whether to format in compact notation (e.g. $1.5k). Defaults to false. */
  compact?: boolean;
  /** Currency code (e.g. "USD"). Defaults to "USD". */
  currency?: string;
  /** Locale (e.g. "en-US"). Defaults to "en-US". */
  locale?: string;
  /** Whether to format the absolute value (drops negative sign). Defaults to false. */
  absolute?: boolean;
}

/**
 * Formats a numeric amount into localized currency.
 * Defaults to whole dollars (0 decimals) in USD without negative zero (-$0).
 *
 * @param amount - The number to format
 * @param optionsOrCompact - Configuration options or boolean for compact notation
 */
export function formatCurrency(
  amount: number,
  optionsOrCompact?: FormatCurrencyOptions | boolean
): string {
  const options: FormatCurrencyOptions =
    typeof optionsOrCompact === "boolean"
      ? { compact: optionsOrCompact }
      : optionsOrCompact || {};

  const {
    decimals = 0,
    compact = false,
    currency = "USD",
    locale = "en-US",
    absolute = false,
  } = options;

  let val = absolute ? Math.abs(amount) : amount;

  if (compact) {
    const rounded = Math.round(val);
    const safeAmount = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
    const abs = Math.abs(safeAmount);
    if (abs >= 1000) {
      const kValue = (abs / 1000).toFixed(1).replace(/\.0$/, "");
      return `${safeAmount < 0 ? "-" : ""}$${kValue}k`;
    }
    return `${safeAmount < 0 && abs > 0 ? "-" : ""}$${abs}`;
  }

  // Handle rounding to avoid -0
  if (decimals === 0) {
    const rounded = Math.round(val);
    val = Object.is(rounded, -0) || Math.abs(val) < 0.5 ? 0 : rounded;
  } else {
    const factor = Math.pow(10, decimals);
    const rounded = Math.round(val * factor) / factor;
    val = Object.is(rounded, -0) || Math.abs(val) < 0.5 / factor ? 0 : rounded;
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

/**
 * Formats an amount as a whole dollar currency string (e.g. $1,234), alias for formatCurrency(amount, { decimals: 0 }).
 */
export function formatWholeDollar(
  amount: number,
  options?: Omit<FormatCurrencyOptions, "decimals">
): string {
  return formatCurrency(amount, { ...options, decimals: 0 });
}

/**
 * Formats an amount in compact currency notation (e.g. $1.5k).
 */
export function formatCompactCurrency(
  amount: number,
  options?: Omit<FormatCurrencyOptions, "compact">
): string {
  return formatCurrency(amount, { ...options, compact: true });
}

/**
 * Formats an ISO date string into a user-friendly refresh date (e.g. "Oct 3, 2026").
 * Returns "Never" for null/empty and "Unknown" for invalid date strings.
 */
export function formatRefreshDate(isoStr: string | null | undefined): string {
  if (!isoStr) return "Never";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return "Unknown";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
