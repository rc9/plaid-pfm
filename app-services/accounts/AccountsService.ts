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
}

export const accountsClientService = new AccountsClientService();
