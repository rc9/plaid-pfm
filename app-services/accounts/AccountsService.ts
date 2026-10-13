import type { Account } from "@/domains/accounts/models/Account";
import type { PlaidLink } from "@/domains/plaid/models/PlaidLink";

export interface AccountsResponse {
  accounts: Account[];
  links: PlaidLink[];
}

export class AccountsClientService {
  async fetchAccounts(): Promise<AccountsResponse> {
    const res = await fetch("/api/accounts");
    if (!res.ok) {
      throw new Error(`Failed to fetch accounts: ${res.statusText}`);
    }
    return res.json();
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
    return data.account;
  }
}

export const accountsClientService = new AccountsClientService();

export const updateAccountNameApi = (accountId: string, name: string): Promise<Account> =>
  accountsClientService.updateAccountName(accountId, name);
