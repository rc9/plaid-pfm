"use client";

import React, { useState, useEffect, useCallback } from "react";
import { usePlaidLink, PlaidLinkOnSuccess } from "react-plaid-link";
import { Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

interface PlaidLinkButtonProps {
  onSuccess: () => void;
  onError?: (message: string) => void;
  linkId?: string;
  label?: string;
  variant?: "primary" | "secondary";
  className?: string;
}

export function PlaidLinkButton({
  onSuccess,
  onError,
  linkId,
  label,
  variant = "primary",
  className = "",
}: PlaidLinkButtonProps) {
  const { user } = useAuth();
  const isUpdateMode = Boolean(linkId);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);

  const fetchLinkToken = useCallback(async (): Promise<string | null> => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await fetch("/api/plaid/create-link-token", {
        method: "POST",
        headers: linkId ? { "Content-Type": "application/json" } : undefined,
        body: linkId ? JSON.stringify({ linkId }) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create link token");
      }
      setToken(data.link_token);
      return data.link_token;
    } catch (err: any) {
      setErrorMsg(err.message);
      if (isUpdateMode && onError) {
        onError(err.message);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [linkId, isUpdateMode, onError]);

  useEffect(() => {
    if (!user) {
      setToken(null);
      setErrorMsg(null);
      setPendingOpen(false);
      return;
    }

    if (!isUpdateMode) {
      fetchLinkToken();
    }
  }, [user, isUpdateMode, fetchLinkToken]);

  const handlePlaidSuccess = useCallback<PlaidLinkOnSuccess>(
    async (public_token, metadata) => {
      try {
        setLoading(true);
        if (linkId) {
          const res = await fetch("/api/plaid/update-link", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ linkId }),
          });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || "Failed to update bank connection");
          }
          setToken(null);
        } else {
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
        }

        onSuccess();
      } catch (err: any) {
        if (onError) {
          onError(err.message);
        } else {
          alert(`Error connecting bank: ${err.message}`);
        }
      } finally {
        setLoading(false);
      }
    },
    [linkId, onSuccess, onError]
  );

  const handlePlaidExit = useCallback(() => {
    if (isUpdateMode) {
      setPendingOpen(false);
      setToken(null);
    }
  }, [isUpdateMode]);

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: handlePlaidSuccess,
    onExit: handlePlaidExit,
  });

  useEffect(() => {
    if (pendingOpen && ready && token) {
      setPendingOpen(false);
      open();
    }
  }, [pendingOpen, ready, token, open]);

  const handleClick = async () => {
    if (isUpdateMode) {
      if (ready && token) {
        open();
        return;
      }
      setPendingOpen(true);
      const nextToken = await fetchLinkToken();
      if (!nextToken) {
        setPendingOpen(false);
      }
      return;
    }

    if (ready) {
      open();
    } else if (errorMsg || (!token && !loading)) {
      fetchLinkToken();
    }
  };

  if (!user) {
    return null;
  }

  const buttonLabel = label || (isUpdateMode ? "Reconnect" : "Link Credit Card");
  const baseClasses =
    variant === "secondary"
      ? "flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/25 text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      : "flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-sm font-semibold shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading || (!isUpdateMode && !ready && !errorMsg)}
        className={`${baseClasses} ${className}`}
        title={
          isUpdateMode
            ? "Repair or update accounts on this bank connection (Update Mode)"
            : ready
            ? "Link bank account or credit card via Plaid"
            : errorMsg
            ? `Plaid unavailable: ${errorMsg}. Click to retry.`
            : "Initializing Plaid link..."
        }
      >
        {loading ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        ) : isUpdateMode ? (
          <RefreshCw className="w-3.5 h-3.5" />
        ) : (
          <Plus className="w-4 h-4" />
        )}
        <span>{buttonLabel}</span>
      </button>
    </div>
  );
}
