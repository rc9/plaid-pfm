import { describe, it, expect } from "vitest";
import { getCategoryMeta, getAllHighLevelCategories } from "./categories";

describe("lib/categories - getCategoryMeta", () => {
  it("maps exact category IDs and names", () => {
    const food = getCategoryMeta("food");
    expect(food.id).toBe("food");
    expect(food.name).toBe("Food & Dining");

    const housing = getCategoryMeta("Housing & Utilities");
    expect(housing.id).toBe("housing");
  });

  it("maps Plaid PFC category prefixes", () => {
    const restaurant = getCategoryMeta("FOOD_AND_DRINK_RESTAURANT");
    expect(restaurant.id).toBe("food");

    const rent = getCategoryMeta("RENT_AND_UTILITIES");
    expect(rent.id).toBe("housing");

    const payroll = getCategoryMeta("INCOME_WAGES");
    expect(payroll.id).toBe("income");
  });

  it("maps keyword substrings", () => {
    const groceries = getCategoryMeta("Local Supermarket Groceries");
    expect(groceries.id).toBe("food");

    const uber = getCategoryMeta("Rideshare Uber Trip");
    expect(uber.id).toBe("transport");

    const flights = getCategoryMeta("United Airlines Flight");
    expect(flights.id).toBe("travel");
  });

  it("falls back to general category for unknown or empty input", () => {
    const empty = getCategoryMeta("");
    expect(empty.id).toBe("general");

    const nullInput = getCategoryMeta(null);
    expect(nullInput.id).toBe("general");

    const unknown = getCategoryMeta("XYZ_UNKNOWN_CATEGORY_123");
    expect(unknown.id).toBe("general");
  });
});

describe("lib/categories - getAllHighLevelCategories", () => {
  it("returns all high level categories", () => {
    const all = getAllHighLevelCategories();
    expect(Array.isArray(all)).toBe(true);
    expect(all.length).toBeGreaterThanOrEqual(10);
    const ids = all.map((c) => c.id);
    expect(ids).toContain("food");
    expect(ids).toContain("housing");
    expect(ids).toContain("transport");
    expect(ids).toContain("income");
  });
});
