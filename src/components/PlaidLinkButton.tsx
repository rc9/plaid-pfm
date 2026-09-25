"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePlaidLink, PlaidLinkOnSuccess } from "react-plaid-link";
import { Plus, RefreshCw, Settings, KeyRound } from "lucide-react";
import { PlaidSetupDialog } from "./PlaidSetupDialog";
import {
  fetchWithPlaidAuth,
  getClientPlaidConfig,
  checkServerPlaidConfig,
  isPlaidConfiguredLocally,
  PLAID_CONFIG_EVENT,
} from "@/lib/client-plaid";

interface PlaidLinkButtonProps {
  onSuccess: () => void;
  className?: string;
  hideWhenUnconfigured?: boolean;
}

export function PlaidLinkButton({
  onSuccess,
  className = "",
  hideWhenUnconfigured = true,
}: PlaidLinkButtonProps) {
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean>(() => isPlaidConfiguredLocally());

  const fetchLinkToken = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetchWithPlaidAuth("/api/plaid/create-link-token", { method: "POST" });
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

  const refreshPlaidStatus = useCallback(async () => {
    // 1. Check local client BYOK config
    const localCfg = await getClientPlaidConfig();
    const hasLocal = Boolean(localCfg?.clientId && localCfg?.secret);

    // 2. Ask the BE if a Plaid connection exists from env vars and remember that
    const serverHasEnv = await checkServerPlaidConfig();

    const configured = serverHasEnv || hasLocal;
    setIsConfigured(configured);

    if (configured) {
      fetchLinkToken();
    }
  }, [fetchLinkToken]);

  useEffect(() => {
    refreshPlaidStatus();

    const handleConfigChange = () => {
      refreshPlaidStatus();
    };

    window.addEventListener(PLAID_CONFIG_EVENT, handleConfigChange);
    return () => {
      window.removeEventListener(PLAID_CONFIG_EVENT, handleConfigChange);
    };
  }, [refreshPlaidStatus]);

  const handlePlaidSuccess = useCallback<PlaidLinkOnSuccess>(
    async (public_token, metadata) => {
      try {
        setLoading(true);
        const res = await fetchWithPlaidAuth("/api/plaid/exchange-public-token", {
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
    await refreshPlaidStatus();
    onSuccess();
  }, [refreshPlaidStatus, onSuccess]);

  // If Plaid is not configured (neither from server env vars nor client BYOK)
  if (!isConfigured) {
    if (hideWhenUnconfigured) {
      return null;
    }

    return (
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setIsDialogOpen(true)}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 text-sm font-medium active:scale-95 transition-all ${className}`}
          title="Click to configure Plaid API keys"
        >
          <KeyRound className="w-4 h-4 text-amber-400" />
          <span>Setup Plaid</span>
        </button>

        <PlaidSetupDialog
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          onConfigured={handleConfigured}
        />
      </div>
    );
  }

  // If an error occurred creating link token despite being marked configured
  if (errorMsg) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setIsDialogOpen(true)}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 text-sm font-medium active:scale-95 transition-all ${className}`}
          title={`Plaid Error: ${errorMsg}. Click to check settings.`}
        >
          <Settings className="w-4 h-4 text-rose-400" />
          <span>Plaid Error - Fix Settings</span>
        </button>

        <PlaidSetupDialog
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          onConfigured={handleConfigured}
        />
      </div>
    );
  }

  // Plaid connection exists: accurately show the Plaid linking button!
  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => open()}
        disabled={!ready || loading}
        className={`flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-semibold shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
        title={ready ? "Link bank account or credit card via Plaid" : "Initializing Plaid link..."}
      >
        {loading ? (
          <RefreshCw className="w-4 h-4 animate-spin" />
        ) : (
          <Plus className="w-4 h-4" />
        )}
        <span>Link Credit Card</span>
      </button>

      <PlaidSetupDialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        onConfigured={handleConfigured}
      />
    </div>
  );
}
