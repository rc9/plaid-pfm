import test from "node:test";
import assert from "node:assert/strict";
import { getCategoryMeta, getAllHighLevelCategories } from "./categories";

test("lib/categories - getCategoryMeta", async (t) => {
  await t.test("maps exact category IDs and names", () => {
    const food = getCategoryMeta("food");
    assert.equal(food.id, "food");
    assert.equal(food.name, "Food & Dining");

    const housing = getCategoryMeta("Housing & Utilities");
    assert.equal(housing.id, "housing");
  });

  await t.test("maps Plaid PFC category prefixes", () => {
    const restaurant = getCategoryMeta("FOOD_AND_DRINK_RESTAURANT");
    assert.equal(restaurant.id, "food");

    const rent = getCategoryMeta("RENT_AND_UTILITIES");
    assert.equal(rent.id, "housing");

    const payroll = getCategoryMeta("INCOME_WAGES");
    assert.equal(payroll.id, "income");
  });

  await t.test("maps keyword substrings", () => {
    const groceries = getCategoryMeta("Local Supermarket Groceries");
    assert.equal(groceries.id, "food");

    const uber = getCategoryMeta("Rideshare Uber Trip");
    assert.equal(uber.id, "transport");

    const flights = getCategoryMeta("United Airlines Flight");
    assert.equal(flights.id, "travel");
  });

  await t.test("falls back to general category for unknown or empty input", () => {
    const empty = getCategoryMeta("");
    assert.equal(empty.id, "general");

    const nullInput = getCategoryMeta(null);
    assert.equal(nullInput.id, "general");

    const unknown = getCategoryMeta("XYZ_UNKNOWN_CATEGORY_123");
    assert.equal(unknown.id, "general");
  });
});

test("lib/categories - getAllHighLevelCategories", () => {
  const all = getAllHighLevelCategories();
  assert.ok(Array.isArray(all));
  assert.ok(all.length >= 10);
  const ids = all.map((c) => c.id);
  assert.ok(ids.includes("food"));
  assert.ok(ids.includes("housing"));
  assert.ok(ids.includes("transport"));
  assert.ok(ids.includes("income"));
});
