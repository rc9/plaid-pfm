import fs from "fs";
import path from "path";
import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from "plaid";

let currentClientId = process.env.PLAID_CLIENT_ID || "";
let currentSecret = process.env.PLAID_SECRET || "";
let currentEnv = process.env.PLAID_ENV || "sandbox";

/**
 * Returns current Plaid configuration.
 */
export function getPlaidConfig() {
  return {
    clientId: currentClientId || process.env.PLAID_CLIENT_ID || "",
    secret: currentSecret || process.env.PLAID_SECRET || "",
    env: currentEnv || process.env.PLAID_ENV || "sandbox",
  };
}

/**
 * Creates or retrieves a PlaidApi client using active or custom credentials.
 */
export function getPlaidClient(overrideConfig?: { clientId?: string; secret?: string; env?: string }) {
  const cfg = overrideConfig || getPlaidConfig();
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
 * Updates Plaid credentials in runtime memory and process.env.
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
 * Persists Plaid credentials to .env.local file.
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

export async function createPlaidLinkToken(userId: string = "user_default") {
  const client = getPlaidClient();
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

export async function syncPlaidTransactions(accessToken: string, cursor?: string | null) {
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
