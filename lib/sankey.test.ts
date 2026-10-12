import test from "node:test";
import assert from "node:assert/strict";
import { computeSankeyLayout, buildRibbonPath, getCategoryColor } from "./sankey";

test("Sankey Engine - buildRibbonPath", async (t) => {
  await t.test("generates valid SVG cubic bezier closed path", () => {
    const path = buildRibbonPath(50, 100, 140, 300, 80, 120);
    assert.ok(path.startsWith("M 50 100"));
    assert.ok(path.includes("C 175 100, 175 80, 300 80"));
    assert.ok(path.includes("L 300 120"));
    assert.ok(path.includes("C 175 120, 175 140, 50 140"));
    assert.ok(path.endsWith("Z"));
  });
});

test("Sankey Engine - computeSankeyLayout Surplus Scenario", async (t) => {
  const layout = computeSankeyLayout({
    inflow: 6500,
    outflow: 4000,
    net: 2500,
    inflowCategories: [
      { name: "Salary", amount: 6000 },
      { name: "Dividends", amount: 500 },
    ],
    outflowCategories: [
      { name: "Housing", amount: 2000 },
      { name: "Food & Dining", amount: 1200 },
      { name: "Shopping", amount: 800 },
    ],
    periodLabel: "October 2026",
  });

  await t.test("conserves flow pool and surplus indicators", () => {
    assert.equal(layout.totalFlow, 6500);
    assert.equal(layout.isSurplus, true);
    assert.equal(layout.savingsRate, 38);
    assert.equal(layout.periodLabel, "October 2026");
  });

  await t.test("allocates Column 0 (sources), Column 1 (pool), and Column 2 (destinations)", () => {
    const col0 = layout.nodes.filter((n) => n.column === 0);
    const col1 = layout.nodes.filter((n) => n.column === 1);
    const col2 = layout.nodes.filter((n) => n.column === 2);

    assert.equal(col0.length, 2); // Salary, Dividends
    assert.equal(col1.length, 1); // Center pool
    assert.equal(col2.length, 4); // Housing, Food, Shopping, Net Savings

    // Check conservation: col0 sum == col1 amount == col2 sum == totalFlow
    const sumCol0 = col0.reduce((s, n) => s + n.amount, 0);
    const sumCol2 = col2.reduce((s, n) => s + n.amount, 0);

    assert.equal(sumCol0, 6500);
    assert.equal(col1[0].amount, 6500);
    assert.equal(sumCol2, 6500);

    // Verify Net Savings exists on Column 2
    const savingsNode = col2.find((n) => n.type === "savings");
    assert.ok(savingsNode);
    assert.equal(savingsNode?.amount, 2500);
  });

  await t.test("computes balanced flow links", () => {
    assert.equal(layout.links.length, 6); // 2 in + 4 out

    const inLinks = layout.links.filter((l) => l.targetId === "pool-center");
    const outLinks = layout.links.filter((l) => l.sourceId === "pool-center");

    assert.equal(inLinks.length, 2);
    assert.equal(outLinks.length, 4);

    const sumIn = inLinks.reduce((s, l) => s + l.amount, 0);
    const sumOut = outLinks.reduce((s, l) => s + l.amount, 0);

    assert.equal(sumIn, 6500);
    assert.equal(sumOut, 6500);

    // Every link has valid pathData and distinct gradientId
    for (const link of layout.links) {
      assert.ok(link.pathData.startsWith("M"));
      assert.ok(link.pathData.endsWith("Z"));
      assert.ok(link.gradientId);
    }
  });
});

test("Sankey Engine - computeSankeyLayout Deficit Scenario", async (t) => {
  const layout = computeSankeyLayout({
    inflow: 3000,
    outflow: 4500,
    net: -1500,
    inflowCategories: [{ name: "Payroll", amount: 3000 }],
    outflowCategories: [
      { name: "Housing", amount: 2500 },
      { name: "Travel", amount: 2000 },
    ],
  });

  await t.test("adds Savings Drawdown node to balance deficit flow", () => {
    assert.equal(layout.totalFlow, 4500);
    assert.equal(layout.isSurplus, false);
    assert.equal(layout.savingsRate, 0);

    const col0 = layout.nodes.filter((n) => n.column === 0);
    const col2 = layout.nodes.filter((n) => n.column === 2);

    const drawdownNode = col0.find((n) => n.type === "drawdown");
    assert.ok(drawdownNode);
    assert.equal(drawdownNode?.amount, 1500);

    // Verify flow balances
    const sumCol0 = col0.reduce((s, n) => s + n.amount, 0);
    const sumCol2 = col2.reduce((s, n) => s + n.amount, 0);

    assert.equal(sumCol0, 4500);
    assert.equal(sumCol2, 4500);

    // No savings node when in deficit
    assert.equal(col2.some((n) => n.type === "savings"), false);
  });
});

test("Sankey Engine - Empty / Zero Flow", async (t) => {
  await t.test("returns empty nodes and links without error when flow is 0", () => {
    const layout = computeSankeyLayout({
      inflow: 0,
      outflow: 0,
      net: 0,
    });

    assert.equal(layout.totalFlow, 0);
    assert.equal(layout.nodes.length, 0);
    assert.equal(layout.links.length, 0);
  });
});

test("Sankey Engine - Column Coordinates & Mobile Dimensions", async (t) => {
  await t.test("exports valid column x-coordinates on desktop and mobile", () => {
    const desktopLayout = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 860,
      paddingLeft: 140,
      paddingRight: 155,
    });

    assert.equal(desktopLayout.col0_x, 140);
    assert.equal(desktopLayout.col2_x, 860 - 155 - 14);
    assert.ok(desktopLayout.col1_x > desktopLayout.col0_x && desktopLayout.col1_x < desktopLayout.col2_x);

    const mobileLayout = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 420,
      paddingLeft: 88,
      paddingRight: 96,
    });

    assert.equal(mobileLayout.col0_x, 88);
    assert.equal(mobileLayout.col2_x, 420 - 96 - 14);
    assert.ok(mobileLayout.col1_x > mobileLayout.col0_x && mobileLayout.col1_x < mobileLayout.col2_x);
    assert.equal(mobileLayout.width, 420);

    const stretchedDesktop = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 860,
      paddingLeft: 20,
      paddingRight: 155,
    });
    assert.equal(stretchedDesktop.col0_x, 20);
    assert.equal(stretchedDesktop.nodes[0].x, 20);

    const stretchedMobile = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 420,
      paddingLeft: 18,
      paddingRight: 96,
    });
    assert.equal(stretchedMobile.col0_x, 18);
    assert.equal(stretchedMobile.nodes[0].x, 18);
  });
});

test("Sankey Engine - getCategoryColor", async (t) => {
  await t.test("returns known colors and falls back consistently", () => {
    assert.equal(getCategoryColor("Food & Dining", "outflow", 0), "#EC4899");
    assert.equal(getCategoryColor("Housing & Rent", "outflow", 0), "#6366F1");
    assert.equal(getCategoryColor("Salary", "inflow", 0), "#10B981");

    const fallbackIn = getCategoryColor("Unknown Income", "inflow", 0);
    const fallbackOut = getCategoryColor("Unknown Expense", "outflow", 0);

    assert.ok(fallbackIn.startsWith("#"));
    assert.ok(fallbackOut.startsWith("#"));
  });
});
