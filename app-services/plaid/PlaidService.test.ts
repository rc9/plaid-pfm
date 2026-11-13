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

  it("getConfig returns configuration on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ serverConfigured: true, clientId: "cid" }),
      })
    );

    const res = await service.getConfig();
    expect(res.serverConfigured).toBe(true);
    expect(res.clientId).toBe("cid");
  });

  it("getConfig throws when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
      })
    );

    await expect(service.getConfig()).rejects.toThrow(/Failed to fetch Plaid configuration/);
  });
});
