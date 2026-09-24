"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  KeyRound,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  Info,
  Smartphone,
} from "lucide-react";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";

interface PlaidSetupDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigured?: () => void;
}

export function PlaidSetupDialog({ isOpen, onClose, onConfigured }: PlaidSetupDialogProps) {
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [environment, setEnvironment] = useState("sandbox");
  const [showSecret, setShowSecret] = useState(false);

  const [loadingConfig, setLoadingConfig] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isConfigured, setIsConfigured] = useState(false);
  const [isOnPhone, setIsOnPhone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Fetch current config when dialog opens
  const fetchCurrentConfig = useCallback(async () => {
    try {
      setLoadingConfig(true);
      setErrorMsg(null);
      const onPhone = isDownloadedOnPhone();
      setIsOnPhone(onPhone);

      // For PWAs downloaded on phone: check IndexedDB first (no remote server required)
      if (onPhone) {
        const localCfg = await pwaStorage.getPlaidConfig();
        if (localCfg) {
          setIsConfigured(Boolean(localCfg.clientId && localCfg.secret));
          if (localCfg.clientId) setClientId(localCfg.clientId);
          if (localCfg.secret) setSecret(localCfg.secret);
          if (localCfg.environment) setEnvironment(localCfg.environment);
        }
      }

      // Also attempt to fetch from server if reachable (e.g. local dev server)
      try {
        const res = await fetch("/api/plaid/config");
        if (res.ok) {
          const data = await res.json();
          if (data.isConfigured) {
            setIsConfigured(true);
            if (!onPhone || !clientId) {
              if (data.clientId) setClientId(data.clientId);
              if (data.environment) setEnvironment(data.environment);
            }
          }
        }
      } catch {
        // If offline or no remote server, keep local IndexedDB config
      }
    } catch (err: any) {
      console.warn("Could not fetch current Plaid config:", err);
    } finally {
      setLoadingConfig(false);
    }
  }, [clientId]);

  useEffect(() => {
    if (isOpen) {
      fetchCurrentConfig();
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isOpen, fetchCurrentConfig]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedClientId = clientId.trim();
    const trimmedSecret = secret.trim();

    if (!trimmedClientId) {
      setErrorMsg("Please enter your Plaid Client ID.");
      return;
    }
    if (!trimmedSecret) {
      setErrorMsg("Please enter your Plaid Secret.");
      return;
    }

    try {
      setSubmitting(true);
      const onPhone = isDownloadedOnPhone();

      // For PWAs downloaded on phone: persist directly in IndexedDB (no remote server required)
      if (onPhone) {
        await pwaStorage.savePlaidConfig({
          clientId: trimmedClientId,
          secret: trimmedSecret,
          environment,
        });
      }

      // Also attempt to save to server / .env.local if local dev server is running
      let serverSaved = false;
      try {
        const res = await fetch("/api/plaid/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: trimmedClientId,
            secret: trimmedSecret,
            environment,
          }),
        });

        if (res.ok) {
          serverSaved = true;
        } else if (!onPhone) {
          const data = await res.json();
          throw new Error(data.error || "Failed to verify Plaid credentials.");
        }
      } catch (serverErr: any) {
        if (!onPhone) {
          throw serverErr;
        }
        // On phone PWA with no remote server, ignore network errors since keys are saved in IndexedDB
      }

      const msg = onPhone
        ? serverSaved
          ? "Credentials saved to local IndexedDB & .env.local!"
          : "Credentials saved locally in IndexedDB on this device!"
        : "Plaid credentials verified and saved to .env.local!";

      setSuccessMsg(msg);
      setIsConfigured(true);

      if (onConfigured) {
        onConfigured();
      }

      setTimeout(() => {
        onClose();
      }, 1400);
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred while saving credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plaid-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      {/* Background click to dismiss */}
      <div className="absolute inset-0" onClick={() => !submitting && onClose()} />

      <div className="relative glass-card rounded-3xl p-6 sm:p-8 max-w-lg w-full border border-white/10 shadow-2xl bg-[#0D111F]/95 text-white z-10 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/5 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500 to-indigo-600 p-[2px] shadow-lg shadow-cyan-500/20 shrink-0">
              <div className="w-full h-full bg-[#0A0D18] rounded-[14px] flex items-center justify-center">
                <KeyRound className="w-5 h-5 text-cyan-300" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="plaid-dialog-title" className="text-lg font-bold tracking-tight text-white">
                  Plaid API Setup
                </h2>
                {isConfigured ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    Not Configured
                  </span>
                )}
                {isOnPhone && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                    <Smartphone className="w-3 h-3 text-cyan-400" />
                    IndexedDB PWA
                  </span>
                )}
              </div>
              <p className="text-xs text-white/50 mt-1">
                {isOnPhone
                  ? "Stores your Plaid API credentials locally in IndexedDB on this device."
                  : "Configure your API keys to link live and sandbox financial accounts."}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={submitting}
            className="text-white/40 hover:text-white p-1 rounded-xl hover:bg-white/10 transition-colors disabled:opacity-40"
            title="Close dialog"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informational Callout */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2 text-xs text-white/70">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white/90 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-cyan-400" />
              Get Plaid Credentials
            </span>
            <a
              href="https://dashboard.plaid.com/keys"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 font-medium underline underline-offset-2"
            >
              <span>Dashboard Keys</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <p className="text-white/60 leading-relaxed">
            Free sandbox keys let you link unlimited test banks. In Sandbox mode, sign in with username{" "}
            <code className="text-cyan-300 font-mono bg-white/5 px-1 py-0.5 rounded">user_good</code> and password{" "}
            <code className="text-cyan-300 font-mono bg-white/5 px-1 py-0.5 rounded">pass_good</code>.
          </p>
          {isOnPhone && (
            <p className="text-cyan-300/80 text-[11px] pt-1 border-t border-white/5 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Running in standalone phone mode: keys are securely persisted in local device IndexedDB.</span>
            </p>
          )}
        </div>

        {/* Error message */}
        {errorMsg && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3.5 flex items-start gap-2.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {/* Success message */}
        {successMsg && (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center gap-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-medium">{successMsg}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="plaid-client-id" className="block text-xs font-semibold text-white/80 mb-1.5">
              Client ID
            </label>
            <input
              id="plaid-client-id"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="e.g. 6ab46ef6c23a71000cb88077"
              disabled={submitting || loadingConfig}
              className="w-full px-4 py-2.5 rounded-2xl glass-input text-white text-sm placeholder:text-white/30 focus:outline-none disabled:opacity-50 font-mono"
              required
            />
          </div>

          <div>
            <label htmlFor="plaid-secret" className="block text-xs font-semibold text-white/80 mb-1.5">
              Secret Key
            </label>
            <div className="relative">
              <input
                id="plaid-secret"
                type={showSecret ? "text" : "password"}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={isConfigured ? "Enter new secret to update..." : "e.g. dfe81cf778699d..."}
                disabled={submitting || loadingConfig}
                className="w-full px-4 py-2.5 pr-11 rounded-2xl glass-input text-white text-sm placeholder:text-white/30 focus:outline-none disabled:opacity-50 font-mono"
                required
              />
              <button
                type="button"
                onClick={() => setShowSecret(!showSecret)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors"
                title={showSecret ? "Hide secret" : "Show secret"}
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="plaid-environment" className="block text-xs font-semibold text-white/80 mb-1.5">
              Environment
            </label>
            <select
              id="plaid-environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              disabled={submitting || loadingConfig}
              className="w-full px-4 py-2.5 rounded-2xl glass-input text-white text-sm focus:outline-none disabled:opacity-50 bg-[#0E1222]"
            >
              <option value="sandbox">Sandbox (Testing with Mock Banks - Free)</option>
              <option value="development">Development (Connect Real Banks - Up to 100 Items)</option>
              <option value="production">Production (Live Full Banking)</option>
            </select>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-2xl glass-card text-white/70 hover:text-white text-xs font-semibold hover:bg-white/10 active:scale-95 transition-all disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingConfig}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white text-xs font-semibold shadow-lg shadow-cyan-500/25 hover:shadow-cyan-500/40 hover:opacity-95 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-200" />
                  <span>Save &amp; Connect</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
