import {Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products} from "plaid";

const PLAID_CLIENT_ID = process.env.PLAID_CLIENT_ID || "";
const PLAID_SECRET = process.env.PLAID_SECRET || "";
const PLAID_ENV = process.env.PLAID_ENV || "sandbox";

const configuration = new Configuration({
  basePath: PlaidEnvironments[PLAID_ENV] || PlaidEnvironments.sandbox,
  baseOptions: {
    headers: {
      "PLAID-CLIENT-ID": PLAID_CLIENT_ID,
      "PLAID-SECRET": PLAID_SECRET,
    },
  },
});

export const plaidClient = new PlaidApi(configuration);

export async function createPlaidLinkToken(userId: string = "user_default") {
  const response = await plaidClient.linkTokenCreate({
    user: {
      client_user_id: userId,
    },
    client_name: "Open Source PFM",
    products: [Products.Transactions, Products.Assets, Products.Income, Products.Investments, Products.Liabilities],
    country_codes: [CountryCode.Us],
    language: "en",
  });

  return response.data;
}

export async function exchangePlaidPublicToken(publicToken: string) {
  const response = await plaidClient.itemPublicTokenExchange({
    public_token: publicToken,
  });

  return response.data;
}

export async function fetchPlaidAccounts(accessToken: string) {
  const response = await plaidClient.accountsGet({
    access_token: accessToken,
  });

  return response.data;
}

export async function syncPlaidTransactions(accessToken: string, cursor?: string | null) {
  let hasMore = true;
  let nextCursor = cursor || undefined;
  const added: any[] = [];
  const modified: any[] = [];
  const removed: any[] = [];

  while (hasMore) {
    const response = await plaidClient.transactionsSync({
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
