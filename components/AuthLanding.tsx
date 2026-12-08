"use client";

import React, { useState } from "react";
import { Fingerprint, LogIn } from "lucide-react";
import { AuthDialog } from "@/components/AuthDialog";
import { useAuth } from "@/context/AuthContext";

export function AuthLanding() {
  const { emailPasswordAuthEnabled } = useAuth();
  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);

  return (
    <div className="relative overflow-hidden rounded-3xl glass-card p-8 sm:p-12 border border-white/10 text-center max-w-2xl mx-auto my-12 shadow-2xl">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-pink-500 p-[2px] mx-auto mb-6 shadow-lg shadow-cyan-500/20">
        <div className="w-full h-full bg-[#0D111F] rounded-[14px] flex items-center justify-center">
          <Fingerprint className="w-8 h-8 text-cyan-300" />
        </div>
      </div>
      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
        Personal Wealth Management
      </h2>
      <p className="text-white/60 text-sm sm:text-base leading-relaxed mb-8 max-w-lg mx-auto">
        Securely track your multi-asset accounts, net worth, cash flow, and transactions across credit cards, investments, and loans.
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
  );
}
