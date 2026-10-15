"use client";

import React from "react";
import { SlidingToggle } from "@/components/SlidingToggle";
import { NavTab } from "@/components/BottomNav";
import { LayoutDashboard, BarChart3, Sparkles, Wallet, CalendarDays } from "lucide-react";

interface ViewTabsProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
}

const TAB_OPTIONS: Array<{
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview Dashboard", icon: LayoutDashboard },
  { id: "breakdown", label: "Cashflow Breakdown", icon: BarChart3 },
  { id: "bills", label: "Bills & Calendar", icon: CalendarDays },
  { id: "benefits", label: "Card Benefits", icon: Sparkles },
  { id: "accounts", label: "Accounts & Balances", icon: Wallet },
];

export function ViewTabs({ activeTab, onTabChange }: ViewTabsProps) {
  return (
    <div className="hidden sm:flex items-center w-full border-b border-white/10 pb-3 mb-2">
      <SlidingToggle<NavTab>
        value={activeTab}
        onChange={onTabChange}
        options={TAB_OPTIONS}
        fullWidth={true}
        shape="rounded"
        size="md"
        activeColor="cyan"
        aria-label="Navigation views"
      />
    </div>
  );
}
