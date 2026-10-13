import { Account } from "@/lib/db/types";

/**
 * Client-side API caller for updating an account name.
 * Encapsulates the network request so view components remain decoupled from API fetch calls.
 */
export async function updateAccountNameApi(accountId: string, name: string): Promise<Account> {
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
