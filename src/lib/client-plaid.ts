import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage, PlaidStoredConfig } from "@/lib/pwa-storage";

const LOCAL_STORAGE_KEY = "aura_plaid_credentials";

/**
 * Saves Plaid BYOK credentials locally on the client.
 * Uses IndexedDB when in phone PWA mode, and localStorage as browser-wide storage.
 */
export async function saveClientPlaidConfig(config: PlaidStoredConfig): Promise<void> {
  if (typeof window === "undefined") return;

  const enriched: PlaidStoredConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(enriched));
  } catch (err) {
    console.warn("Failed to save credentials to localStorage:", err);
  }

  if (isDownloadedOnPhone()) {
    await pwaStorage.savePlaidConfig(enriched);
  }
}

/**
 * Retrieves client-stored Plaid BYOK credentials.
 */
export async function getClientPlaidConfig(): Promise<PlaidStoredConfig | null> {
  if (typeof window === "undefined") return null;

  // On phone PWA, check IndexedDB first
  if (isDownloadedOnPhone()) {
    const idbConfig = await pwaStorage.getPlaidConfig();
    if (idbConfig?.clientId && idbConfig?.secret) {
      return idbConfig;
    }
  }

  // Fallback to localStorage
  try {
    const item = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (item) {
      const parsed: PlaidStoredConfig = JSON.parse(item);
      if (parsed.clientId && parsed.secret) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn("Failed to read credentials from localStorage:", err);
  }

  return null;
}

/**
 * Clears client-stored Plaid credentials.
 */
export async function clearClientPlaidConfig(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {}
}

/**
 * Builds HTTP headers containing Plaid BYOK credentials from client storage.
 */
export async function getPlaidAuthHeaders(): Promise<Record<string, string>> {
  const config = await getClientPlaidConfig();
  if (config?.clientId && config?.secret) {
    return {
      "x-plaid-client-id": config.clientId,
      "x-plaid-secret": config.secret,
      "x-plaid-env": config.environment || "sandbox",
    };
  }
  return {};
}

/**
 * Executes a fetch request with client Plaid BYOK credentials injected as headers.
 */
export async function fetchWithPlaidAuth(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const authHeaders = await getPlaidAuthHeaders();

  const headers = new Headers(init?.headers);
  for (const [key, value] of Object.entries(authHeaders)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
