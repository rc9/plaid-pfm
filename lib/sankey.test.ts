import { describe, it, expect } from "vitest";
import { computeSankeyLayout, buildRibbonPath, getCategoryColor } from "./sankey";

describe("Sankey Engine - buildRibbonPath", () => {
  it("generates valid SVG cubic bezier closed path", () => {
    const path = buildRibbonPath(50, 100, 140, 300, 80, 120);
    expect(path.startsWith("M 50 100")).toBe(true);
    expect(path.includes("C 175 100, 175 80, 300 80")).toBe(true);
    expect(path.includes("L 300 120")).toBe(true);
    expect(path.includes("C 175 120, 175 140, 50 140")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
  });
});

describe("Sankey Engine - computeSankeyLayout Surplus Scenario", () => {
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

  it("conserves flow pool and surplus indicators", () => {
    expect(layout.totalFlow).toBe(6500);
    expect(layout.isSurplus).toBe(true);
    expect(layout.savingsRate).toBe(38);
    expect(layout.periodLabel).toBe("October 2026");
  });

  it("allocates Column 0 (sources), Column 1 (pool), and Column 2 (destinations)", () => {
    const col0 = layout.nodes.filter((n) => n.column === 0);
    const col1 = layout.nodes.filter((n) => n.column === 1);
    const col2 = layout.nodes.filter((n) => n.column === 2);

    expect(col0.length).toBe(2); // Salary, Dividends
    expect(col1.length).toBe(1); // Center pool
    expect(col2.length).toBe(4); // Housing, Food, Shopping, Net Savings

    // Check conservation: col0 sum == col1 amount == col2 sum == totalFlow
    const sumCol0 = col0.reduce((s, n) => s + n.amount, 0);
    const sumCol2 = col2.reduce((s, n) => s + n.amount, 0);

    expect(sumCol0).toBe(6500);
    expect(col1[0].amount).toBe(6500);
    expect(sumCol2).toBe(6500);

    // Verify Net Savings exists on Column 2
    const savingsNode = col2.find((n) => n.type === "savings");
    expect(savingsNode).toBeDefined();
    expect(savingsNode?.amount).toBe(2500);
  });

  it("computes balanced flow links", () => {
    expect(layout.links.length).toBe(6); // 2 in + 4 out

    const inLinks = layout.links.filter((l) => l.targetId === "pool-center");
    const outLinks = layout.links.filter((l) => l.sourceId === "pool-center");

    expect(inLinks.length).toBe(2);
    expect(outLinks.length).toBe(4);

    const sumIn = inLinks.reduce((s, l) => s + l.amount, 0);
    const sumOut = outLinks.reduce((s, l) => s + l.amount, 0);

    expect(sumIn).toBe(6500);
    expect(sumOut).toBe(6500);

    // Every link has valid pathData and distinct gradientId
    for (const link of layout.links) {
      expect(link.pathData.startsWith("M")).toBe(true);
      expect(link.pathData.endsWith("Z")).toBe(true);
      expect(link.gradientId).toBeDefined();
    }
  });
});

describe("Sankey Engine - computeSankeyLayout Deficit Scenario", () => {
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

  it("adds Savings Drawdown node to balance deficit flow", () => {
    expect(layout.totalFlow).toBe(4500);
    expect(layout.isSurplus).toBe(false);
    expect(layout.savingsRate).toBe(0);

    const col0 = layout.nodes.filter((n) => n.column === 0);
    const col2 = layout.nodes.filter((n) => n.column === 2);

    const drawdownNode = col0.find((n) => n.type === "drawdown");
    expect(drawdownNode).toBeDefined();
    expect(drawdownNode?.amount).toBe(1500);

    // Verify flow balances
    const sumCol0 = col0.reduce((s, n) => s + n.amount, 0);
    const sumCol2 = col2.reduce((s, n) => s + n.amount, 0);

    expect(sumCol0).toBe(4500);
    expect(sumCol2).toBe(4500);

    // No savings node when in deficit
    expect(col2.some((n) => n.type === "savings")).toBe(false);
  });
});

describe("Sankey Engine - Empty / Zero Flow", () => {
  it("returns empty nodes and links without error when flow is 0", () => {
    const layout = computeSankeyLayout({
      inflow: 0,
      outflow: 0,
      net: 0,
    });

    expect(layout.totalFlow).toBe(0);
    expect(layout.nodes.length).toBe(0);
    expect(layout.links.length).toBe(0);
  });
});

describe("Sankey Engine - Column Coordinates & Mobile Dimensions", () => {
  it("exports valid column x-coordinates on desktop and mobile", () => {
    const desktopLayout = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 860,
      paddingLeft: 140,
      paddingRight: 155,
    });

    expect(desktopLayout.col0_x).toBe(140);
    expect(desktopLayout.col2_x).toBe(860 - 155 - 14);
    expect(desktopLayout.col1_x).toBeGreaterThan(desktopLayout.col0_x);
    expect(desktopLayout.col1_x).toBeLessThan(desktopLayout.col2_x);

    const mobileLayout = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 420,
      paddingLeft: 88,
      paddingRight: 96,
    });

    expect(mobileLayout.col0_x).toBe(88);
    expect(mobileLayout.col2_x).toBe(420 - 96 - 14);
    expect(mobileLayout.col1_x).toBeGreaterThan(mobileLayout.col0_x);
    expect(mobileLayout.col1_x).toBeLessThan(mobileLayout.col2_x);
    expect(mobileLayout.width).toBe(420);

    const stretchedDesktop = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 860,
      paddingLeft: 20,
      paddingRight: 155,
    });
    expect(stretchedDesktop.col0_x).toBe(20);
    expect(stretchedDesktop.nodes[0].x).toBe(20);

    const stretchedMobile = computeSankeyLayout({
      inflow: 5000,
      outflow: 3000,
      net: 2000,
      width: 420,
      paddingLeft: 18,
      paddingRight: 96,
    });
    expect(stretchedMobile.col0_x).toBe(18);
    expect(stretchedMobile.nodes[0].x).toBe(18);
  });
});

describe("Sankey Engine - getCategoryColor", () => {
  it("returns known colors and falls back consistently", () => {
    expect(getCategoryColor("Food & Dining", "outflow", 0)).toBe("#EC4899");
    expect(getCategoryColor("Housing & Rent", "outflow", 0)).toBe("#6366F1");
    expect(getCategoryColor("Salary", "inflow", 0)).toBe("#10B981");

    const fallbackIn = getCategoryColor("Unknown Income", "inflow", 0);
    const fallbackOut = getCategoryColor("Unknown Expense", "outflow", 0);

    expect(fallbackIn.startsWith("#")).toBe(true);
    expect(fallbackOut.startsWith("#")).toBe(true);
  });
});
