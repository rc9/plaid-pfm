import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockRequireAuth = vi.fn();
const mockEvaluateAllUserBenefits = vi.fn();
const mockEnsureMissingUserBenefitStates = vi.fn();
const mockCheckAndReloadUserBenefits = vi.fn();
const mockGetEvaluatedBenefitsDashboard = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  requireAuth: (...args: any[]) => mockRequireAuth(...args),
}));

vi.mock("@/services", () => ({
  benefitsService: {
    evaluateAllUserBenefits: (...args: any[]) => mockEvaluateAllUserBenefits(...args),
    ensureMissingUserBenefitStates: (...args: any[]) => mockEnsureMissingUserBenefitStates(...args),
    checkAndReloadUserBenefits: (...args: any[]) => mockCheckAndReloadUserBenefits(...args),
    getEvaluatedBenefitsDashboard: (...args: any[]) => mockGetEvaluatedBenefitsDashboard(...args),
  },
}));

import { GET, POST } from "./route";
import { screenCache } from "@/lib/cache/screen-cache";

describe("/api/benefits route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    screenCache.clear();
    mockRequireAuth.mockResolvedValue({ user: { id: "user_1" } });
    mockEnsureMissingUserBenefitStates.mockResolvedValue({
      checked: true,
      populated: false,
      populatedAccountIds: [],
    });
    mockEvaluateAllUserBenefits.mockResolvedValue(undefined);
    mockGetEvaluatedBenefitsDashboard.mockResolvedValue({
      totalRealizedRounded: 25,
      totalTargetRounded: 100,
      realizedPercentage: 25,
      activePerksCount: 1,
      completedPerksCount: 0,
      expiringThisMonthCount: 0,
      cards: [],
      lastSyncedAt: null,
    });
  });

  it("GET ensures only missing benefit rows and does not trigger full reload or timestamp check", async () => {
    const req = new NextRequest("http://localhost:3000/api/benefits");
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.totalRealizedRounded).toBe(25);
    expect(mockEnsureMissingUserBenefitStates).toHaveBeenCalledWith("user_1");
    expect(mockCheckAndReloadUserBenefits).not.toHaveBeenCalled();
    expect(mockEvaluateAllUserBenefits).not.toHaveBeenCalled();
    expect(mockGetEvaluatedBenefitsDashboard).toHaveBeenCalledWith("user_1");
  });

  it("GET with recalculate=true runs full evaluateAllUserBenefits", async () => {
    const req = new NextRequest("http://localhost:3000/api/benefits?recalculate=true");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockEvaluateAllUserBenefits).toHaveBeenCalledWith("user_1");
    expect(mockEnsureMissingUserBenefitStates).not.toHaveBeenCalled();
    expect(mockGetEvaluatedBenefitsDashboard).toHaveBeenCalledWith("user_1");
  });

  it("POST runs full evaluateAllUserBenefits and returns updated dashboard", async () => {
    const req = new NextRequest("http://localhost:3000/api/benefits", { method: "POST" });
    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mockEvaluateAllUserBenefits).toHaveBeenCalledWith("user_1");
    expect(mockGetEvaluatedBenefitsDashboard).toHaveBeenCalledWith("user_1");
  });
});
