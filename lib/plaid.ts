import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from "plaid/legacy";

export interface PlaidCredentials {
  clientId: string;
  secret: string;
  env: string;
}

/**
 * Returns current Plaid configuration from server environment variables.
 */
export function getPlaidConfig(): PlaidCredentials {
  return {
    clientId: (process.env.PLAID_CLIENT_ID || "").trim(),
    secret: (process.env.PLAID_SECRET || "").trim(),
    env: (process.env.PLAID_ENV || "sandbox").trim().toLowerCase(),
  };
}

/**
 * Returns whether server environment variables configure Plaid keys.
 */
export function isServerPlaidConfigured(): boolean {
  const cfg = getPlaidConfig();
  return Boolean(cfg.clientId && cfg.secret);
}

/**
 * Creates a PlaidApi client using server environment credentials.
 */
export function getPlaidClient(): PlaidApi {
  const cfg = getPlaidConfig();
  if (!cfg.clientId || !cfg.secret) {
    throw new Error("Plaid credentials are not configured. Set PLAID_CLIENT_ID and PLAID_SECRET environment variables.");
  }

  const basePath =
    cfg.env === "production"
      ? PlaidEnvironments.production
      : cfg.env === "development"
      ? PlaidEnvironments.development
      : PlaidEnvironments.sandbox;

  const configuration = new Configuration({
    basePath,
    baseOptions: {
      headers: {
        "PLAID-CLIENT-ID": cfg.clientId,
        "PLAID-SECRET": cfg.secret,
      },
    },
  });

  return new PlaidApi(configuration);
}

export async function createPlaidLinkToken(userId: string = "user_default") {
  const client = getPlaidClient();
  const response = await client.linkTokenCreate({
    user: {
      client_user_id: userId,
    },
    client_name: "Ego PFM",
    products: [Products.Transactions],
    optional_products: [Products.Liabilities],
    country_codes: [CountryCode.Us],
    language: "en",
    transactions: {
      days_requested: 365,
    },
  });

  return response.data;
}

export async function exchangePlaidPublicToken(publicToken: string) {
  const client = getPlaidClient();
  const response = await client.itemPublicTokenExchange({
    public_token: publicToken,
  });

  return response.data;
}

export async function fetchPlaidAccounts(accessToken: string) {
  const client = getPlaidClient();
  const response = await client.accountsGet({
    access_token: accessToken,
  });

  return response.data;
}

export interface NormalizedAccountLiability {
  accountId: string;
  nextPaymentDueDate: string | null;
  nextPaymentAmount: number | null;
  lastPaymentAmount: number | null;
  lastPaymentDate: string | null;
  minimumPaymentAmount: number | null;
  lastStatementIssueDate?: string | null;
  lastStatementBalance?: number | null;
  isOverdue?: boolean | null;
  aprs?: any[];
}

export async function fetchPlaidLiabilities(accessToken: string) {
  const client = getPlaidClient();
  const response = await client.liabilitiesGet({
    access_token: accessToken,
  });

  return response.data;
}

export function extractNormalizedLiabilities(liabilities?: any): Map<string, NormalizedAccountLiability> {
  const map = new Map<string, NormalizedAccountLiability>();
  if (!liabilities) return map;

  if (Array.isArray(liabilities.credit)) {
    for (const c of liabilities.credit) {
      if (!c?.account_id) continue;
      const nextPaymentAmount =
        typeof c.last_statement_balance === "number"
          ? c.last_statement_balance
          : typeof c.minimum_payment_amount === "number"
          ? c.minimum_payment_amount
          : null;

      map.set(c.account_id, {
        accountId: c.account_id,
        nextPaymentDueDate: c.next_payment_due_date || null,
        nextPaymentAmount,
        lastPaymentAmount: typeof c.last_payment_amount === "number" ? c.last_payment_amount : null,
        lastPaymentDate: c.last_payment_date || null,
        minimumPaymentAmount: typeof c.minimum_payment_amount === "number" ? c.minimum_payment_amount : null,
        lastStatementIssueDate: c.last_statement_issue_date || null,
        lastStatementBalance: typeof c.last_statement_balance === "number" ? c.last_statement_balance : null,
        isOverdue: typeof c.is_overdue === "boolean" ? c.is_overdue : null,
        aprs: Array.isArray(c.aprs) ? c.aprs : undefined,
      });
    }
  }

  if (Array.isArray(liabilities.mortgage)) {
    for (const m of liabilities.mortgage) {
      if (!m?.account_id) continue;
      const nextPaymentAmount =
        typeof m.next_monthly_payment === "number"
          ? m.next_monthly_payment
          : null;
      const minimumPaymentAmount =
        typeof m.next_monthly_payment === "number" ? m.next_monthly_payment : null;

      map.set(m.account_id, {
        accountId: m.account_id,
        nextPaymentDueDate: m.next_payment_due_date || null,
        nextPaymentAmount,
        lastPaymentAmount: typeof m.last_payment_amount === "number" ? m.last_payment_amount : null,
        lastPaymentDate: m.last_payment_date || null,
        minimumPaymentAmount,
        lastStatementIssueDate: null,
        lastStatementBalance: null,
        isOverdue: typeof m.past_due_amount === "number" ? m.past_due_amount > 0 : null,
      });
    }
  }

  if (Array.isArray(liabilities.student)) {
    for (const s of liabilities.student) {
      if (!s?.account_id) continue;
      const nextPaymentAmount =
        typeof s.minimum_payment_amount === "number"
          ? s.minimum_payment_amount
          : typeof s.last_statement_balance === "number"
          ? s.last_statement_balance
          : null;
      const minimumPaymentAmount =
        typeof s.minimum_payment_amount === "number"
          ? s.minimum_payment_amount
          : typeof s.last_statement_balance === "number"
          ? s.last_statement_balance
          : null;

      map.set(s.account_id, {
        accountId: s.account_id,
        nextPaymentDueDate: s.next_payment_due_date || null,
        nextPaymentAmount,
        lastPaymentAmount: typeof s.last_payment_amount === "number" ? s.last_payment_amount : null,
        lastPaymentDate: s.last_payment_date || null,
        minimumPaymentAmount,
        lastStatementIssueDate: s.last_statement_issue_date || null,
        lastStatementBalance: typeof s.last_statement_balance === "number" ? s.last_statement_balance : null,
        isOverdue: typeof s.is_overdue === "boolean" ? s.is_overdue : null,
      });
    }
  }

  if (Array.isArray(liabilities.loan)) {
    for (const l of liabilities.loan) {
      if (!l?.account_id) continue;
      const nextPaymentAmount =
        typeof l.next_payment_amount === "number"
          ? l.next_payment_amount
          : null;
      const minimumPaymentAmount =
        typeof l.next_payment_amount === "number" ? l.next_payment_amount : null;

      map.set(l.account_id, {
        accountId: l.account_id,
        nextPaymentDueDate: l.next_payment_due_date || null,
        nextPaymentAmount,
        lastPaymentAmount: typeof l.last_payment_amount === "number" ? l.last_payment_amount : null,
        lastPaymentDate: l.last_payment_date || null,
        minimumPaymentAmount,
        lastStatementIssueDate: null,
        lastStatementBalance: null,
        isOverdue: null,
      });
    }
  }

  if (Array.isArray(liabilities.line_of_credit)) {
    for (const loc of liabilities.line_of_credit) {
      if (!loc?.account_id) continue;
      const nextPaymentAmount =
        typeof loc.next_payment_amount === "number"
          ? loc.next_payment_amount
          : typeof loc.last_statement_balance === "number"
          ? loc.last_statement_balance
          : typeof loc.minimum_payment_amount === "number"
          ? loc.minimum_payment_amount
          : null;
      const minimumPaymentAmount =
        typeof loc.minimum_payment_amount === "number"
          ? loc.minimum_payment_amount
          : typeof loc.next_payment_amount === "number"
          ? loc.next_payment_amount
          : null;

      map.set(loc.account_id, {
        accountId: loc.account_id,
        nextPaymentDueDate: loc.next_payment_due_date || null,
        nextPaymentAmount,
        lastPaymentAmount: typeof loc.last_payment_amount === "number" ? loc.last_payment_amount : null,
        lastPaymentDate: loc.last_payment_date || null,
        minimumPaymentAmount,
        lastStatementIssueDate: loc.last_statement_issue_date || null,
        lastStatementBalance: typeof loc.last_statement_balance === "number" ? loc.last_statement_balance : null,
        isOverdue: typeof loc.past_due_amount === "number" ? loc.past_due_amount > 0 : null,
        aprs: Array.isArray(loc.aprs) ? loc.aprs : undefined,
      });
    }
  }

  return map;
}

export async function syncPlaidTransactions(
  accessToken: string,
  cursor?: string | null
) {
  const client = getPlaidClient();
  let hasMore = true;
  let nextCursor = cursor || undefined;
  const added: any[] = [];
  const modified: any[] = [];
  const removed: any[] = [];

  while (hasMore) {
    const response = await client.transactionsSync({
      access_token: accessToken,
      cursor: nextCursor,
      count: 250,
      options: {
        days_requested: 365,
        include_original_description: true,
      }
    });

    const data = response.data;
    added.push(...data.added);
    modified.push(...data.modified);
    removed.push(...data.removed);

    hasMore = data.has_more;
    nextCursor = data.next_cursor;
  }

  return {
    added,
    modified,
    removed,
    nextCursor,
  };
}
