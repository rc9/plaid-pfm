"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { fetchWithPlaidAuth } from "@/lib/client-plaid";

export interface SyncResult {
  added: number;
  modified: number;
  removed: number;
}

export interface SyncApiResponse {
  success?: boolean;
  message?: string;
  lastRefreshedAt?: string;
  synced?: SyncResult;
  benefits?: {
    checked: boolean;
    reloaded: boolean;
    reloadedAccountIds?: string[];
  };
  error?: string;
}

export interface UsePlaidSyncOptions {
  onRefresh?: () => void;
  onSuccess?: (data?: SyncApiResponse) => void;
  onError?: (error?: string) => void;
}

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function formatRefreshDate(isoStr: string | null): string {
  if (!isoStr) return "Never";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return "Unknown";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function usePlaidSync({ onRefresh, onSuccess, onError }: UsePlaidSyncOptions = {}) {
  const { user } = useAuth();
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [lastSyncFailed, setLastSyncFailed] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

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

  // Synchronize across components when a sync or seed completes anywhere in the window
  useEffect(() => {
    const handleSyncComplete = (event: Event) => {
      const customEvent = event as CustomEvent<SyncApiResponse>;
      if (customEvent.detail?.lastRefreshedAt) {
        setLastRefreshedAt(customEvent.detail.lastRefreshedAt);
        setLastSyncFailed(false);
        setSyncError(null);
      }
    };
    window.addEventListener("app:sync-complete", handleSyncComplete);
    return () => window.removeEventListener("app:sync-complete", handleSyncComplete);
  }, []);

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
    setIsMoreThanOneWeekOld(Date.now() - d.getTime() > ONE_WEEK_MS);
  }, [lastRefreshedAt]);

  const syncAccounts = useCallback(async (): Promise<boolean> => {
    try {
      setSyncing(true);
      setSyncError(null);
      setStatusMsg(null);

      const res = await fetchWithPlaidAuth("/api/plaid/sync", { method: "POST" });
      const data: SyncApiResponse = await res.json();

      if (res.ok) {
        const refreshed = data.lastRefreshedAt || new Date().toISOString();
        setLastRefreshedAt(refreshed);
        setLastSyncFailed(false);
        setSyncError(null);
        setStatusMsg({ type: "success", text: "Successfully synced latest financial data!" });
        saveSyncMeta(refreshed, false, null);
        onRefresh?.();
        onSuccess?.(data);

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("app:sync-complete", { detail: data }));
        }
        return true;
      } else {
        const errMsg = data.error || "Sync failed. Check Plaid credentials.";
        console.error("Sync error:", data.error);
        setLastSyncFailed(true);
        setSyncError(errMsg);
        setStatusMsg({ type: "error", text: errMsg });
        saveSyncMeta(lastRefreshedAt, true, errMsg);
        onError?.(errMsg);
        return false;
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Sync failed";
      console.error("Sync failed", err);
      setLastSyncFailed(true);
      setSyncError(errMsg);
      setStatusMsg({ type: "error", text: errMsg });
      saveSyncMeta(lastRefreshedAt, true, errMsg);
      onError?.(errMsg);
      return false;
    } finally {
      setSyncing(false);
    }
  }, [lastRefreshedAt, saveSyncMeta, onRefresh, onSuccess, onError]);

  const clearStatusMsg = useCallback(() => {
    setStatusMsg(null);
  }, []);

  return {
    syncing,
    lastRefreshedAt,
    lastSyncFailed,
    syncError,
    statusMsg,
    isMoreThanOneWeekOld,
    formatRefreshDate: (iso?: string | null) => formatRefreshDate(iso ?? lastRefreshedAt),
    syncAccounts,
    fetchSyncStatus,
    clearStatusMsg,
  };
}
