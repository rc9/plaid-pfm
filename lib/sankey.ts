/**
 * Sankey Diagram Computation Engine for Personal Finance Cashflow
 * Computes nodes, balanced flow ribbons, and cubic bezier paths for SVG rendering.
 */

export type SankeyNodeType = "inflow" | "pool" | "outflow" | "savings" | "drawdown";

export interface SankeyCategoryItem {
  name: string;
  amount: number;
  icon?: string;
  percentage?: number;
  color?: string;
}

export interface SankeyComputeInput {
  inflow: number;
  outflow: number;
  net: number;
  inflowCategories?: SankeyCategoryItem[];
  outflowCategories?: SankeyCategoryItem[];
  periodLabel?: string;
  width?: number;
  height?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
}

export interface SankeyNode {
  id: string;
  type: SankeyNodeType;
  label: string;
  amount: number;
  percentage: number; // % of total flow pool
  icon?: string;
  color: string;
  secondaryColor?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  column: 0 | 1 | 2; // 0: sources, 1: center pool, 2: destinations
}

export interface SankeyLink {
  id: string;
  sourceId: string;
  targetId: string;
  sourceNode: SankeyNode;
  targetNode: SankeyNode;
  amount: number;
  percentage: number; // % of total flow pool
  pathData: string; // SVG path
  gradientId: string;
  sourceColor: string;
  targetColor: string;
}

export interface SankeyLayout {
  width: number;
  height: number;
  nodes: SankeyNode[];
  links: SankeyLink[];
  totalFlow: number;
  isSurplus: boolean;
  savingsRate: number;
  periodLabel?: string;
  col0_x: number;
  col1_x: number;
  col2_x: number;
}

// Category palette mapped to known categories
const CATEGORY_COLORS: Record<string, string> = {
  // Income hues (Emerald / Mint / Cyan)
  Income: "#10B981",
  Payroll: "#059669",
  Salary: "#10B981",
  Dividends: "#06B6D4",
  Interest: "#14B8A6",
  "P2P / Venmo": "#34D399",
  Venmo: "#34D399",
  Deposit: "#10B981",
  "Brokerage / Investment": "#0284C7",
  "Other Income": "#6EE7B7",

  // Outflow hues (Vibrant multi-accent)
  "Housing & Rent": "#6366F1",
  Housing: "#6366F1",
  Rent: "#6366F1",
  "Food & Dining": "#EC4899",
  Groceries: "#F43F5E",
  Dining: "#FB7185",
  Restaurants: "#FB7185",
  "Travel & Vacation": "#38BDF8",
  Travel: "#38BDF8",
  "Shopping & Retail": "#A855F7",
  Shopping: "#A855F7",
  "Transportation & Auto": "#F97316",
  Transportation: "#F97316",
  "Utilities & Bills": "#EAB308",
  Bills: "#EAB308",
  Utilities: "#EAB308",
  Entertainment: "#8B5CF6",
  Health: "#10B981",
  "Personal Care": "#F472B6",
  "Loans & Debt": "#EF4444",
  "Other Expenses": "#94A3B8",
};

const DEFAULT_INFLOW_COLORS = ["#10B981", "#06B6D4", "#14B8A6", "#34D399", "#3B82F6", "#6EE7B7"];
const DEFAULT_OUTFLOW_COLORS = ["#6366F1", "#EC4899", "#38BDF8", "#A855F7", "#F97316", "#EAB308", "#8B5CF6", "#94A3B8"];

export function getCategoryColor(name: string, fallbackType: "inflow" | "outflow", index: number): string {
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  const list = fallbackType === "inflow" ? DEFAULT_INFLOW_COLORS : DEFAULT_OUTFLOW_COLORS;
  return list[index % list.length];
}

/**
 * Computes a cubic bezier ribbon path between a source vertical slice and a target vertical slice.
 */
export function buildRibbonPath(
  x0: number,
  y0_top: number,
  y0_bottom: number,
  x1: number,
  y1_top: number,
  y1_bottom: number
): string {
  const dx = (x1 - x0) * 0.5;
  const p1x = x0 + dx;
  const p2x = x1 - dx;

  // Format with 2 decimal precision
  const f = (n: number) => Number(n.toFixed(2));

  return (
    `M ${f(x0)} ${f(y0_top)} ` +
    `C ${f(p1x)} ${f(y0_top)}, ${f(p2x)} ${f(y1_top)}, ${f(x1)} ${f(y1_top)} ` +
    `L ${f(x1)} ${f(y1_bottom)} ` +
    `C ${f(p2x)} ${f(y1_bottom)}, ${f(p1x)} ${f(y0_bottom)}, ${f(x0)} ${f(y0_bottom)} ` +
    `Z`
  );
}

/**
 * Main layout computation function
 */
export function computeSankeyLayout(input: SankeyComputeInput): SankeyLayout {
  const width = input.width || 760;
  const height = input.height || 380;
  const { inflow, outflow, net, periodLabel } = input;

  const totalFlow = Math.max(inflow, outflow);
  const isSurplus = net >= 0;
  const savingsRate = inflow > 0 ? Math.round((Math.max(0, net) / inflow) * 100) : 0;

  // Layout parameters
  const paddingLeft = input.paddingLeft ?? 140;
  const paddingRight = input.paddingRight ?? 150;
  const paddingTop = input.paddingTop ?? 32;
  const paddingBottom = input.paddingBottom ?? 32;
  const nodeWidth = 14;
  const minNodeHeight = 16;
  const nodeGap = 12;

  const usableHeight = height - paddingTop - paddingBottom;

  const col0_x = paddingLeft;
  const col2_x = width - paddingRight - nodeWidth;
  const col1_x = Math.round(col0_x + (col2_x - col0_x) / 2);

  if (totalFlow <= 0) {
    return {
      width,
      height,
      nodes: [],
      links: [],
      totalFlow: 0,
      isSurplus: true,
      savingsRate: 0,
      periodLabel,
      col0_x,
      col1_x,
      col2_x,
    };
  }

  // 1. Prepare Column 0: Source Items (Total equals totalFlow)
  interface RawItem {
    id: string;
    type: SankeyNodeType;
    label: string;
    amount: number;
    icon?: string;
    color: string;
  }

  const rawCol0: RawItem[] = [];

  // Inflow categories
  const sortedInflows = (input.inflowCategories || [])
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  if (sortedInflows.length > 0) {
    const topInflows = sortedInflows.slice(0, 4);
    const remainder = sortedInflows.slice(4).reduce((sum, c) => sum + c.amount, 0);

    topInflows.forEach((item, idx) => {
      rawCol0.push({
        id: `inflow-${idx}-${item.name.toLowerCase().replace(/\s+/g, "-")}`,
        type: "inflow",
        label: item.name,
        amount: item.amount,
        icon: item.icon,
        color: item.color || getCategoryColor(item.name, "inflow", idx),
      });
    });

    if (remainder > 0) {
      rawCol0.push({
        id: "inflow-remainder",
        type: "inflow",
        label: "Other Inflow",
        amount: remainder,
        color: CATEGORY_COLORS["Other Income"],
      });
    }
  } else if (inflow > 0) {
    rawCol0.push({
      id: "inflow-total",
      type: "inflow",
      label: "Total Income",
      amount: inflow,
      color: CATEGORY_COLORS["Income"],
    });
  }

  // If deficit (outflow > inflow), add Savings Drawdown source so left equals outflow
  if (!isSurplus && outflow > inflow) {
    const deficit = outflow - inflow;
    rawCol0.push({
      id: "source-drawdown",
      type: "drawdown",
      label: "Savings Drawdown",
      amount: deficit,
      color: "#F59E0B", // Amber deficit highlight
    });
  }

  // 2. Prepare Column 1: Center Pool Item
  const rawCol1: RawItem = {
    id: "pool-center",
    type: "pool",
    label: isSurplus ? "Available Cashflow" : "Total Outflow",
    amount: totalFlow,
    color: isSurplus ? "#06B6D4" : "#F43F5E",
  };

  // 3. Prepare Column 2: Destination Items (Total equals totalFlow)
  const rawCol2: RawItem[] = [];

  const sortedOutflows = (input.outflowCategories || [])
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  if (sortedOutflows.length > 0) {
    const topOutflows = sortedOutflows.slice(0, 5);
    const remainder = sortedOutflows.slice(5).reduce((sum, c) => sum + c.amount, 0);

    topOutflows.forEach((item, idx) => {
      rawCol2.push({
        id: `outflow-${idx}-${item.name.toLowerCase().replace(/\s+/g, "-")}`,
        type: "outflow",
        label: item.name,
        amount: item.amount,
        icon: item.icon,
        color: item.color || getCategoryColor(item.name, "outflow", idx),
      });
    });

    if (remainder > 0) {
      rawCol2.push({
        id: "outflow-remainder",
        type: "outflow",
        label: "Other Expenses",
        amount: remainder,
        color: CATEGORY_COLORS["Other Expenses"],
      });
    }
  } else if (outflow > 0) {
    rawCol2.push({
      id: "outflow-total",
      type: "outflow",
      label: "Total Spending",
      amount: outflow,
      color: CATEGORY_COLORS["Other Expenses"],
    });
  }

  // If surplus (net > 0), add Net Savings destination
  if (isSurplus && net > 0) {
    rawCol2.push({
      id: "dest-savings",
      type: "savings",
      label: "Net Savings",
      amount: net,
      color: "#10B981", // Glowing emerald
    });
  }

  // 4. Compute Node Dimensions for each column
  function layoutColumnNodes(items: RawItem[], colX: number, colIndex: 0 | 1 | 2): SankeyNode[] {
    if (items.length === 0) return [];

    const count = items.length;
    const totalGaps = (count - 1) * nodeGap;
    const availableForNodes = Math.max(minNodeHeight * count, usableHeight - totalGaps);

    const sumAmt = items.reduce((s, it) => s + it.amount, 0) || 1;

    // Calculate raw heights proportional to amount
    let heights = items.map((it) => Math.max(minNodeHeight, (it.amount / sumAmt) * availableForNodes));
    let totalComputedH = heights.reduce((s, h) => s + h, 0);

    // Rescale if exceeding available
    if (totalComputedH > availableForNodes) {
      const scale = availableForNodes / totalComputedH;
      heights = heights.map((h) => Math.max(minNodeHeight, h * scale));
      totalComputedH = heights.reduce((s, h) => s + h, 0);
    }

    // Vertically center column in usable area
    const startY = paddingTop + Math.max(0, (usableHeight - (totalComputedH + totalGaps)) / 2);

    let currY = startY;
    return items.map((it, idx) => {
      const h = heights[idx];
      const node: SankeyNode = {
        id: it.id,
        type: it.type,
        label: it.label,
        amount: it.amount,
        percentage: Math.round((it.amount / totalFlow) * 100),
        icon: it.icon,
        color: it.color,
        x: colX,
        y: currY,
        width: nodeWidth,
        height: h,
        column: colIndex,
      };
      currY += h + nodeGap;
      return node;
    });
  }

  const nodesCol0 = layoutColumnNodes(rawCol0, col0_x, 0);
  const nodesCol1 = layoutColumnNodes([rawCol1], col1_x, 1);
  const nodesCol2 = layoutColumnNodes(rawCol2, col2_x, 2);

  const centerNode = nodesCol1[0];
  const allNodes: SankeyNode[] = [...nodesCol0, ...nodesCol1, ...nodesCol2];

  // 5. Compute Links & Bezier Ribbons
  const links: SankeyLink[] = [];

  // Left links: Col 0 -> Col 1
  let currentPoolInOffset = centerNode.y;
  for (const src of nodesCol0) {
    const linkAmt = src.amount;
    const shareOfPool = centerNode.height * (linkAmt / totalFlow);

    const y0_top = src.y;
    const y0_bottom = src.y + src.height;
    const y1_top = currentPoolInOffset;
    const y1_bottom = currentPoolInOffset + shareOfPool;

    currentPoolInOffset += shareOfPool;

    const pathData = buildRibbonPath(
      src.x + src.width,
      y0_top,
      y0_bottom,
      centerNode.x,
      y1_top,
      y1_bottom
    );

    const gradientId = `grad-${src.id}-${centerNode.id}`;

    links.push({
      id: `link-${src.id}-${centerNode.id}`,
      sourceId: src.id,
      targetId: centerNode.id,
      sourceNode: src,
      targetNode: centerNode,
      amount: linkAmt,
      percentage: Math.round((linkAmt / totalFlow) * 100),
      pathData,
      gradientId,
      sourceColor: src.color,
      targetColor: centerNode.color,
    });
  }

  // Right links: Col 1 -> Col 2
  let currentPoolOutOffset = centerNode.y;
  for (const dest of nodesCol2) {
    const linkAmt = dest.amount;
    const shareOfPool = centerNode.height * (linkAmt / totalFlow);

    const y0_top = currentPoolOutOffset;
    const y0_bottom = currentPoolOutOffset + shareOfPool;
    const y1_top = dest.y;
    const y1_bottom = dest.y + dest.height;

    currentPoolOutOffset += shareOfPool;

    const pathData = buildRibbonPath(
      centerNode.x + centerNode.width,
      y0_top,
      y0_bottom,
      dest.x,
      y1_top,
      y1_bottom
    );

    const gradientId = `grad-${centerNode.id}-${dest.id}`;

    links.push({
      id: `link-${centerNode.id}-${dest.id}`,
      sourceId: centerNode.id,
      targetId: dest.id,
      sourceNode: centerNode,
      targetNode: dest,
      amount: linkAmt,
      percentage: Math.round((linkAmt / totalFlow) * 100),
      pathData,
      gradientId,
      sourceColor: centerNode.color,
      targetColor: dest.color,
    });
  }

  return {
    width,
    height,
    nodes: allNodes,
    links,
    totalFlow,
    isSurplus,
    savingsRate,
    periodLabel,
    col0_x,
    col1_x,
    col2_x,
  };
}
