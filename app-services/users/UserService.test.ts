import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { UserClientService } from "./UserService";

describe("UserClientService", () => {
  let service: UserClientService;

  beforeEach(() => {
    service = new UserClientService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("getSession returns user on successful fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ user: { id: "u1", email: "test@example.com" } }),
      })
    );

    const res = await service.getSession();
    expect(res.user?.id).toBe("u1");
    expect(res.user?.email).toBe("test@example.com");
  });

  it("getSession returns user: null when fetch response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
      })
    );

    const res = await service.getSession();
    expect(res.user).toBeNull();
  });

  it("logout calls /api/auth/logout with POST", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    const success = await service.logout();
    expect(success).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", {
      method: "POST",
    });
  });
});
