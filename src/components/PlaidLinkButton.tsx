"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePlaidLink, PlaidLinkOnSuccess } from "react-plaid-link";
import { Plus, RefreshCw } from "lucide-react";
import { PlaidSetupDialog } from "./PlaidSetupDialog";
import { useAuth } from "@/context/AuthContext";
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
}: PlaidLinkButtonProps) {
  const { user } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean>(false);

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
    if (!user) {
      setIsConfigured(false);
      setToken(null);
      return;
    }

    setIsConfigured(isPlaidConfiguredLocally());
    refreshPlaidStatus();

    const handleConfigChange = () => {
      refreshPlaidStatus();
    };

    window.addEventListener(PLAID_CONFIG_EVENT, handleConfigChange);
    return () => {
      window.removeEventListener(PLAID_CONFIG_EVENT, handleConfigChange);
    };
  }, [user, refreshPlaidStatus]);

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

  const handleClick = () => {
    if (!isConfigured) {
      setIsDialogOpen(true);
      return;
    }

    if (ready) {
      open();
    } else if (errorMsg) {
      setIsDialogOpen(true);
    } else if (!token && !loading) {
      fetchLinkToken();
    }
  };

  if (!user) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={handleClick}
        disabled={loading}
        className={`flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-semibold shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
        title={
          isConfigured
            ? ready
              ? "Link bank account or credit card via Plaid"
              : errorMsg
              ? `Plaid configuration notice: ${errorMsg}. Click to check settings.`
              : "Initializing Plaid link..."
            : "Configure Plaid keys to link account"
        }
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
