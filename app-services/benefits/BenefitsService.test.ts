import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { BenefitsClientService } from "./BenefitsService";

describe("BenefitsClientService", () => {
  let service: BenefitsClientService;

  beforeEach(() => {
    service = new BenefitsClientService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("getBenefits returns dashboard data on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ cards: [], totalRealizedRounded: 250, totalTargetRounded: 500 }),
      })
    );

    const res = await service.getBenefits();
    expect(res.totalRealizedRounded).toBe(250);
    expect(res.totalTargetRounded).toBe(500);
  });

  it("reloadBenefits issues POST request", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ cards: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await service.reloadBenefits();
    expect(fetchMock).toHaveBeenCalledWith("/api/benefits", {
      method: "POST",
    });
  });
});
