"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { PlaidLinkButton } from "./PlaidLinkButton";
import { PlaidSetupDialog } from "./PlaidSetupDialog";
import {
  fetchWithPlaidAuth,
  isPlaidConfiguredLocally,
  checkServerPlaidConfig,
  getClientPlaidConfig,
  PLAID_CONFIG_EVENT,
} from "@/lib/client-plaid";
import { isDownloadedOnPhone } from "@/lib/pwa";
import {
  User as UserIcon,
  Fingerprint,
  ShieldCheck,
  LogOut,
  RefreshCw,
  Sparkles,
  KeyRound,
  Settings,
  Database,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Plus,
  ArrowLeft,
  CreditCard,
  Building,
  Loader2,
} from "lucide-react";

interface SavedPasskey {
  id: string;
  name: string | null;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string;
}

interface ProfileViewProps {
  onRefresh: () => void;
  onBackToOverview?: () => void;
}

export function ProfileView({ onRefresh, onBackToOverview }: ProfileViewProps) {
  const {
    user,
    isPasskeySupported,
    registerPasskey,
    logout,
  } = useAuth();

  // Dialog & Action states
  const [isPlaidDialogOpen, setIsPlaidDialogOpen] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean>(false);
  const [syncing, setSyncing] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Passkey management states
  const [passkeys, setPasskeys] = useState<SavedPasskey[]>([]);
  const [loadingPasskeys, setLoadingPasskeys] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [deviceName, setDeviceName] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Check Plaid config status
  useEffect(() => {
    if (!user) {
      setIsConfigured(false);
      return;
    }

    setIsConfigured(isPlaidConfiguredLocally());

    async function updateStatus() {
      const local = await getClientPlaidConfig();
      const hasLocal = Boolean(local?.clientId && local?.secret);
      const serverConfigured = await checkServerPlaidConfig();
      setIsConfigured(serverConfigured || hasLocal);
    }

    updateStatus();

    const handleChange = () => updateStatus();
    window.addEventListener(PLAID_CONFIG_EVENT, handleChange);
    return () => window.removeEventListener(PLAID_CONFIG_EVENT, handleChange);
  }, [user]);

  // Fetch registered passkeys
  const fetchPasskeys = useCallback(async () => {
    if (!user) return;
    try {
      setLoadingPasskeys(true);
      const res = await fetch("/api/auth/passkey/credentials");
      const data = await res.json();
      if (res.ok && data.passkeys) {
        setPasskeys(data.passkeys);
      }
    } catch (err) {
      console.error("Failed to load passkeys:", err);
    } finally {
      setLoadingPasskeys(false);
    }
  }, [user]);

  useEffect(() => {
    fetchPasskeys();
  }, [fetchPasskeys]);

  // Handle Sync
  const handleSync = async () => {
    try {
      setSyncing(true);
      setStatusMsg(null);
      const res = await fetchWithPlaidAuth("/api/plaid/sync", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setStatusMsg({ type: "success", text: "Successfully synced latest financial data!" });
        onRefresh();
      } else {
        setStatusMsg({ type: "error", text: data.error || "Sync failed. Check Plaid credentials." });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Sync failed";
      setStatusMsg({ type: "error", text: message });
    } finally {
      setSyncing(false);
    }
  };

  // Handle Seed Demo Data
  const handleSeed = async () => {
    try {
      setSeeding(true);
      setStatusMsg(null);
      const res = await fetch("/api/seed", { method: "POST" });
      if (res.ok) {
        setStatusMsg({ type: "success", text: "Sample financial data seeded successfully!" });
        onRefresh();
      } else {
        setStatusMsg({ type: "error", text: "Failed to seed demo data." });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Seed failed";
      setStatusMsg({ type: "error", text: message });
    } finally {
      setSeeding(false);
    }
  };

  // Handle Register Passkey
  const handleRegisterPasskey = async () => {
    try {
      setPasskeyLoading(true);
      setStatusMsg(null);
      const nickname = deviceName.trim() || undefined;
      const res = await registerPasskey(nickname);
      if (res.success) {
        setStatusMsg({ type: "success", text: "Passkey registered successfully on this device!" });
        setDeviceName("");
        await fetchPasskeys();
      } else if (res.error) {
        setStatusMsg({ type: "error", text: res.error });
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  // Handle Delete Passkey
  const handleDeletePasskey = async (id: string) => {
    try {
      setPasskeyLoading(true);
      setStatusMsg(null);
      const res = await fetch(`/api/auth/passkey/credentials?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setPasskeys((prev) => prev.filter((p) => p.id !== id));
        setStatusMsg({ type: "success", text: "Passkey removed." });
      } else {
        const data = await res.json();
        setStatusMsg({ type: "error", text: data.error || "Failed to remove passkey." });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to remove passkey";
      setStatusMsg({ type: "error", text: message });
    } finally {
      setPasskeyLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center max-w-md mx-auto my-12 border border-white/10">
        <UserIcon className="w-12 h-12 text-slate-400 mx-auto mb-3" />
        <h2 className="text-xl font-bold text-white mb-2">Not Signed In</h2>
        <p className="text-sm text-slate-400 mb-6">
          Please sign in to access your profile, connections, sync, and settings.
        </p>
        {onBackToOverview && (
          <button
            onClick={onBackToOverview}
            className="px-4 py-2 rounded-xl bg-cyan-500/20 text-cyan-300 text-xs font-semibold hover:bg-cyan-500/30 transition-all"
          >
            Back to Overview
          </button>
        )}
      </div>
    );
  }

  const userInitial = user.name ? user.name[0].toUpperCase() : user.email[0].toUpperCase();

  return (
    <div className="space-y-5 max-w-3xl mx-auto pb-24 sm:pb-12">
      {/* 1. Header with back button */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {onBackToOverview && (
            <button
              onClick={onBackToOverview}
              className="p-2 rounded-xl glass-card hover:bg-white/10 text-slate-300 hover:text-white transition-all active:scale-95"
              title="Back to Overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Profile & Settings
            </h1>
            <p className="text-xs text-slate-400">
              Manage your user account, bank connections, data sync, and API settings.
            </p>
          </div>
        </div>

        <button
          onClick={() => logout()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Global Status Banner */}
      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-2.5 transition-all ${
            statusMsg.type === "success"
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/15 border-rose-500/30 text-rose-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
          <button
            onClick={() => setStatusMsg(null)}
            className="text-white/60 hover:text-white text-xs"
          >
            &times;
          </button>
        </div>
      )}

      {/* 2. User Account & Identity Card */}
      <div className="glass-card rounded-2xl p-5 border border-white/10 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-pink-500 p-[2px] shadow-lg shadow-cyan-500/20 shrink-0">
            <div className="w-full h-full bg-[#0D111F] rounded-[14px] flex items-center justify-center text-base font-black text-white">
              {userInitial}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-white truncate">
              {user.name || "Authenticated User"}
            </h2>
            <p className="text-xs text-slate-400 truncate font-mono">{user.email}</p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 shrink-0">
            Active User
          </span>
        </div>

        {/* Biometric Passkey Security Subsection */}
        <div className="pt-3 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Biometric Passkeys (Face ID / Touch ID)
              </h3>
            </div>
            {isPasskeySupported && (
              <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>WebAuthn Ready</span>
              </span>
            )}
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Passkeys replace passwords with secure biometric authentication stored safely on your device hardware.
          </p>

          {/* Register new passkey */}
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Device name (e.g. Riley's iPhone)..."
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              className="flex-1 bg-[#15182b] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              onClick={handleRegisterPasskey}
              disabled={passkeyLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
            >
              {passkeyLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>Add Passkey</span>
            </button>
          </div>

          {/* Enrolled Passkeys List */}
          {loadingPasskeys ? (
            <div className="text-xs text-slate-400 animate-pulse py-2">Loading enrolled devices...</div>
          ) : passkeys.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              {passkeys.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <div>
                      <span className="font-semibold text-white">
                        {p.name || "Biometric Device Passkey"}
                      </span>
                      <span className="text-[10px] text-slate-500 ml-2 font-mono">
                        Added {new Date(p.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeletePasskey(p.id)}
                    className="p-1 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-white/5 transition-all"
                    title="Remove passkey"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/5 text-xs text-slate-400 text-center">
              No passkeys enrolled yet. Add one above to enable 1-tap biometric login.
            </div>
          )}
        </div>
      </div>

      {/* 3. Plaid Bank Connection Section */}
      <div className="glass-card rounded-2xl p-5 border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Bank Connections (Plaid)
            </h2>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
              isConfigured
                ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-300"
                : "bg-amber-500/10 border-amber-400/30 text-amber-300"
            }`}
          >
            {isConfigured ? "Plaid Configured" : "Setup Required"}
          </span>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Link financial institutions securely to import accounts, credit cards, mortgages, and transactions.
        </p>

        <div className="p-4 rounded-xl bg-[#13182C] border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-cyan-400" />
              <span>Connect New Financial Institution</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Authorize bank access with end-to-end encryption.
            </div>
          </div>
          <PlaidLinkButton onSuccess={onRefresh} />
        </div>
      </div>

      {/* 4. Data Sync Section */}
      <div className="glass-card rounded-2xl p-5 border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Data Synchronization
            </h2>
          </div>
          <span className="text-[11px] text-slate-400">Manual Refresh</span>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Sync real-time balances and pending transactions from connected institutions, or populate sandbox demo data.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={handleSync}
            disabled={syncing}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-cyan-500/15 border border-cyan-400/30 hover:bg-cyan-500/25 text-cyan-300 text-xs font-bold transition-all disabled:opacity-50 cursor-pointer active:scale-95"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Syncing Transactions..." : "Sync From Plaid"}</span>
          </button>

          <button
            onClick={handleSeed}
            disabled={seeding}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl glass-card border border-white/10 hover:bg-white/10 text-white/90 text-xs font-bold transition-all disabled:opacity-50 cursor-pointer active:scale-95"
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>{seeding ? "Loading Demo..." : "Seed Demo Portfolio"}</span>
          </button>
        </div>
      </div>

      {/* 5. Settings & Configuration Section */}
      <div className="glass-card rounded-2xl p-5 border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              System Settings & Credentials
            </h2>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Manage Plaid client credentials, environment keys (Sandbox / Development / Production), and check database status.
        </p>

        <div className="space-y-2.5">
          {/* Plaid settings button */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-white">Plaid API Credentials</div>
                <div className="text-[11px] text-slate-400">
                  {isConfigured ? "Configured & verified" : "Setup client ID and secret"}
                </div>
              </div>
            </div>
            <button
              onClick={() => setIsPlaidDialogOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-all cursor-pointer"
            >
              Configure
            </button>
          </div>

          {/* Database status */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5 text-xs">
            <div className="flex items-center gap-2.5">
              <Database className="w-4 h-4 text-cyan-400 shrink-0" />
              <div>
                <div className="font-semibold text-white">Database Engine</div>
                <div className="text-[11px] text-slate-400">Prisma ORM with PostgreSQL</div>
              </div>
            </div>
            <span className="flex items-center gap-1.5 text-emerald-400 text-[11px] font-medium font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Connected
            </span>
          </div>

          {/* Offline / PWA status */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5 text-xs">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
              <div>
                <div className="font-semibold text-white">Offline Capability</div>
                <div className="text-[11px] text-slate-400">
                  {isDownloadedOnPhone()
                    ? "Installed PWA - Local IndexedDB enabled"
                    : "Standard browser mode"}
                </div>
              </div>
            </div>
            <span className="text-white/60 text-[11px] font-mono">
              {isDownloadedOnPhone() ? "Local Storage Active" : "Server Only"}
            </span>
          </div>
        </div>
      </div>

      {/* Dialogs */}
      <PlaidSetupDialog
        isOpen={isPlaidDialogOpen}
        onClose={() => setIsPlaidDialogOpen(false)}
        onConfigured={onRefresh}
      />
    </div>
  );
}
