"use client";

import React, { useState } from "react";
import { Header } from "@/components/Header";
import { BillsCalendarView } from "@/components/BillsCalendarView";
import { BottomNav } from "@/components/BottomNav";
import { useAuth } from "@/context/AuthContext";
import { AuthDialog } from "@/components/AuthDialog";
import { Fingerprint, CalendarDays, LogIn } from "lucide-react";
import { useRouter } from "next/navigation";

export default function BillsPage() {
  const { user, loading: authLoading, emailPasswordAuthEnabled } = useAuth();
  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const router = useRouter();

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
  };

  return (
    <div className="min-h-screen bg-radial from-[#12172A] via-[#0A0D18] to-[#060810] text-[#F3F4F6]">
      {/* Background glowing ambient light blobs */}
      <div className="fixed top-0 left-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="fixed top-1/3 right-1/4 w-[500px] h-[500px] bg-pink-500/10 rounded-full blur-[140px] pointer-events-none -z-10" />
      <div className="fixed bottom-0 left-1/3 w-[600px] h-[400px] bg-purple-600/10 rounded-full blur-[150px] pointer-events-none -z-10" />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:pt-0 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:pb-24 lg:pb-16 space-y-8">
        <Header onRefresh={handleRefresh} onNavigateToProfile={() => router.push("/#profile")} />

        {!user && !authLoading ? (
          <div className="relative overflow-hidden rounded-3xl glass-card p-8 sm:p-12 border border-white/10 text-center max-w-2xl mx-auto my-12 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-pink-500 p-[2px] mx-auto mb-6 shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-[#0D111F] rounded-[14px] flex items-center justify-center">
                <CalendarDays className="w-8 h-8 text-cyan-300" />
              </div>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
              Bill Due Dates & Calendar
            </h2>
            <p className="text-white/60 text-sm sm:text-base leading-relaxed mb-8 max-w-lg mx-auto">
              Sign in to view your credit card and loan statement amounts, due dates in an interactive monthly calendar, and configure push notifications.
            </p>
            <button
              type="button"
              onClick={() => setIsAuthDialogOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-pink-500 text-white font-medium text-sm shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all cursor-pointer"
            >
              {emailPasswordAuthEnabled ? (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                </>
              ) : (
                <>
                  <Fingerprint className="w-4 h-4" />
                  <span>Sign In with Passkey / Google</span>
                </>
              )}
            </button>
            <AuthDialog isOpen={isAuthDialogOpen} onClose={() => setIsAuthDialogOpen(false)} />
          </div>
        ) : (
          <BillsCalendarView refreshTrigger={refreshKey} />
        )}
      </main>

      {user && (
        <BottomNav
          activeTab="bills"
          onTabChange={(tab) => {
            if (tab === "bills") return;
            router.push(`/?tab=${tab}`);
          }}
        />
      )}
    </div>
  );
}
