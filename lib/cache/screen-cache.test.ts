import test from "node:test";
import assert from "node:assert/strict";
import { ScreenCache, screenCache } from "./screen-cache";

test("ScreenCache - Core Lifecycle and Invalidation", async (t) => {
  await t.test("exports singleton screenCache instance", () => {
    assert.ok(screenCache instanceof ScreenCache);
  });

  await t.test("stores and retrieves screen data for a user", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "overview", { total: 100 });

    assert.equal(cache.has("user_1", "overview"), true);
    assert.deepEqual(cache.get("user_1", "overview"), { total: 100 });
    assert.equal(cache.get("user_2", "overview"), null);
  });

  await t.test("respects TTL expiration", async () => {
    const cache = new ScreenCache(50); // 50ms TTL
    cache.set("user_1", "stats", { val: 42 });

    assert.equal(cache.has("user_1", "stats"), true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(cache.has("user_1", "stats"), false);
    assert.equal(cache.get("user_1", "stats"), null);
  });

  await t.test("invalidates individual screens and whole users", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "stats", { s: 1 });
    cache.set("user_1", "accounts", { a: 1 });
    cache.set("user_2", "stats", { s: 2 });

    cache.invalidateScreen("user_1", "stats");
    assert.equal(cache.get("user_1", "stats"), null);
    assert.deepEqual(cache.get("user_1", "accounts"), { a: 1 });

    cache.invalidateUser("user_1");
    assert.equal(cache.get("user_1", "accounts"), null);
    assert.deepEqual(cache.get("user_2", "stats"), { s: 2 });

    cache.clear();
    assert.equal(cache.get("user_2", "stats"), null);
  });

  await t.test("invalidates screen prefixes", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "bills:2026-10", { month: "2026-10" });
    cache.set("user_1", "bills:2026-11", { month: "2026-11" });
    cache.set("user_1", "accounts", { accs: [] });

    cache.invalidateScreenPrefix("user_1", "bills:");
    assert.equal(cache.get("user_1", "bills:2026-10"), null);
    assert.equal(cache.get("user_1", "bills:2026-11"), null);
    assert.deepEqual(cache.get("user_1", "accounts"), { accs: [] });
  });

  await t.test("ensures immutability through structured clone isolation", () => {
    const cache = new ScreenCache();
    const original = { list: [1, 2, 3] };
    cache.set("user_1", "screen", original);

    const retrieved = cache.get<{ list: number[] }>("user_1", "screen");
    assert.ok(retrieved);
    retrieved.list.push(999);

    const fresh = cache.get<{ list: number[] }>("user_1", "screen");
    assert.deepEqual(fresh?.list, [1, 2, 3]);
  });

  await t.test("allows services to mutate screens with updateUserScreens", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "dashboard", { count: 1 });
    cache.set("user_1", "settings", { theme: "dark" });

    const modified = cache.updateUserScreens<{ count?: number }>("user_1", (key, data) => {
      if (key === "dashboard" && data) {
        data.count = (data.count || 0) + 1;
      }
    });

    assert.equal(modified, true);
    assert.deepEqual(cache.get("user_1", "dashboard"), { count: 2 });
    assert.deepEqual(cache.get("user_1", "settings"), { theme: "dark" });
  });

  await t.test("retrieves screens matching prefix with getScreens", () => {
    const cache = new ScreenCache();
    cache.set("user_1", "bills:2026-10", { m: 10 });
    cache.set("user_1", "bills:2026-11", { m: 11 });
    cache.set("user_1", "accounts", { a: 1 });

    const billsScreens = cache.getScreens("user_1", "bills:");
    assert.equal(billsScreens.length, 2);
    assert.deepEqual(billsScreens.map((s) => s.key).sort(), ["bills:2026-10", "bills:2026-11"]);
  });
});
