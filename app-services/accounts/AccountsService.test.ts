import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AccountsClientService, updateAccountNameApi } from "./AccountsService";

describe("AccountsClientService", () => {
  let service: AccountsClientService;

  beforeEach(() => {
    service = new AccountsClientService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("fetchAccounts returns accounts and links on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ accounts: [{ id: "acc1", name: "Checking" }], links: [] }),
      })
    );

    const res = await service.fetchAccounts();
    expect(res.accounts.length).toBe(1);
    expect(res.accounts[0].name).toBe("Checking");
  });

  it("fetchAccounts throws on error response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        statusText: "Unauthorized",
      })
    );

    await expect(service.fetchAccounts()).rejects.toThrow(/Failed to fetch accounts/);
  });

  it("updateAccountName sends PATCH request and returns updated account", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ account: { id: "acc1", name: "Renamed Account" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const updated = await service.updateAccountName("acc1", "  Renamed Account  ");
    expect(fetchMock).toHaveBeenCalledWith("/api/accounts/acc1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Renamed Account" }),
    });
    expect(updated.name).toBe("Renamed Account");
  });

  it("updateAccountName throws when response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Account not found" }),
      })
    );

    await expect(service.updateAccountName("acc_invalid", "New Name")).rejects.toThrow(/Account not found/);
  });

  it("updateAccountNameApi helper delegates to accountsClientService", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ account: { id: "acc1", name: "Delegated Name" } }),
      })
    );

    const updated = await updateAccountNameApi("acc1", "Delegated Name");
    expect(updated.name).toBe("Delegated Name");
  });
});
