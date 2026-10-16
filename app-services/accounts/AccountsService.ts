import type { Account } from "@/domains/accounts/models/Account";
import type { PlaidLink } from "@/domains/plaid/models/PlaidLink";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";

export interface AccountsResponse {
  accounts: Account[];
  links: PlaidLink[];
}

export class AccountsClientService {
  async fetchAccounts(): Promise<AccountsResponse> {
    try {
      const res = await fetch("/api/accounts");
      if (!res.ok) {
        throw new Error(`Failed to fetch accounts: ${res.statusText}`);
      }
      const data: AccountsResponse = await res.json();
      if (typeof window !== "undefined" && isDownloadedOnPhone()) {
        await pwaStorage.saveAccountsResponse(data);
      }
      return data;
    } catch (err) {
      if (typeof window !== "undefined" && isDownloadedOnPhone()) {
        const cached = await pwaStorage.getAccountsResponse();
        if (cached) return cached;
      }
      throw err;
    }
  }

  async updateAccountName(accountId: string, name: string): Promise<Account> {
    const res = await fetch(`/api/accounts/${encodeURIComponent(accountId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to update account name");
    }

    const data = await res.json();
    if (typeof window !== "undefined" && isDownloadedOnPhone()) {
      await pwaStorage.invalidateAccount(accountId);
    }
    return data.account;
  }
}

export const accountsClientService = new AccountsClientService();

export const updateAccountNameApi = (accountId: string, name: string): Promise<Account> =>
  accountsClientService.updateAccountName(accountId, name);

