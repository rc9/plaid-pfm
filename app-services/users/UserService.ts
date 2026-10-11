export interface AuthSessionResponse {
  user: {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
  } | null;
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

  async devLogin(email: string, name?: string): Promise<{ success: boolean; user?: any; error?: string }> {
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
