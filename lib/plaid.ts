import fs from "fs";
import path from "path";
import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from "plaid";

export interface PlaidCredentials {
  clientId: string;
  secret: string;
  env?: string;
}

let runtimeOverrideClientId: string | null = null;
let runtimeOverrideSecret: string | null = null;
let runtimeOverrideEnv: string | null = null;

/**
 * Returns current Plaid configuration from runtime memory, process.env, or .env.local file.
 */
export function getPlaidConfig(): PlaidCredentials {
  if (runtimeOverrideClientId !== null && runtimeOverrideSecret !== null) {
    return {
      clientId: runtimeOverrideClientId,
      secret: runtimeOverrideSecret,
      env: runtimeOverrideEnv || "sandbox",
    };
  }

  let cid = (process.env.PLAID_CLIENT_ID || "").trim();
  let sec = (process.env.PLAID_SECRET || "").trim();
  let env = (process.env.PLAID_ENV || "sandbox").trim().toLowerCase();

  // If process.env is empty, check .env.local file directly (handles live edits without server restarts)
  if (!cid || !sec) {
    try {
      const envPath = path.resolve(process.cwd(), ".env.local");
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, "utf-8");
        const cidMatch = content.match(/^PLAID_CLIENT_ID=(.+)$/m);
        const secMatch = content.match(/^PLAID_SECRET=(.+)$/m);
        const envMatch = content.match(/^PLAID_ENV=(.+)$/m);
        if (cidMatch && cidMatch[1].trim()) {
          cid = cidMatch[1].trim();
        }
        if (secMatch && secMatch[1].trim()) {
          sec = secMatch[1].trim();
        }
        if (envMatch && envMatch[1].trim()) {
          env = envMatch[1].trim().toLowerCase();
        }
      }
    } catch {}
  }

  return {
    clientId: cid,
    secret: sec,
    env,
  };
}

/**
 * Returns whether server environment variables (e.g. .env.local) configure Plaid keys.
 */
export function isServerPlaidConfigured(): boolean {
  const cfg = getPlaidConfig();
  return Boolean(cfg.clientId && cfg.secret);
}

/**
 * Extracts Plaid credentials from request headers (BYOK), falling back to server environment variables.
 */
export function getPlaidCredentialsFromRequest(req?: Request | Headers): PlaidCredentials | null {
  const headers = req instanceof Headers ? req : req ? req.headers : null;

  const headerClientId = headers?.get("x-plaid-client-id");
  const headerSecret = headers?.get("x-plaid-secret");
  const headerEnv = headers?.get("x-plaid-env");

  if (headerClientId && headerSecret) {
    return {
      clientId: headerClientId.trim(),
      secret: headerSecret.trim(),
      env: (headerEnv || "sandbox").trim().toLowerCase(),
    };
  }

  // Fallback to server environment variables (e.g. local server development)
  const envConfig = getPlaidConfig();
  if (envConfig.clientId && envConfig.secret) {
    return envConfig;
  }

  return null;
}

/**
 * Creates a PlaidApi client using provided or extracted credentials.
 */
export function getPlaidClient(overrideConfig?: PlaidCredentials | null): PlaidApi {
  const cfg = overrideConfig || getPlaidCredentialsFromRequest();
  if (!cfg?.clientId || !cfg?.secret) {
    throw new Error("Plaid credentials are not configured. Provide them via request headers or server environment.");
  }

  const envKey = (cfg.env || "sandbox").toLowerCase();
  const basePath =
    envKey === "production"
      ? PlaidEnvironments.production
      : envKey === "development"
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

/**
 * Updates Plaid credentials in runtime memory and process.env (for tests or manual overrides).
 */
export function setPlaidRuntimeCredentials(clientId: string, secret: string, env: string = "sandbox") {
  runtimeOverrideClientId = clientId;
  runtimeOverrideSecret = secret;
  runtimeOverrideEnv = env;
  process.env.PLAID_CLIENT_ID = clientId;
  process.env.PLAID_SECRET = secret;
  process.env.PLAID_ENV = env;
}

/**
 * Persists Plaid credentials to .env.local file (for local development tooling).
 */
export function persistPlaidEnv(clientId: string, secret: string, env: string = "sandbox"): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  let content = "";
  if (fs.existsSync(envPath)) {
    content = fs.readFileSync(envPath, "utf-8");
  }

  const updates: Record<string, string> = {
    PLAID_CLIENT_ID: clientId,
    PLAID_SECRET: secret,
    PLAID_ENV: env,
  };

  let newContent = content;
  for (const [key, value] of Object.entries(updates)) {
    const regex = new RegExp(`^${key}=.*$`, "m");
    if (regex.test(newContent)) {
      newContent = newContent.replace(regex, `${key}=${value}`);
    } else {
      newContent = newContent.trim() ? `${newContent.trim()}\n${key}=${value}\n` : `${key}=${value}\n`;
    }
  }

  fs.writeFileSync(envPath, newContent, "utf-8");
}

/**
 * Verifies credentials by attempting to create a link token with Plaid.
 */
export async function verifyPlaidCredentials(clientId: string, secret: string, env: string = "sandbox") {
  const client = getPlaidClient({ clientId, secret, env });
  const response = await client.linkTokenCreate({
    user: {
      client_user_id: "verify_test_user",
    },
    client_name: "Ego PFM Verification",
    products: [Products.Transactions],
    optional_products: [Products.Liabilities],
    country_codes: [CountryCode.Us],
    language: "en",
  });
  return response.data;
}


export async function createPlaidLinkToken(
  userId: string = "user_default",
  credentials?: PlaidCredentials | null
) {
  const client = getPlaidClient(credentials);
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

export async function exchangePlaidPublicToken(
  publicToken: string,
  credentials?: PlaidCredentials | null
) {
  const client = getPlaidClient(credentials);
  const response = await client.itemPublicTokenExchange({
    public_token: publicToken,
  });

  return response.data;
}

export async function fetchPlaidAccounts(
  accessToken: string,
  credentials?: PlaidCredentials | null
) {
  const client = getPlaidClient(credentials);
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

export async function fetchPlaidLiabilities(
  accessToken: string,
  credentials?: PlaidCredentials | null
) {
  const client = getPlaidClient(credentials);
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
  cursor?: string | null,
  credentials?: PlaidCredentials | null
) {
  const client = getPlaidClient(credentials);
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
