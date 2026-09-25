import fs from "fs";
import path from "path";
import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from "plaid";

export interface PlaidCredentials {
  clientId: string;
  secret: string;
  env?: string;
}

let currentClientId = process.env.PLAID_CLIENT_ID || "";
let currentSecret = process.env.PLAID_SECRET || "";
let currentEnv = process.env.PLAID_ENV || "sandbox";

/**
 * Returns whether server environment variables (e.g. .env.local) configure Plaid keys.
 */
export function isServerPlaidConfigured(): boolean {
  const cid = (currentClientId || process.env.PLAID_CLIENT_ID || "").trim();
  const sec = (currentSecret || process.env.PLAID_SECRET || "").trim();
  return Boolean(cid && sec);
}

/**
 * Returns current Plaid configuration from server environment or runtime memory.
 */
export function getPlaidConfig(): PlaidCredentials {
  return {
    clientId: currentClientId || process.env.PLAID_CLIENT_ID || "",
    secret: currentSecret || process.env.PLAID_SECRET || "",
    env: currentEnv || process.env.PLAID_ENV || "sandbox",
  };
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
  currentClientId = clientId;
  currentSecret = secret;
  currentEnv = env;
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
    client_name: "Aura PFM Verification",
    products: [Products.Transactions],
    country_codes: [CountryCode.Us],
    language: "en",
  });
  return response.data;
}

/**
 * Backward-compatible proxy for legacy callers of plaidClient
 */
export const plaidClient = new Proxy({} as PlaidApi, {
  get(_target, prop: keyof PlaidApi) {
    const client = getPlaidClient();
    const value = client[prop];
    if (typeof value === "function") {
      return value.bind(client);
    }
    return value;
  },
});

export async function createPlaidLinkToken(
  userId: string = "user_default",
  credentials?: PlaidCredentials | null
) {
  const client = getPlaidClient(credentials);
  const response = await client.linkTokenCreate({
    user: {
      client_user_id: userId,
    },
    client_name: "Aura PFM",
    products: [Products.Transactions],
    country_codes: [CountryCode.Us],
    language: "en",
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
