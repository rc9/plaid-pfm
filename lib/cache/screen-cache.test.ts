import { describe, it, expect } from "vitest";
import { ScreenCache, screenCache } from "./screen-cache";

describe("ScreenCache - Core Lifecycle and Invalidation", () => {
  it("exports singleton screenCache instance", () => {
    expect(screenCache instanceof ScreenCache).toBe(true);
  });

  it("stores and retrieves screen data for a user", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "overview", { total: 100 });

    expect(cache.has("user_1", "overview")).toBe(true);
    expect(cache.get("user_1", "overview")).toEqual({ total: 100 });
    expect(cache.get("user_2", "overview")).toBeNull();
  });

  it("respects TTL expiration", async () => {
    const cache = new ScreenCache(50); // 50ms TTL
    cache.set("user_1", "stats", { val: 42 });

    expect(cache.has("user_1", "stats")).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(cache.has("user_1", "stats")).toBe(false);
    expect(cache.get("user_1", "stats")).toBeNull();
  });

  it("invalidates individual screens and whole users", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "stats", { s: 1 });
    cache.set("user_1", "accounts", { a: 1 });
    cache.set("user_2", "stats", { s: 2 });

    cache.invalidateScreen("user_1", "stats");
    expect(cache.get("user_1", "stats")).toBeNull();
    expect(cache.get("user_1", "accounts")).toEqual({ a: 1 });

    cache.invalidateUser("user_1");
    expect(cache.get("user_1", "accounts")).toBeNull();
    expect(cache.get("user_2", "stats")).toEqual({ s: 2 });

    cache.clear();
    expect(cache.get("user_2", "stats")).toBeNull();
  });

  it("invalidates screen prefixes", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "bills:2026-10", { month: "2026-10" });
    cache.set("user_1", "bills:2026-11", { month: "2026-11" });
    cache.set("user_1", "accounts", { accs: [] });

    cache.invalidateScreenPrefix("user_1", "bills:");
    expect(cache.get("user_1", "bills:2026-10")).toBeNull();
    expect(cache.get("user_1", "bills:2026-11")).toBeNull();
    expect(cache.get("user_1", "accounts")).toEqual({ accs: [] });
  });

  it("ensures immutability through structured clone isolation", () => {
    const cache = new ScreenCache();
    const original = { list: [1, 2, 3] };
    cache.set("user_1", "screen", original);

    const retrieved = cache.get<{ list: number[] }>("user_1", "screen");
    expect(retrieved).not.toBeNull();
    retrieved!.list.push(999);

    const fresh = cache.get<{ list: number[] }>("user_1", "screen");
    expect(fresh?.list).toEqual([1, 2, 3]);
  });

  it("allows services to mutate screens with updateUserScreens", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "dashboard", { count: 1 });
    cache.set("user_1", "settings", { theme: "dark" });

    const modified = cache.updateUserScreens<{ count?: number }>("user_1", (key, data) => {
      if (key === "dashboard" && data) {
        data.count = (data.count || 0) + 1;
      }
    });

    expect(modified).toBe(true);
    expect(cache.get("user_1", "dashboard")).toEqual({ count: 2 });
    expect(cache.get("user_1", "settings")).toEqual({ theme: "dark" });
  });

  it("retrieves screens matching prefix with getScreens", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "bills:2026-10", { m: 10 });
    cache.set("user_1", "bills:2026-11", { m: 11 });
    cache.set("user_1", "accounts", { a: 1 });

    const billsScreens = cache.getScreens("user_1", "bills:");
    expect(billsScreens.length).toBe(2);
    expect(billsScreens.map((s) => s.key).sort()).toEqual(["bills:2026-10", "bills:2026-11"]);
  });
});
