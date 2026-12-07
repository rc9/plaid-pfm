"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { startRegistration, startAuthentication, browserSupportsPasskeys } from "@simplewebauthn/browser";
import { pwaStorage } from "@/lib/pwa-storage";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { userClientService } from "@/app-services/users/UserService";

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  created_at?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  googleAuthEnabled: boolean;
  emailPasswordAuthEnabled: boolean;
  isProduction: boolean;
  isPasskeySupported: boolean;
  refresh: () => Promise<void>;
  loginWithPassword: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  registerWithPassword: (email: string, password: string, name?: string) => Promise<{ success: boolean; error?: string }>;
  loginWithPasskey: (email?: string) => Promise<{ success: boolean; error?: string }>;
  registerPasskey: (deviceName?: string) => Promise<{ success: boolean; error?: string }>;
  loginWithDev: (email?: string, name?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  googleAuthEnabled: false,
  emailPasswordAuthEnabled: true,
  isProduction: true,
  isPasskeySupported: false,
  refresh: async () => {},
  loginWithPassword: async () => ({ success: false }),
  registerWithPassword: async () => ({ success: false }),
  loginWithPasskey: async () => ({ success: false }),
  registerPasskey: async () => ({ success: false }),
  loginWithDev: async () => ({ success: false }),
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);
  const [emailPasswordAuthEnabled, setEmailPasswordAuthEnabled] = useState(true);
  const [isProduction, setIsProduction] = useState(true);
  const [isPasskeySupported, setIsPasskeySupported] = useState(false);

  // Check WebAuthn support and load cached user if PWA
  useEffect(() => {
    browserSupportsPasskeys()
      .then((supported) => setIsPasskeySupported(supported))
      .catch(() => setIsPasskeySupported(false));

    async function loadCached() {
      if (isDownloadedOnPhone()) {
        const cachedUser = await pwaStorage.getAuthUser();
        if (cachedUser) {
          setUser(cachedUser);
        }
      }
    }
    loadCached();
  }, []);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/auth/session");
      const data = await res.json();
      if (res.ok && data.authenticated && data.user) {
        setUser(data.user);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveAuthUser(data.user);
        }
      } else {
        setUser(null);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveAuthUser(null);
        }
      }
      setGoogleAuthEnabled(Boolean(data.googleAuthEnabled));
      setEmailPasswordAuthEnabled(data.emailPasswordAuthEnabled !== false);
      setIsProduction(Boolean(data.isProduction));
    } catch (err) {
      console.error("[AuthContext] Failed to check auth session:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const loginWithPasskey = async (email?: string): Promise<{ success: boolean; error?: string }> => {
    try {
      // 1. Get authentication options
      const optRes = await fetch("/api/auth/passkey/auth-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email || undefined }),
      });

      const options = await optRes.json();
      if (!optRes.ok) {
        return { success: false, error: options.error || "Failed to start passkey authentication" };
      }

      // 2. Prompt device authenticator (Face ID / Touch ID / PIN / Security Key)
      const assertionResponse = await startAuthentication({ optionsJSON: options });

      // 3. Verify assertion with server
      const verifyRes = await fetch("/api/auth/passkey/auth-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: assertionResponse }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        return { success: false, error: verifyData.error || "Passkey verification failed" };
      }

      setUser(verifyData.user);
      if (isDownloadedOnPhone()) {
        await pwaStorage.saveAuthUser(verifyData.user);
      }

      return { success: true };
    } catch (err: any) {
      // Don't show scary error if user voluntarily cancelled biometric prompt
      if (err.name === "NotAllowedError") {
        return { success: false, error: "Passkey prompt was cancelled" };
      }
      console.error("[AuthContext] Passkey login error:", err);
      return { success: false, error: err.message || "Failed to authenticate with passkey" };
    }
  };

  const registerPasskey = async (deviceName?: string): Promise<{ success: boolean; error?: string }> => {
    try {
      // 1. Get registration options
      const optRes = await fetch("/api/auth/passkey/register-options", {
        method: "POST",
      });

      const options = await optRes.json();
      if (!optRes.ok) {
        return { success: false, error: options.error || "Failed to initialize passkey registration" };
      }

      // 2. Prompt device to create a credential
      const regResponse = await startRegistration({ optionsJSON: options });

      // 3. Send to server to verify and store
      const verifyRes = await fetch("/api/auth/passkey/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          response: regResponse,
          deviceName: deviceName || undefined,
        }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        return { success: false, error: verifyData.error || "Passkey verification failed" };
      }

      return { success: true };
    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        return { success: false, error: "Passkey registration was cancelled" };
      }
      console.error("[AuthContext] Passkey registration error:", err);
      return { success: false, error: err.message || "Failed to register passkey" };
    }
  };

  const loginWithPassword = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const data = await userClientService.loginWithPassword(email, password);
      if (data.success && data.user) {
        const authUser: AuthUser = {
          id: data.user.id,
          email: data.user.email,
          name: data.user.name ?? null,
          image: data.user.image ?? null,
        };
        setUser(authUser);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveAuthUser(authUser);
        }
        return { success: true };
      }
      return { success: false, error: data.error || "Sign in failed" };
    } catch (err: any) {
      return { success: false, error: err.message || "Sign in failed" };
    }
  };

  const registerWithPassword = async (
    email: string,
    password: string,
    name?: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const data = await userClientService.registerWithPassword(email, password, name);
      if (data.success && data.user) {
        const authUser: AuthUser = {
          id: data.user.id,
          email: data.user.email,
          name: data.user.name ?? null,
          image: data.user.image ?? null,
        };
        setUser(authUser);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveAuthUser(authUser);
        }
        return { success: true };
      }
      return { success: false, error: data.error || "Account creation failed" };
    } catch (err: any) {
      return { success: false, error: err.message || "Account creation failed" };
    }
  };

  const loginWithDev = async (email?: string, name?: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch("/api/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUser(data.user);
        if (isDownloadedOnPhone()) {
          await pwaStorage.saveAuthUser(data.user);
        }
        return { success: true };
      }
      return { success: false, error: data.error || "Dev login failed" };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  };

  const logout = async (): Promise<void> => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      if (isDownloadedOnPhone()) {
        await pwaStorage.saveAuthUser(null);
      }
    } catch (err) {
      console.error("[AuthContext] Logout failed:", err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        googleAuthEnabled,
        emailPasswordAuthEnabled,
        isProduction,
        isPasskeySupported,
        refresh,
        loginWithPassword,
        registerWithPassword,
        loginWithPasskey,
        registerPasskey,
        loginWithDev,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
