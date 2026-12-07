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

  it("loginWithPassword posts credentials and returns user", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, user: { id: "u1", email: "a@b.com" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.loginWithPassword("a@b.com", "secret-123");
    expect(res.success).toBe(true);
    expect(res.user?.id).toBe("u1");
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/password/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "a@b.com", password: "secret-123" }),
    });
  });

  it("registerWithPassword returns error payload when response is not ok", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: "Email already exists" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await service.registerWithPassword("a@b.com", "secret-123", "Alice");
    expect(res.success).toBe(false);
    expect(res.error).toBe("Email already exists");
  });
});
