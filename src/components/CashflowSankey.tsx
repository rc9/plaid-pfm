"use client";

import React, { useState, useMemo } from "react";
import { FinancialStats } from "@/lib/db/types";
import { formatCurrency } from "@/lib/format";
import {
  computeSankeyLayout,
  SankeyNode,
  SankeyLink,
} from "@/lib/sankey";
import {
  Workflow,
  ArrowDownRight,
  ArrowUpRight,
  Sparkles,
  Info,
} from "lucide-react";
import { getCategoryMeta } from "@/lib/categories";

function formatCategoryLabel(label: string): string {
  if (
    label === "Net Savings" ||
    label === "Available Cashflow" ||
    label === "Savings Drawdown" ||
    label === "Total Income" ||
    label === "Total Spending" ||
    label === "Other Inflow" ||
    label === "Other Expenses"
  ) {
    return label;
  }
  const meta = getCategoryMeta(label);
  if (meta && meta.highLevelCategory && meta.highLevelCategory !== "General") {
    return meta.highLevelCategory;
  }
  return label
    .split(/[_\s]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

interface CashflowSankeyProps {
  stats: FinancialStats | null;
  loading?: boolean;
}

interface HoverTooltipState {
  x: number;
  y: number;
  title: string;
  subtitle?: string;
  amount: number;
  percentage: number;
  color: string;
}

export function CashflowSankey({ stats, loading = false }: CashflowSankeyProps) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<HoverTooltipState | null>(null);

  // Compute layout using the pure sankey layout engine
  const layout = useMemo(() => {
    if (!stats) return null;

    const inflowCategories = (stats.incomeCategories || []).map((c) => ({
      name: c.category,
      amount: c.amount,
      icon: c.icon,
      percentage: c.percentage,
    }));

    const outflowCategories = (stats.categories || []).map((c) => ({
      name: c.category,
      amount: c.amount,
      icon: c.icon,
      percentage: c.percentage,
    }));

    return computeSankeyLayout({
      inflow: stats.totalIncome,
      outflow: stats.totalSpend,
      net: stats.netCashflow,
      inflowCategories,
      outflowCategories,
      periodLabel: stats.periodLabel,
      width: 860,
      height: 380,
      paddingLeft: 140,
      paddingRight: 155,
      paddingTop: 34,
      paddingBottom: 34,
    });
  }, [stats]);

  if (loading || !stats) {
    return (
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-4 sm:p-6 border border-white/10 bg-white/5 animate-pulse min-h-[380px] flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="h-6 w-48 bg-white/10 rounded-lg" />
          <div className="h-6 w-28 bg-white/10 rounded-lg" />
        </div>
        <div className="h-56 w-full bg-white/5 rounded-2xl my-4" />
        <div className="flex gap-4">
          <div className="h-4 w-32 bg-white/10 rounded" />
          <div className="h-4 w-32 bg-white/10 rounded" />
        </div>
      </div>
    );
  }

  const hasFlow = layout && layout.totalFlow > 0;
  const isSurplus = stats.netCashflow >= 0;
  const savingsRate = stats.totalIncome > 0
    ? Math.round((Math.max(0, stats.netCashflow) / stats.totalIncome) * 100)
    : 0;

  // Tooltip helper
  const handleNodeMouseEnter = (e: React.MouseEvent, node: SankeyNode) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const parentRect = e.currentTarget.closest("svg")?.getBoundingClientRect();
    const x = parentRect ? rect.left - parentRect.left + rect.width / 2 : node.x;
    const y = parentRect ? rect.top - parentRect.top : node.y;

    setHoveredNodeId(node.id);
    setHoveredLinkId(null);
    setTooltip({
      x,
      y,
      title: formatCategoryLabel(node.label),
      subtitle:
        node.column === 0
          ? "Income Source"
          : node.column === 1
          ? "Central Cashflow Pool"
          : node.type === "savings"
          ? "Cash Surplus Retained"
          : "Expense Category",
      amount: node.amount,
      percentage: node.percentage,
      color: node.color,
    });
  };

  const handleLinkMouseEnter = (e: React.MouseEvent, link: SankeyLink) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const parentRect = e.currentTarget.closest("svg")?.getBoundingClientRect();
    const x = parentRect ? rect.left - parentRect.left + rect.width / 2 : 430;
    const y = parentRect ? rect.top - parentRect.top + rect.height / 2 : 190;

    setHoveredLinkId(link.id);
    setHoveredNodeId(null);
    setTooltip({
      x,
      y,
      title: `${formatCategoryLabel(link.sourceNode.label)} → ${formatCategoryLabel(link.targetNode.label)}`,
      subtitle: "Cash Flow Ribbon",
      amount: link.amount,
      percentage: link.percentage,
      color: link.sourceColor,
    });
  };

  const handleMouseLeave = () => {
    setHoveredNodeId(null);
    setHoveredLinkId(null);
    setTooltip(null);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl glass-card p-4 sm:p-6 border border-white/10 bg-white/5 backdrop-blur-xl transition-all duration-300">
      {/* Ambient background glow accents */}
      <div className="absolute -top-16 -left-16 w-48 h-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-16 -right-16 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-sm shadow-cyan-500/20">
            <Workflow className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                Cashflow Summary Flow
              </h3>
              {stats.periodLabel && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-white/80 border border-white/10">
                  {stats.periodLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-white/50">
              Interactive Sankey visualizer mapping income streams to spending categories and savings
            </p>
          </div>
        </div>

        {/* Quick summary chips */}
        <div className="flex items-center flex-wrap gap-2 text-xs">
          <div className="px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center gap-1.5 font-medium">
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>In: {formatCurrency(stats.totalIncome)}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-pink-500/10 border border-pink-500/20 text-pink-400 flex items-center gap-1.5 font-medium">
            <ArrowDownRight className="w-3.5 h-3.5" />
            <span>Out: {formatCurrency(stats.totalSpend)}</span>
          </div>
          <div
            className={`px-2.5 py-1 rounded-xl border flex items-center gap-1.5 font-bold ${
              isSurplus
                ? "bg-cyan-500/10 border-cyan-500/25 text-cyan-300"
                : "bg-amber-500/10 border-amber-500/25 text-amber-300"
            }`}
          >
            <span>{isSurplus ? "+" : ""}{formatCurrency(stats.netCashflow)}</span>
            {isSurplus && savingsRate > 0 && (
              <span className="text-[10px] font-normal text-cyan-400/80">
                ({savingsRate}% saved)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Diagram Area */}
      {!hasFlow ? (
        <div className="py-16 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 mx-auto flex items-center justify-center text-white/40">
            <Info className="w-6 h-6" />
          </div>
          <p className="text-sm font-medium text-white/70">
            No cashflow activity found for this period.
          </p>
          <p className="text-xs text-white/40 max-w-sm mx-auto">
            Once transactions for {stats.periodLabel || "this month"} are recorded, the flow diagram will automatically illustrate your income and spending streams.
          </p>
        </div>
      ) : (
        <div className="relative mt-4">
          {/* Scrollable canvas container for narrow viewports */}
          <div className="overflow-x-auto pb-2 scrollbar-thin">
            <div className="min-w-[780px] relative select-none">
              <svg
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                className="w-full h-auto overflow-visible"
                style={{ maxHeight: "420px" }}
              >
                {/* SVG Definitions for Gradients and Glow Filters */}
                <defs>
                  {/* Glow filter */}
                  <filter id="sankey-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>

                  {/* Dynamic gradients for all links */}
                  {layout.links.map((link) => (
                    <linearGradient
                      key={link.gradientId}
                      id={link.gradientId}
                      gradientUnits="userSpaceOnUse"
                      x1={link.sourceNode.x + link.sourceNode.width}
                      y1="0"
                      x2={link.targetNode.x}
                      y2="0"
                    >
                      <stop offset="0%" stopColor={link.sourceColor} stopOpacity="0.8" />
                      <stop offset="100%" stopColor={link.targetColor} stopOpacity="0.8" />
                    </linearGradient>
                  ))}
                </defs>

                {/* Column Section Guides */}
                <text
                  x={140}
                  y={18}
                  textAnchor="end"
                  className="fill-white/40 text-[11px] font-semibold uppercase tracking-wider"
                >
                  Inflow Sources
                </text>
                <text
                  x={layout.width / 2}
                  y={18}
                  textAnchor="middle"
                  className="fill-white/40 text-[11px] font-semibold uppercase tracking-wider"
                >
                  Available Cashflow
                </text>
                <text
                  x={layout.width - 155}
                  y={18}
                  textAnchor="start"
                  className="fill-white/40 text-[11px] font-semibold uppercase tracking-wider"
                >
                  Spending & Savings
                </text>

                {/* 1. Links (Flow Ribbons) */}
                <g className="links">
                  {layout.links.map((link) => {
                    const isHovered = hoveredLinkId === link.id;
                    const isConnectedNodeHovered =
                      hoveredNodeId === link.sourceId || hoveredNodeId === link.targetId;
                    const isDimmed =
                      (hoveredLinkId && !isHovered) ||
                      (hoveredNodeId && !isConnectedNodeHovered);

                    return (
                      <path
                        key={link.id}
                        d={link.pathData}
                        fill={`url(#${link.gradientId})`}
                        fillOpacity={isHovered || isConnectedNodeHovered ? 0.75 : isDimmed ? 0.12 : 0.42}
                        stroke={isHovered || isConnectedNodeHovered ? "white" : "none"}
                        strokeWidth={isHovered ? 1.5 : 0.5}
                        strokeOpacity={0.6}
                        className="cursor-pointer transition-all duration-200"
                        onMouseEnter={(e) => handleLinkMouseEnter(e, link)}
                        onMouseLeave={handleMouseLeave}
                      />
                    );
                  })}
                </g>

                {/* 2. Nodes */}
                <g className="nodes">
                  {layout.nodes.map((node) => {
                    const isHovered = hoveredNodeId === node.id;
                    const isConnectedLinkHovered = layout.links.some(
                      (l) =>
                        l.id === hoveredLinkId &&
                        (l.sourceId === node.id || l.targetId === node.id)
                    );
                    const isDimmed =
                      (hoveredNodeId && !isHovered) ||
                      (hoveredLinkId && !isConnectedLinkHovered);

                    const isLeft = node.column === 0;
                    const isCenter = node.column === 1;
                    const isRight = node.column === 2;

                    return (
                      <g
                        key={node.id}
                        className="cursor-pointer transition-all duration-200"
                        onMouseEnter={(e) => handleNodeMouseEnter(e, node)}
                        onMouseLeave={handleMouseLeave}
                      >
                        {/* Node vertical pill bar */}
                        <rect
                          x={node.x}
                          y={node.y}
                          width={node.width}
                          height={node.height}
                          rx={5}
                          ry={5}
                          fill={node.color}
                          stroke={isHovered ? "#FFFFFF" : "rgba(255,255,255,0.25)"}
                          strokeWidth={isHovered ? 2 : 1}
                          filter={isHovered || node.type === "savings" ? "url(#sankey-glow)" : undefined}
                          opacity={isDimmed ? 0.3 : 1}
                          className="transition-all duration-200"
                        />

                        {/* Labels for Left Column (Sources) */}
                        {isLeft && (
                          <g opacity={isDimmed ? 0.35 : 1} className="transition-opacity duration-200">
                            <text
                              x={node.x - 10}
                              y={node.y + node.height / 2 - 2}
                              textAnchor="end"
                              className="fill-white text-[12px] font-semibold"
                            >
                              {formatCategoryLabel(node.label)}
                            </text>
                            <text
                              x={node.x - 10}
                              y={node.y + node.height / 2 + 12}
                              textAnchor="end"
                              className="fill-emerald-400 text-[11px] font-medium"
                            >
                              {formatCurrency(node.amount)}
                              <tspan className="fill-white/40 font-normal"> ({node.percentage}%)</tspan>
                            </text>
                          </g>
                        )}

                        {/* Labels for Center Column (Cashflow Pool) */}
                        {isCenter && (
                          <g opacity={isDimmed ? 0.35 : 1} className="transition-opacity duration-200">
                            <text
                              x={node.x + node.width / 2}
                              y={node.y - 8}
                              textAnchor="middle"
                              className="fill-cyan-300 text-[11px] font-bold tracking-tight"
                            >
                              {formatCategoryLabel(node.label)} • {formatCurrency(node.amount)}
                            </text>
                          </g>
                        )}

                        {/* Labels for Right Column (Destinations) */}
                        {isRight && (
                          <g opacity={isDimmed ? 0.35 : 1} className="transition-opacity duration-200">
                            <text
                              x={node.x + node.width + 10}
                              y={node.y + node.height / 2 - 2}
                              textAnchor="start"
                              className={`text-[12px] font-semibold ${
                                node.type === "savings" ? "fill-emerald-300 font-bold" : "fill-white"
                              }`}
                            >
                              {formatCategoryLabel(node.label)}
                              {node.type === "savings" && " ★"}
                            </text>
                            <text
                              x={node.x + node.width + 10}
                              y={node.y + node.height / 2 + 12}
                              textAnchor="start"
                              className={`text-[11px] font-medium ${
                                node.type === "savings" ? "fill-emerald-400 font-semibold" : "fill-white/70"
                              }`}
                            >
                              {formatCurrency(node.amount)}
                              <tspan className="fill-white/40 font-normal"> ({node.percentage}%)</tspan>
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>

              {/* Floating Interactive Tooltip */}
              {tooltip && (
                <div
                  className="absolute pointer-events-none z-30 transition-all duration-150 transform -translate-x-1/2 -translate-y-full mb-3"
                  style={{
                    left: `${tooltip.x}px`,
                    top: `${tooltip.y}px`,
                  }}
                >
                  <div className="rounded-xl px-3 py-2 bg-[#0B0F19]/95 border border-white/20 shadow-2xl backdrop-blur-xl text-xs space-y-0.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: tooltip.color }}
                      />
                      <span className="font-bold text-white">{tooltip.title}</span>
                    </div>
                    {tooltip.subtitle && (
                      <p className="text-[10px] text-white/50">{tooltip.subtitle}</p>
                    )}
                    <div className="flex items-center gap-2 pt-0.5 text-white/90">
                      <span className="font-black text-sm text-cyan-300">
                        {formatCurrency(tooltip.amount)}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/70 font-semibold">
                        {tooltip.percentage}% of flow
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer insight note */}
          <div className="flex items-center justify-between text-[11px] text-white/50 pt-2 border-t border-white/5 px-1">
            <div className="flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {isSurplus
                  ? `Retained ${savingsRate}% (${formatCurrency(stats.netCashflow)}) of incoming funds this month`
                  : `Outflows exceeded income by ${formatCurrency(Math.abs(stats.netCashflow))} this month`}
              </span>
            </div>
            <span className="hidden sm:inline text-white/40">
              Hover over flows or bars to inspect amounts
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
