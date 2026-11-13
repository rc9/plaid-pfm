import { describe, it, expect, assert, vi, beforeAll } from "vitest";
import fs from "fs";
import path from "path";
import {
  getPlaidConfig,
  setPlaidRuntimeCredentials,
  persistPlaidEnv,
  getPlaidCredentialsFromRequest,
  isServerPlaidConfigured,
} from "../lib/plaid";
import { GET, POST } from "../app/api/plaid/config/route";
import { POST as createLinkTokenPost } from "../app/api/plaid/create-link-token/route";
import { NextRequest } from "next/server";
import { db } from "../lib/db";
import { signSessionJwt } from "../lib/auth/session";

async function getTestAuthHeaders(): Promise<Record<string, string>> {
  await db.init();
  const user = await db.upsertUser({
    email: "plaid_test_runner@egopfm.local",
    name: "Plaid Test Runner",
  });
  const jwt = await signSessionJwt({
    userId: user.id,
    email: user.email,
    name: user.name,
    image: null,
    sessionId: "sess_plaid_test",
    token: "tok_plaid_test",
  });
  return {
    authorization: `Bearer ${jwt}`,
  };
}

describe("plaid runtime configuration & BYOK header parsing", () => {
  const originalClientId = process.env.PLAID_CLIENT_ID;
  const originalSecret = process.env.PLAID_SECRET;
  const originalEnv = process.env.PLAID_ENV;

  it("setPlaidRuntimeCredentials updates runtime config and process.env", () => {
    setPlaidRuntimeCredentials("test_client_id_12345", "test_secret_67890", "sandbox");
    const config = getPlaidConfig();
    assert.equal(config.clientId, "test_client_id_12345");
    assert.equal(config.secret, "test_secret_67890");
    assert.equal(config.env, "sandbox");
    assert.equal(process.env.PLAID_CLIENT_ID, "test_client_id_12345");
  });

  it("getPlaidCredentialsFromRequest extracts headers without mutating process.env", () => {
    process.env.PLAID_CLIENT_ID = "server_client_id";
    process.env.PLAID_SECRET = "server_secret";

    const req = new NextRequest("http://localhost:3000/api/plaid/create-link-token", {
      headers: {
        "x-plaid-client-id": "byok_client_A",
        "x-plaid-secret": "byok_secret_A",
        "x-plaid-env": "development",
      },
    });

    const creds = getPlaidCredentialsFromRequest(req);
    assert.ok(creds);
    assert.equal(creds?.clientId, "byok_client_A");
    assert.equal(creds?.secret, "byok_secret_A");
    assert.equal(creds?.env, "development");

    // Verify process.env was NOT mutated
    assert.equal(process.env.PLAID_CLIENT_ID, "server_client_id");
  });

  it("getPlaidCredentialsFromRequest isolates concurrent requests with different keys", () => {
    const reqA = new NextRequest("http://localhost:3000/api/plaid/create-link-token", {
      headers: {
        "x-plaid-client-id": "client_A",
        "x-plaid-secret": "secret_A",
        "x-plaid-env": "sandbox",
      },
    });

    const reqB = new NextRequest("http://localhost:3000/api/plaid/create-link-token", {
      headers: {
        "x-plaid-client-id": "client_B",
        "x-plaid-secret": "secret_B",
        "x-plaid-env": "production",
      },
    });

    const credsA = getPlaidCredentialsFromRequest(reqA);
    const credsB = getPlaidCredentialsFromRequest(reqB);

    assert.equal(credsA?.clientId, "client_A");
    assert.equal(credsB?.clientId, "client_B");
    assert.notEqual(credsA?.clientId, credsB?.clientId);
  });

  it("getPlaidCredentialsFromRequest falls back to server env if headers omitted", () => {
    setPlaidRuntimeCredentials("fallback_client_id", "fallback_secret", "sandbox");
    const req = new NextRequest("http://localhost:3000/api/plaid/create-link-token");

    const creds = getPlaidCredentialsFromRequest(req);
    assert.ok(creds);
    assert.equal(creds?.clientId, "fallback_client_id");
    assert.equal(creds?.secret, "fallback_secret");
  });

  it("persistPlaidEnv writes to .env.local without overwriting unrelated vars", () => {
    const envPath = path.resolve(process.cwd(), ".env.local");
    const originalContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";

    try {
      persistPlaidEnv("persisted_client_id", "persisted_secret", "development");
      const updatedContent = fs.readFileSync(envPath, "utf-8");
      assert.ok(updatedContent.includes("PLAID_CLIENT_ID=persisted_client_id"));
      assert.ok(updatedContent.includes("PLAID_SECRET=persisted_secret"));
      assert.ok(updatedContent.includes("PLAID_ENV=development"));
      if (originalContent.includes("NEXT_PUBLIC_DATABASE_TYPE")) {
        assert.ok(updatedContent.includes("NEXT_PUBLIC_DATABASE_TYPE="));
      }
    } finally {
      // Restore original file
      fs.writeFileSync(envPath, originalContent, "utf-8");
      if (originalClientId) process.env.PLAID_CLIENT_ID = originalClientId;
      if (originalSecret) process.env.PLAID_SECRET = originalSecret;
      if (originalEnv) process.env.PLAID_ENV = originalEnv;
    }
  });
});

describe("/api/plaid/config endpoints", () => {
  let authHeaders: Record<string, string>;

  beforeAll(async () => {
    authHeaders = await getTestAuthHeaders();
  });

  it("rejects unauthenticated requests with 401", async () => {
    const unauthGet = await GET(new NextRequest("http://localhost:3000/api/plaid/config"));
    assert.equal(unauthGet.status, 401);

    const unauthPost = await POST(
      new NextRequest("http://localhost:3000/api/plaid/config", {
        method: "POST",
        body: JSON.stringify({ clientId: "id", secret: "sec", environment: "sandbox" }),
      })
    );
    assert.equal(unauthPost.status, 401);
  });

  it("GET returns current configuration status and masked client ID", async () => {
    setPlaidRuntimeCredentials("6ab46ef6c23a71000cb88077", "dfe81cf778699d733234eb6398631b", "sandbox");

    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      headers: authHeaders,
    });
    const response = await GET(req);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.serverConfigured, true);
    assert.equal(data.maskedClientId, "6ab4...8077");
    assert.equal(data.environment, "sandbox");
    assert.equal(data.hasSecret, true);
  });

  it("POST rejects missing clientId", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: "", secret: "sec", environment: "sandbox" }),
    });

    const response = await POST(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Client ID is required"));
  });

  it("POST rejects missing secret", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: "id", secret: "", environment: "sandbox" }),
    });

    const response = await POST(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Secret is required"));
  });

  it("POST rejects invalid environment", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: "id", secret: "sec", environment: "invalid_env" }),
    });

    const response = await POST(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Invalid environment"));
  });

  it("POST verifies statelessly with skipVerification without mutating server env", async () => {
    setPlaidRuntimeCredentials("existing_server_id", "existing_server_sec", "sandbox");

    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: "byok_verification_test_id",
        secret: "byok_verification_test_secret",
        environment: "sandbox",
        skipVerification: true,
      }),
    });

    const response = await POST(req);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.success, true);
    assert.equal(data.isConfigured, true);

    // Verify server config was NOT mutated
    const cfg = getPlaidConfig();
    assert.equal(cfg.clientId, "existing_server_id");
  });
  it("GET returns serverConfigured: false when server env credentials are empty", async () => {
    setPlaidRuntimeCredentials("", "", "sandbox");
    delete process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_SECRET;

    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      headers: authHeaders,
    });
    const response = await GET(req);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.serverConfigured, false);
  });
});

describe("client-plaid server env detection & remembering status", () => {
  // Set up mock window and localStorage
  const storageMap = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => storageMap.get(key) || null,
    setItem: (key: string, value: string) => storageMap.set(key, String(value)),
    removeItem: (key: string) => storageMap.delete(key),
    clear: () => storageMap.clear(),
  };

  let getRememberedServerPlaidStatus: any;
  let checkServerPlaidConfig: any;
  let isPlaidConfiguredLocally: any;
  let SERVER_CONFIG_KEY: any;

  beforeAll(async () => {
    (global as any).window = {
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: mockLocalStorage,
    };
    (global as any).localStorage = mockLocalStorage;

    const mod = await import("../lib/client-plaid");
    getRememberedServerPlaidStatus = mod.getRememberedServerPlaidStatus;
    checkServerPlaidConfig = mod.checkServerPlaidConfig;
    isPlaidConfiguredLocally = mod.isPlaidConfiguredLocally;
    SERVER_CONFIG_KEY = mod.SERVER_CONFIG_KEY;
  });

  it("getRememberedServerPlaidStatus reads cached boolean or null", () => {
    storageMap.clear();
    assert.equal(getRememberedServerPlaidStatus(), null);

    storageMap.set(SERVER_CONFIG_KEY, "true");
    assert.equal(getRememberedServerPlaidStatus(), true);

    storageMap.set(SERVER_CONFIG_KEY, "false");
    assert.equal(getRememberedServerPlaidStatus(), false);
  });

  it("checkServerPlaidConfig queries BE and remembers status in localStorage", async () => {
    storageMap.clear();

    // Mock global fetch to simulate /api/plaid/config returning serverConfigured: true
    (global as any).fetch = async (url: string) => {
      if (url.includes("/api/plaid/config")) {
        return {
          ok: true,
          json: async () => ({ serverConfigured: true, hasEnvVars: true }),
        };
      }
      return { ok: false };
    };

    const isServerConfigured = await checkServerPlaidConfig();
    assert.equal(isServerConfigured, true);
    assert.equal(storageMap.get(SERVER_CONFIG_KEY), "true");
    assert.equal(getRememberedServerPlaidStatus(), true);
    assert.equal(isPlaidConfiguredLocally(), true);
  });

  it("isPlaidConfiguredLocally returns false when server is not configured and no local BYOK", () => {
    storageMap.clear();
    storageMap.set(SERVER_CONFIG_KEY, "false");
    assert.equal(isPlaidConfiguredLocally(), false);
  });

  it("isPlaidConfiguredLocally returns true when local BYOK exists even if server is false", () => {
    storageMap.clear();
    storageMap.set(SERVER_CONFIG_KEY, "false");
    storageMap.set("ego_plaid_credentials", JSON.stringify({
      clientId: "byok_client_id",
      secret: "byok_secret",
      environment: "sandbox",
    }));
    assert.equal(isPlaidConfiguredLocally(), true);
  });
});

describe("/api/plaid/create-link-token BYOK support", () => {
  it("rejects unauthenticated request with 401", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/create-link-token", {
      method: "POST",
    });
    const response = await createLinkTokenPost(req);
    assert.equal(response.status, 401);
  });

  it("returns 400 when authenticated but no headers and no server env configured", async () => {
    setPlaidRuntimeCredentials("", "", "sandbox");
    delete process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_SECRET;

    const authHeaders = await getTestAuthHeaders();
    const req = new NextRequest("http://localhost:3000/api/plaid/create-link-token", {
      method: "POST",
      headers: authHeaders,
    });

    const response = await createLinkTokenPost(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Plaid credentials not configured"));
  });
});
