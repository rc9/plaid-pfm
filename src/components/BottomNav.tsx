"use client";

import React from "react";
import { LayoutDashboard, BarChart3, Sparkles, Wallet, User, CalendarDays } from "lucide-react";

export type NavTab = "overview" | "breakdown" | "bills" | "benefits" | "accounts" | "profile";

interface BottomNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onOpenProfile?: () => void;
  onOpenAccounts?: () => void;
}

export function BottomNav({
  activeTab,
  onTabChange,
  onOpenProfile,
  onOpenAccounts,
}: BottomNavProps) {
  const tabs = [
    { id: "overview" as NavTab, label: "Overview", icon: LayoutDashboard },
    { id: "breakdown" as NavTab, label: "Breakdown", icon: BarChart3 },
    { id: "bills" as NavTab, label: "Bills", icon: CalendarDays },
    { id: "benefits" as NavTab, label: "Benefits", icon: Sparkles },
    { id: "accounts" as NavTab, label: "Accounts", icon: Wallet },
    { id: "profile" as NavTab, label: "Profile", icon: User },
  ];

  const handleSelect = (tabId: NavTab) => {
    onTabChange(tabId);
    if (tabId === "profile" && onOpenProfile) {
      onOpenProfile();
    }
    if (tabId === "accounts" && onOpenAccounts) {
      onOpenAccounts();
    }
  };

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 bg-[#15182b]/95 backdrop-blur-xl border-t border-white/10 px-4 py-2 sm:hidden transition-all shadow-2xl"
    >
      <div className="max-w-md mx-auto flex items-center justify-around">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleSelect(tab.id)}
              className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all relative ${
                isActive
                  ? "text-cyan-400 font-bold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className={`w-5 h-5 mb-0.5 ${isActive ? "text-cyan-400" : ""}`} />
              <span className="text-[11px] font-medium tracking-tight">{tab.label}</span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 absolute -bottom-1 shadow-sm shadow-cyan-400/50" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
