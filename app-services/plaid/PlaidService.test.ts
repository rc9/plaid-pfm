import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PlaidClientService } from "./PlaidService";

describe("PlaidClientService", () => {
  let service: PlaidClientService;

  beforeEach(() => {
    service = new PlaidClientService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("createLinkToken returns link_token on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ link_token: "link-sandbox-123" }),
      })
    );

    const res = await service.createLinkToken();
    expect(res.link_token).toBe("link-sandbox-123");
  });

  it("createLinkToken throws when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Plaid credentials not configured" }),
      })
    );

    await expect(service.createLinkToken()).rejects.toThrow(/Plaid credentials not configured/);
  });

  it("sync posts to /api/plaid/sync and returns response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, synced: { added: 1, modified: 0, removed: 0 } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.sync();
    expect(fetchMock).toHaveBeenCalledWith("/api/plaid/sync", { method: "POST" });
    expect(res.success).toBe(true);
  });
});
