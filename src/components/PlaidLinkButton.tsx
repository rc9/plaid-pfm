"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePlaidLink, PlaidLinkOnSuccess } from "react-plaid-link";
import { Plus, RefreshCw, Settings, KeyRound } from "lucide-react";
import { PlaidSetupDialog } from "./PlaidSetupDialog";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";

interface PlaidLinkButtonProps {
  onSuccess: () => void;
  className?: string;
}

export function PlaidLinkButton({ onSuccess, className = "" }: PlaidLinkButtonProps) {
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [hasLocalConfig, setHasLocalConfig] = useState(false);

  const fetchLinkToken = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch("/api/plaid/create-link-token", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create link token");
      }
      setToken(data.link_token);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLinkToken();
    if (isDownloadedOnPhone()) {
      pwaStorage.getPlaidConfig().then((cfg) => {
        if (cfg?.clientId && cfg?.secret) {
          setHasLocalConfig(true);
        }
      });
    }
  }, [fetchLinkToken]);

  const handlePlaidSuccess = useCallback<PlaidLinkOnSuccess>(
    async (public_token, metadata) => {
      try {
        setLoading(true);
        const res = await fetch("/api/plaid/exchange-public-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            public_token,
            institution: metadata.institution,
          }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Failed to exchange token");
        }

        onSuccess();
      } catch (err: any) {
        alert(`Error connecting bank: ${err.message}`);
      } finally {
        setLoading(false);
      }
    },
    [onSuccess]
  );

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: handlePlaidSuccess,
  });

  const handleConfigured = useCallback(async () => {
    if (isDownloadedOnPhone()) {
      const cfg = await pwaStorage.getPlaidConfig();
      setHasLocalConfig(Boolean(cfg?.clientId && cfg?.secret));
    }
    fetchLinkToken();
    onSuccess();
  }, [fetchLinkToken, onSuccess]);

  if (errorMsg) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setIsDialogOpen(true)}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl ${
            hasLocalConfig
              ? "bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20"
              : "bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
          } text-sm font-medium active:scale-95 transition-all ${className}`}
          title={
            hasLocalConfig
              ? "Plaid configured in IndexedDB - Click to manage"
              : "Click to configure Plaid API keys"
          }
        >
          {hasLocalConfig ? (
            <>
              <Settings className="w-4 h-4 text-cyan-400" />
              <span>Plaid Settings</span>
            </>
          ) : (
            <>
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span>Setup Plaid</span>
            </>
          )}
        </button>

        <PlaidSetupDialog
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          onConfigured={handleConfigured}
        />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => open()}
        disabled={!ready || loading}
        className={`flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-semibold shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        {loading ? (
          <RefreshCw className="w-4 h-4 animate-spin" />
        ) : (
          <Plus className="w-4 h-4" />
        )}
        <span>Link Credit Card</span>
      </button>

      <button
        type="button"
        onClick={() => setIsDialogOpen(true)}
        className="p-2 rounded-2xl glass-card text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
        title="Plaid Settings"
        aria-label="Plaid Settings"
      >
        <Settings className="w-4 h-4 text-cyan-400" />
      </button>

      <PlaidSetupDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        onConfigured={handleConfigured}
      />
    </div>
  );
}
