import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage, PlaidStoredConfig } from "@/lib/pwa-storage";

const LOCAL_STORAGE_KEY = "aura_plaid_credentials";
export const SERVER_CONFIG_KEY = "aura_plaid_server_configured";
export const PLAID_CONFIG_EVENT = "aura_plaid_config_changed";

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

  window.dispatchEvent(new CustomEvent(PLAID_CONFIG_EVENT, { detail: { action: "save", config: enriched } }));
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

  window.dispatchEvent(new CustomEvent(PLAID_CONFIG_EVENT, { detail: { action: "clear" } }));
}

/**
 * Synchronously retrieves the last remembered server Plaid configuration status.
 * Returns true if server env vars were detected, false if not, or null if not yet determined.
 */
export function getRememberedServerPlaidStatus(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const cached = localStorage.getItem(SERVER_CONFIG_KEY);
    if (cached === "true") return true;
    if (cached === "false") return false;
  } catch {}
  return null;
}

/**
 * Queries the BE to check if Plaid is configured via server environment variables,
 * and remembers the result in localStorage and IndexedDB (when downloaded on phone).
 */
export async function checkServerPlaidConfig(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  try {
    const res = await fetch("/api/plaid/config");
    if (res.ok) {
      const data = await res.json();
      const serverConfigured = Boolean(data.serverConfigured || data.hasEnvVars);
      const prev = getRememberedServerPlaidStatus();

      localStorage.setItem(SERVER_CONFIG_KEY, serverConfigured ? "true" : "false");
      if (isDownloadedOnPhone()) {
        await pwaStorage.saveServerPlaidStatus(serverConfigured);
      }

      if (prev !== serverConfigured) {
        window.dispatchEvent(
          new CustomEvent(PLAID_CONFIG_EVENT, {
            detail: { action: "server_status", serverConfigured },
          })
        );
      }

      return serverConfigured;
    }
  } catch (err) {
    console.warn("Failed to check server Plaid config:", err);
  }

  // Fallback to remembered status if offline / network error
  const remembered = getRememberedServerPlaidStatus();
  if (remembered !== null) return remembered;

  if (isDownloadedOnPhone()) {
    const idbStatus = await pwaStorage.getServerPlaidStatus();
    if (idbStatus !== null) return idbStatus;
  }

  return false;
}

/**
 * Synchronously checks if Plaid is configured (either remembered from server env or local storage)
 * for immediate, flicker-free initial UI rendering.
 */
export function isPlaidConfiguredLocally(): boolean {
  if (typeof window === "undefined") return false;

  // 1. Remembered server env configuration
  if (getRememberedServerPlaidStatus() === true) {
    return true;
  }

  // 2. Client-side BYOK in localStorage
  try {
    const item = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (item) {
      const parsed = JSON.parse(item);
      if (parsed.clientId?.trim() && parsed.secret?.trim()) {
        return true;
      }
    }
  } catch {}

  return false;
}

/**
 * Asynchronously checks if Plaid is configured (from local BYOK storage or server env vars).
 */
export async function isPlaidConfigured(): Promise<boolean> {
  const local = await getClientPlaidConfig();
  if (local?.clientId && local?.secret) {
    return true;
  }

  return await checkServerPlaidConfig();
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
