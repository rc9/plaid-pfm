"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  X,
  Fingerprint,
  ShieldCheck,
  Smartphone,
  LogOut,
  User as UserIcon,
  Trash2,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  Loader2,
  KeyRound,
} from "lucide-react";

interface AuthDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SavedPasskey {
  id: string;
  name: string | null;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string;
}

export function AuthDialog({ isOpen, onClose }: AuthDialogProps) {
  const {
    user,
    googleAuthEnabled,
    isPasskeySupported,
    loginWithPasskey,
    registerPasskey,
    loginWithDev,
    logout,
  } = useAuth();

  const [passkeys, setPasskeys] = useState<SavedPasskey[]>([]);
  const [loadingPasskeys, setLoadingPasskeys] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [deviceName, setDeviceName] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [showEmailInput, setShowEmailInput] = useState(false);

  const fetchPasskeys = React.useCallback(async () => {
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
  }, []);

  // Fetch registered passkeys when user is logged in
  useEffect(() => {
    if (isOpen && user) {
      fetchPasskeys();
    } else {
      setPasskeys([]);
      setError(null);
      setSuccess(null);
    }
  }, [isOpen, user, fetchPasskeys]);

  if (!isOpen) return null;

  const handlePasskeyLogin = async () => {
    try {
      setActionLoading(true);
      setError(null);
      setSuccess(null);
      const res = await loginWithPasskey(showEmailInput && emailInput ? emailInput : undefined);
      if (res.success) {
        setSuccess("Authenticated successfully!");
        setTimeout(() => onClose(), 800);
      } else if (res.error) {
        setError(res.error);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    // Full browser navigation is required to trigger external Google OAuth redirect
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/api/auth/google";
  };

  const handleDevLogin = async () => {
    try {
      setActionLoading(true);
      setError(null);
      const res = await loginWithDev(emailInput || "demo@aurapfm.local", "Aura Demo User");
      if (res.success) {
        setSuccess("Signed in with Demo account!");
      } else {
        setError(res.error || "Demo login failed");
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegisterPasskey = async () => {
    try {
      setActionLoading(true);
      setError(null);
      setSuccess(null);
      const nickname = deviceName.trim() || undefined;
      const res = await registerPasskey(nickname);
      if (res.success) {
        setSuccess("Passkey registered on this device!");
        setDeviceName("");
        await fetchPasskeys();
      } else if (res.error) {
        setError(res.error);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeletePasskey = async (id: string) => {
    try {
      setActionLoading(true);
      const res = await fetch(`/api/auth/passkey/credentials?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setPasskeys((prev) => prev.filter((p) => p.id !== id));
        setSuccess("Passkey deleted");
      }
    } catch (err: any) {
      setError(err.message || "Failed to delete passkey");
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-md bg-[#0D111F]/95 border border-white/10 rounded-3xl p-6 shadow-2xl shadow-cyan-500/10 text-white backdrop-blur-xl overflow-hidden">
        {/* Decorative background glow */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-gradient-to-br from-cyan-500/20 to-indigo-500/20 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-gradient-to-tr from-pink-500/15 to-purple-500/15 rounded-full blur-2xl pointer-events-none" />

        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10 relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-400 to-indigo-500 p-[1.5px]">
              <div className="w-full h-full bg-[#0D111F] rounded-[10px] flex items-center justify-center">
                <Fingerprint className="w-5 h-5 text-cyan-300" />
              </div>
            </div>
            <div>
              <h2 className="text-base font-semibold text-white tracking-tight">
                {user ? "Account & Passkey Security" : "Sign In to Aura PFM"}
              </h2>
              <p className="text-xs text-white/50">
                {user ? "Manage biometric credentials" : "Face ID, Touch ID & Google OAuth"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-white/60 hover:text-white transition-all"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notification / Alert messages */}
        {error && (
          <div className="mt-4 p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="mt-4 p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{success}</span>
          </div>
        )}

        <div className="mt-5 space-y-4 relative z-10">
          {!user ? (
            /* --- NOT LOGGED IN VIEW --- */
            <>
              {/* Passkey Biometric Action */}
              <button
                onClick={handlePasskeyLogin}
                disabled={actionLoading}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-pink-500 hover:opacity-95 active:scale-[0.99] text-white font-medium text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-cyan-500/20 transition-all disabled:opacity-50"
              >
                {actionLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Fingerprint className="w-5 h-5 text-white" />
                )}
                <span>Sign in with Passkey / Face ID</span>
              </button>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-white/10"></div>
                <span className="flex-shrink mx-3 text-white/40 text-[11px] uppercase tracking-wider">
                  or
                </span>
                <div className="flex-grow border-t border-white/10"></div>
              </div>

              {/* Google OAuth Action */}
              {googleAuthEnabled ? (
                <button
                  onClick={handleGoogleLogin}
                  disabled={actionLoading}
                  className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-medium text-sm flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              ) : (
                <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-white/60">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-white/80">Google Sign-In</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
                      Unconfigured
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-white/40">
                    Add <code className="text-cyan-300 font-mono">GOOGLE_CLIENT_ID</code> to .env to enable OAuth.
                  </p>
                </div>
              )}

              {/* Dev Sign-In for Immediate Offline / Local Testing */}
              <div className="pt-2">
                {showEmailInput ? (
                  <div className="space-y-2">
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="demo@aurapfm.local or your email"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-white/30 focus:outline-none focus:border-cyan-400"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handlePasskeyLogin}
                        disabled={actionLoading}
                        className="flex-1 py-2 px-3 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-xs font-medium hover:bg-cyan-500/30"
                      >
                        Passkey for this email
                      </button>
                      <button
                        onClick={handleDevLogin}
                        disabled={actionLoading}
                        className="flex-1 py-2 px-3 rounded-xl bg-white/10 text-white/80 text-xs font-medium hover:bg-white/15"
                      >
                        Dev Instant Sign-In
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowEmailInput(true)}
                    className="w-full py-2 text-xs text-white/40 hover:text-white/70 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Quick dev / local options</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            /* --- LOGGED IN VIEW --- */
            <>
              {/* User Identity Banner */}
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-cyan-400 to-indigo-500 flex items-center justify-center text-white font-bold text-sm shadow-md shadow-cyan-500/20">
                    {user.name ? user.name[0].toUpperCase() : <UserIcon className="w-5 h-5 text-white" />}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white leading-tight">
                      {user.name || "Aura User"}
                    </h3>
                    <p className="text-xs text-white/50">{user.email}</p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  title="Sign Out"
                  className="p-2 rounded-xl text-white/50 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              {/* Passkey Registration Section */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-cyan-500/10 via-indigo-500/5 to-transparent border border-cyan-500/20">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <h4 className="text-xs font-semibold text-white">Register This Device</h4>
                    <p className="text-[11px] text-white/60 mt-0.5">
                      Enable biometric sign-in (Face ID / Touch ID) on this phone or browser so you never need to type credentials again.
                    </p>

                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={deviceName}
                        onChange={(e) => setDeviceName(e.target.value)}
                        placeholder="Device name (e.g. iPhone Face ID)"
                        className="flex-1 px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-white/30 focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        onClick={handleRegisterPasskey}
                        disabled={actionLoading}
                        className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 active:scale-95 text-black font-semibold text-xs transition-all disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Fingerprint className="w-3.5 h-3.5" />}
                        <span>Register</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Registered Passkeys List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-white/50 px-1">
                  <span>Registered Passkeys</span>
                  <span>{passkeys.length} active</span>
                </div>

                {loadingPasskeys ? (
                  <div className="py-4 text-center text-xs text-white/40 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                    <span>Loading passkeys...</span>
                  </div>
                ) : passkeys.length === 0 ? (
                  <div className="p-3 text-center text-xs text-white/40 bg-white/[0.02] border border-white/5 rounded-2xl">
                    No passkeys registered on this account yet. Click Register above to activate Face ID / Touch ID.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {passkeys.map((pk) => (
                      <div
                        key={pk.id}
                        className="p-2.5 rounded-xl bg-white/[0.04] border border-white/5 flex items-center justify-between hover:bg-white/[0.07] transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">
                              {pk.name || "Passkey Authenticator"}
                            </p>
                            <p className="text-[10px] text-white/40">
                              Added {new Date(pk.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => handleDeletePasskey(pk.id)}
                          title="Remove passkey"
                          className="p-1.5 rounded-lg text-white/40 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer info */}
        <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-white/40">
          <div className="flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
            <span>FIDO2 / WebAuthn Compliant</span>
          </div>
          <span>
            {isPasskeySupported ? "Biometrics Supported" : "Passkeys Enabled"}
          </span>
        </div>
      </div>
    </div>
  );
}
