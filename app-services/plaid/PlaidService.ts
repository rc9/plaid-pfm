import { fetchWithPlaidAuth } from "@/lib/client-plaid";
import type { SyncApiResponse } from "@/hooks/usePlaidSync";

export class PlaidClientService {
  async getConfig(): Promise<{ serverConfigured: boolean; clientId?: string }> {
    const res = await fetch("/api/plaid/config");
    if (!res.ok) {
      throw new Error("Failed to fetch Plaid configuration");
    }
    return res.json();
  }

  async createLinkToken(): Promise<{ link_token: string }> {
    const res = await fetchWithPlaidAuth("/api/plaid/create-link-token", {
      method: "POST",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to create Plaid link token");
    }
    return res.json();
  }

  async exchangePublicToken(publicToken: string, institutionId?: string, institutionName?: string): Promise<any> {
    const res = await fetchWithPlaidAuth("/api/plaid/exchange-public-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ public_token: publicToken, institution_id: institutionId, institution_name: institutionName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to exchange public token");
    }
    return res.json();
  }

  async sync(): Promise<SyncApiResponse> {
    const res = await fetchWithPlaidAuth("/api/plaid/sync", {
      method: "POST",
    });
    return res.json();
  }
}

export const plaidClientService = new PlaidClientService();
