export interface AuthSessionResponse {
  authenticated?: boolean;
  user: {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
  } | null;
  googleAuthEnabled?: boolean;
  emailPasswordAuthEnabled?: boolean;
  isProduction?: boolean;
}

export interface AuthActionResult {
  success: boolean;
  user?: {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
  };
  error?: string;
}

export class UserClientService {
  async getSession(): Promise<AuthSessionResponse> {
    const res = await fetch("/api/auth/session");
    if (!res.ok) {
      return { user: null };
    }
    return res.json();
  }

  async logout(): Promise<boolean> {
    const res = await fetch("/api/auth/logout", { method: "POST" });
    return res.ok;
  }

  async loginWithPassword(email: string, password: string): Promise<AuthActionResult> {
    const res = await fetch("/api/auth/password/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || "Sign in failed" };
    }
    return data;
  }

  async registerWithPassword(
    email: string,
    password: string,
    name?: string
  ): Promise<AuthActionResult> {
    const res = await fetch("/api/auth/password/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || "Account creation failed" };
    }
    return data;
  }

  async devLogin(email: string, name?: string): Promise<AuthActionResult> {
    const res = await fetch("/api/auth/dev-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name }),
    });
    return res.json();
  }

  async getPasskeyCredentials(): Promise<{ credentials: any[] }> {
    const res = await fetch("/api/auth/passkey/credentials");
    if (!res.ok) {
      return { credentials: [] };
    }
    return res.json();
  }

  async deletePasskeyCredential(id: string): Promise<boolean> {
    const res = await fetch(`/api/auth/passkey/credentials?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    return res.ok;
  }
}

export const userClientService = new UserClientService();
