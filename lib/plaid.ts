import { Plaid, PlaidClient, PlaidEnvironment } from "plaid";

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
 * Creates a PlaidClient using server environment credentials.
 */
export function getPlaidClient(): PlaidClient {
  const cfg = getPlaidConfig();
  if (!cfg.clientId || !cfg.secret) {
    throw new Error("Plaid credentials are not configured. Set PLAID_CLIENT_ID and PLAID_SECRET environment variables.");
  }

  const environment =
    cfg.env === "production"
      ? PlaidEnvironment.Production
      : PlaidEnvironment.Sandbox;

  return new PlaidClient({
    environment,
    clientId: cfg.clientId,
    secret: cfg.secret,
  });
}

export interface CreatePlaidLinkTokenOptions {
  accessToken?: string;
  accountSelectionEnabled?: boolean;
}

export async function createPlaidLinkToken(
  userId: string = "user_default",
  options?: CreatePlaidLinkTokenOptions
) {
  const client = getPlaidClient();
  const accessToken = options?.accessToken?.trim();

  if (accessToken) {
    return client.link.createToken({
      user: {
        client_user_id: userId,
      },
      client_name: "Ego PFM",
      country_codes: [Plaid.CountryCode.Us],
      language: "en",
      access_token: accessToken,
      update: {
        account_selection_enabled: options?.accountSelectionEnabled ?? true,
      },
    });
  }

  return client.link.createToken({
    user: {
      client_user_id: userId,
    },
    client_name: "Ego PFM",
    products: [Plaid.Products.Transactions],
    optional_products: [Plaid.Products.Liabilities],
    country_codes: [Plaid.CountryCode.Us],
    language: "en",
    transactions: {
      days_requested: 365,
    },
  });
}

/**
 * Extracts a Plaid error_code from either Fern SDK PlaidError.body or legacy response shapes.
 */
export function getPlaidErrorCode(err: unknown): string | undefined {
  const anyErr = err as any;
  const code = anyErr?.body?.error_code ?? anyErr?.response?.data?.error_code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Returns true when Plaid indicates an Item or access_token no longer exists.
 */
export function isPlaidItemGoneError(err: unknown): boolean {
  const code = getPlaidErrorCode(err);
  return code === "ITEM_NOT_FOUND" || code === "INVALID_ACCESS_TOKEN";
}

/**
 * Returns true when Plaid indicates the Item requires user re-authentication or repair.
 */
export function isPlaidItemAuthError(err: unknown): boolean {
  const code = getPlaidErrorCode(err);
  return (
    code === "ITEM_LOGIN_REQUIRED" ||
    code === "ITEM_LOCKED" ||
    code === "ITEM_NOT_SUPPORTED" ||
    code === "USER_PERMISSION_REVOKED" ||
    code === "ITEM_NOT_FOUND" ||
    code === "INVALID_ACCESS_TOKEN"
  );
}

export async function exchangePlaidPublicToken(publicToken: string) {
  const client = getPlaidClient();
  return client.item.exchangePublicToken({
    public_token: publicToken,
  });
}

/**
 * Fetches live Item metadata and status from Plaid `/item/get`.
 */
export async function getPlaidItem(accessToken: string) {
  const client = getPlaidClient();
  return client.item.get({
    access_token: accessToken,
  });
}

/**
 * Permanently removes an Item and invalidates its access token via Plaid `/item/remove`.
 */
export async function removePlaidItem(accessToken: string) {
  const client = getPlaidClient();
  return client.item.remove({
    access_token: accessToken,
  });
}

export async function fetchPlaidAccounts(accessToken: string) {
  const client = getPlaidClient();
  return client.accounts.get({
    access_token: accessToken,
  });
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
  return client.liabilities.get({
    access_token: accessToken,
  });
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
    const data = await client.transactions.sync({
      access_token: accessToken,
      cursor: nextCursor,
      count: 250,
      options: {
        days_requested: 365,
        include_original_description: true,
      },
    });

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
