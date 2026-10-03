"use client";

import React, { useState, useEffect, useCallback } from "react";
import { PlaidLinkButton } from "./PlaidLinkButton";
import { PlaidSetupDialog } from "./PlaidSetupDialog";
import { AuthDialog } from "./AuthDialog";
import { useAuth } from "@/context/AuthContext";
import {
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Sparkles,
  CreditCard,
  KeyRound,
  Settings,
  Fingerprint,
} from "lucide-react";
import {
  fetchWithPlaidAuth,
  isPlaidConfiguredLocally,
  checkServerPlaidConfig,
  getClientPlaidConfig,
  PLAID_CONFIG_EVENT,
} from "@/lib/client-plaid";

interface HeaderProps {
  onRefresh: () => void;
  onNavigateToProfile?: () => void;
}

export function Header({ onRefresh, onNavigateToProfile }: HeaderProps) {
  const { user } = useAuth();
  const [syncing, setSyncing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [isPlaidDialogOpen, setIsPlaidDialogOpen] = useState(false);
  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean>(false);

  // Sync refresh state
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [lastSyncFailed, setLastSyncFailed] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const saveSyncMeta = useCallback(
    (timestamp: string | null, failed: boolean, errorMsg: string | null) => {
      if (!user) return;
      try {
        localStorage.setItem(
          `sync_status_${user.id}`,
          JSON.stringify({
            lastRefreshedAt: timestamp,
            lastSyncFailed: failed,
            syncError: errorMsg,
          })
        );
      } catch {}
    },
    [user]
  );

  const fetchSyncStatus = useCallback(async () => {
    if (!user) return;

    // 1. Read cached status from localStorage for immediate display
    try {
      const saved = localStorage.getItem(`sync_status_${user.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.lastRefreshedAt) setLastRefreshedAt(parsed.lastRefreshedAt);
        if (typeof parsed.lastSyncFailed === "boolean") setLastSyncFailed(parsed.lastSyncFailed);
        if (parsed.syncError) setSyncError(parsed.syncError);
      }
    } catch {}

    // 2. Fetch latest status from server
    try {
      const res = await fetch("/api/plaid/sync");
      if (res.ok) {
        const data = await res.json();
        if (data.lastRefreshedAt) {
          setLastRefreshedAt((prev) => {
            if (!prev) return data.lastRefreshedAt;
            return new Date(data.lastRefreshedAt).getTime() > new Date(prev).getTime()
              ? data.lastRefreshedAt
              : prev;
          });
        }
        if (data.lastSyncStatus === "error") {
          setLastSyncFailed(true);
        }
      }
    } catch {}
  }, [user]);

  useEffect(() => {
    fetchSyncStatus();
  }, [fetchSyncStatus]);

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

  const handleSync = async () => {
    try {
      setSyncing(true);
      setSyncError(null);
      const res = await fetchWithPlaidAuth("/api/plaid/sync", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        const refreshed = data.lastRefreshedAt || new Date().toISOString();
        setLastRefreshedAt(refreshed);
        setLastSyncFailed(false);
        setSyncError(null);
        saveSyncMeta(refreshed, false, null);
        onRefresh();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("app:sync-complete", { detail: data }));
        }
      } else {
        console.error("Sync error:", data.error);
        setLastSyncFailed(true);
        setSyncError(data.error || "Sync failed");
        saveSyncMeta(lastRefreshedAt, true, data.error || "Sync failed");
      }
    } catch (err: any) {
      console.error("Sync failed", err);
      setLastSyncFailed(true);
      setSyncError(err?.message || "Sync failed");
      saveSyncMeta(lastRefreshedAt, true, err?.message || "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleSeed = async () => {
    try {
      setSeeding(true);
      setSyncError(null);
      const res = await fetch("/api/seed", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const refreshed = data.lastRefreshedAt || new Date().toISOString();
        setLastRefreshedAt(refreshed);
        setLastSyncFailed(false);
        setSyncError(null);
        saveSyncMeta(refreshed, false, null);
        onRefresh();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("app:sync-complete", { detail: data }));
        }
      } else {
        setLastSyncFailed(true);
        setSyncError(data.error || "Seed failed");
        saveSyncMeta(lastRefreshedAt, true, data.error || "Seed failed");
      }
    } catch (err: any) {
      console.error("Seed failed", err);
      setLastSyncFailed(true);
      setSyncError(err?.message || "Seed failed");
      saveSyncMeta(lastRefreshedAt, true, err?.message || "Seed failed");
    } finally {
      setSeeding(false);
    }
  };

  const [isMoreThanOneWeekOld, setIsMoreThanOneWeekOld] = useState<boolean>(false);

  useEffect(() => {
    if (!lastRefreshedAt) {
      setIsMoreThanOneWeekOld(true);
      return;
    }
    const d = new Date(lastRefreshedAt);
    if (isNaN(d.getTime())) {
      setIsMoreThanOneWeekOld(true);
      return;
    }
    const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
    setIsMoreThanOneWeekOld(Date.now() - d.getTime() > ONE_WEEK_MS);
  }, [lastRefreshedAt]);

  const formatRefreshDate = (isoStr: string | null): string => {
    if (!isoStr) return "Never";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "Unknown";
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <>
      <header className="w-full flex items-center justify-between gap-4 py-4 sm:py-6 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-pink-500 p-[2px] shadow-lg shadow-cyan-500/20">
            <div className="w-full h-full bg-[#0D111F] rounded-[14px] flex items-center justify-center">
              <CreditCard className="w-5 h-5 text-cyan-300" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white">Ego PFM</h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-wide uppercase bg-white/5 border border-white/10 text-white/70">
                Personal
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5 text-xs text-white/50">
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition-all cursor-pointer select-none active:scale-[0.98] ${
                  lastSyncFailed
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20"
                    : isMoreThanOneWeekOld
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
                    : "bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white"
                } disabled:opacity-60`}
                title={
                  lastSyncFailed
                    ? syncError || "Last sync failed. Click to retry."
                    : isMoreThanOneWeekOld
                    ? "Data is more than 1 week old. Click to sync."
                    : lastRefreshedAt
                    ? `Data refreshed on ${new Date(lastRefreshedAt).toLocaleString()}. Click to sync.`
                    : "Data not yet refreshed. Click to sync."
                }
              >
                {syncing ? (
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin flex-shrink-0" />
                ) : lastSyncFailed ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                ) : isMoreThanOneWeekOld ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
                )}
                <span>
                  {syncing
                    ? "Syncing..."
                    : lastSyncFailed
                    ? `Sync failed${lastRefreshedAt ? ` (${formatRefreshDate(lastRefreshedAt)})` : ""}`
                    : lastRefreshedAt
                    ? `Refreshed: ${formatRefreshDate(lastRefreshedAt)}`
                    : "Never refreshed"}
                </span>
              </button>
              <span className="hidden sm:inline">•</span>
              <span className="hidden sm:inline">Real-time Financial Sync</span>
            </div>
          </div>
        </div>

        {/* On mobile: profile icon button to navigate to Profile */}
        {user && onNavigateToProfile && (
          <button
            onClick={onNavigateToProfile}
            className="sm:hidden p-1.5 rounded-2xl glass-card text-white/80 hover:text-white transition-all active:scale-95 cursor-pointer"
            title="Profile & Settings"
          >
            <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-cyan-400 via-indigo-500 to-pink-500 p-[1.5px] flex items-center justify-center">
              <div className="w-full h-full bg-[#0D111F] rounded-[9px] flex items-center justify-center text-[11px] text-cyan-300 font-bold">
                {user.name ? user.name[0].toUpperCase() : user.email[0].toUpperCase()}
              </div>
            </div>
          </button>
        )}

        {/* On desktop: Plaid connection, data sync, settings, and user button */}
        <div className="hidden sm:flex flex-wrap items-center gap-2.5">
          {user && (
            <>
              <button
                onClick={() => setIsPlaidDialogOpen(true)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl glass-card ${
                  isConfigured
                    ? "text-white/80 hover:text-white"
                    : "text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20"
                } text-xs font-medium active:scale-95 transition-all`}
                title={
                  isConfigured
                    ? "Plaid credentials configured - Click to manage settings"
                    : "Configure Plaid API credentials via dialog"
                }
              >
                {isConfigured ? (
                  <>
                    <Settings className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Plaid Settings</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>Plaid Setup</span>
                  </>
                )}
              </button>

              <button
                onClick={handleSeed}
                disabled={seeding}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl glass-card text-white/80 hover:text-white text-xs font-medium hover:bg-white/10 active:scale-95 transition-all disabled:opacity-50"
                title="Seed complete portfolio (assets, investments, mortgages, loans, cards)"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>{seeding ? "Loading..." : "Seed Demo"}</span>
              </button>

              <button
                onClick={handleSync}
                disabled={syncing}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl glass-card text-white/80 hover:text-white text-xs font-medium hover:bg-white/10 active:scale-95 transition-all disabled:opacity-50"
                title="Sync latest transactions from Plaid"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${syncing ? "animate-spin" : ""}`} />
                <span>{syncing ? "Syncing..." : "Sync"}</span>
              </button>

              <PlaidLinkButton onSuccess={onRefresh} />
            </>
          )}

          <button
            onClick={() => setIsAuthDialogOpen(true)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-2xl glass-card ${
              user
                ? "bg-white/10 text-white border-white/20 hover:bg-white/15"
                : "bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/20"
            } text-xs font-medium active:scale-95 transition-all`}
            title={user ? `Signed in as ${user.email} - Manage Passkeys` : "Sign in with Passkey / Face ID"}
          >
            {user ? (
              <>
                <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-cyan-400 to-indigo-500 flex items-center justify-center text-[10px] text-white font-bold">
                  {user.name ? user.name[0].toUpperCase() : "U"}
                </div>
                <span className="max-w-[110px] truncate">{user.name || user.email.split("@")[0]}</span>
              </>
            ) : (
              <>
                <Fingerprint className="w-3.5 h-3.5 text-cyan-400" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </div>
      </header>

      <PlaidSetupDialog
        isOpen={isPlaidDialogOpen}
        onClose={() => setIsPlaidDialogOpen(false)}
        onConfigured={onRefresh}
      />

      <AuthDialog
        isOpen={isAuthDialogOpen}
        onClose={() => setIsAuthDialogOpen(false)}
      />
    </>
  );
}
