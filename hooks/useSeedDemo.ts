"use client";

import { useState, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";

export interface SeedApiResponse {
  success?: boolean;
  message?: string;
  lastRefreshedAt?: string;
  error?: string;
}

export interface UseSeedDemoOptions {
  onRefresh?: () => void;
  onSuccess?: (data?: SeedApiResponse) => void;
  onError?: (error?: string) => void;
}

export function useSeedDemo({ onRefresh, onSuccess, onError }: UseSeedDemoOptions = {}) {
  const { user } = useAuth();
  const [seeding, setSeeding] = useState<boolean>(false);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const seedDemoData = useCallback(
    async (customData?: any): Promise<boolean> => {
      try {
        setSeeding(true);
        setSeedError(null);
        setStatusMsg(null);

        const res = await fetch("/api/seed", {
          method: "POST",
          headers: customData ? { "Content-Type": "application/json" } : undefined,
          body: customData ? JSON.stringify(customData) : undefined,
        });
        const data: SeedApiResponse = await res.json().catch(() => ({}));

        if (res.ok) {
          if (typeof window !== "undefined" && isDownloadedOnPhone()) {
            await pwaStorage.invalidateAllApiCache();
          }
          const refreshed = data.lastRefreshedAt || new Date().toISOString();
          const successMsg = data.message || "Sample financial data seeded successfully!";
          setStatusMsg({ type: "success", text: successMsg });
          setSeedError(null);

          if (user) {
            try {
              localStorage.setItem(
                `sync_status_${user.id}`,
                JSON.stringify({
                  lastRefreshedAt: refreshed,
                  lastSyncFailed: false,
                  syncError: null,
                })
              );
            } catch {}
          }

          onRefresh?.();
          onSuccess?.(data);

          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("app:sync-complete", { detail: data }));
          }
          return true;
        } else {
          const errMsg = data.error || "Failed to seed demo data.";
          setSeedError(errMsg);
          setStatusMsg({ type: "error", text: errMsg });
          onError?.(errMsg);
          return false;
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "Seed failed";
        console.error("Seed failed", err);
        setSeedError(errMsg);
        setStatusMsg({ type: "error", text: errMsg });
        onError?.(errMsg);
        return false;
      } finally {
        setSeeding(false);
      }
    },
    [user, onRefresh, onSuccess, onError]
  );

  const clearStatusMsg = useCallback(() => {
    setStatusMsg(null);
  }, []);

  return {
    seeding,
    seedError,
    statusMsg,
    seedDemoData,
    clearStatusMsg,
  };
}
