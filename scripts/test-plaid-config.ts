import { describe, it, assert, beforeAll, afterEach } from "vitest";
import {
  getPlaidConfig,
  isServerPlaidConfigured,
  getPlaidClient,
} from "../lib/plaid";
import { POST as createLinkTokenPost } from "../app/api/plaid/create-link-token/route";
import { POST as exchangePublicTokenPost } from "../app/api/plaid/exchange-public-token/route";
import { POST as syncPost } from "../app/api/plaid/sync/route";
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

describe("plaid environment variable configuration", () => {
  const originalClientId = process.env.PLAID_CLIENT_ID;
  const originalSecret = process.env.PLAID_SECRET;
  const originalEnv = process.env.PLAID_ENV;

  afterEach(() => {
    if (originalClientId !== undefined) process.env.PLAID_CLIENT_ID = originalClientId;
    else delete process.env.PLAID_CLIENT_ID;

    if (originalSecret !== undefined) process.env.PLAID_SECRET = originalSecret;
    else delete process.env.PLAID_SECRET;

    if (originalEnv !== undefined) process.env.PLAID_ENV = originalEnv;
    else delete process.env.PLAID_ENV;
  });

  it("getPlaidConfig reads credentials from process.env and defaults env to sandbox", () => {
    process.env.PLAID_CLIENT_ID = "  env_client_id  ";
    process.env.PLAID_SECRET = "  env_secret  ";
    delete process.env.PLAID_ENV;

    const config = getPlaidConfig();
    assert.equal(config.clientId, "env_client_id");
    assert.equal(config.secret, "env_secret");
    assert.equal(config.env, "sandbox");
  });

  it("getPlaidConfig normalizes PLAID_ENV to lowercase", () => {
    process.env.PLAID_CLIENT_ID = "env_client_id";
    process.env.PLAID_SECRET = "env_secret";
    process.env.PLAID_ENV = "PRODUCTION";

    const config = getPlaidConfig();
    assert.equal(config.env, "production");
  });

  it("isServerPlaidConfigured reflects presence of PLAID_CLIENT_ID and PLAID_SECRET", () => {
    delete process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_SECRET;
    assert.equal(isServerPlaidConfigured(), false);

    process.env.PLAID_CLIENT_ID = "only_id";
    assert.equal(isServerPlaidConfigured(), false);

    process.env.PLAID_SECRET = "and_secret";
    assert.equal(isServerPlaidConfigured(), true);
  });

  it("getPlaidClient throws when env vars are missing and succeeds when configured", () => {
    delete process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_SECRET;
    assert.throws(() => getPlaidClient(), /Plaid credentials are not configured/);

    process.env.PLAID_CLIENT_ID = "env_client_id";
    process.env.PLAID_SECRET = "env_secret";
    process.env.PLAID_ENV = "sandbox";
    const client = getPlaidClient();
    assert.ok(client);
  });
});

describe("Plaid API routes env var guard", () => {
  const originalClientId = process.env.PLAID_CLIENT_ID;
  const originalSecret = process.env.PLAID_SECRET;
  let authHeaders: Record<string, string>;

  beforeAll(async () => {
    authHeaders = await getTestAuthHeaders();
  });

  afterEach(() => {
    if (originalClientId !== undefined) process.env.PLAID_CLIENT_ID = originalClientId;
    else delete process.env.PLAID_CLIENT_ID;

    if (originalSecret !== undefined) process.env.PLAID_SECRET = originalSecret;
    else delete process.env.PLAID_SECRET;
  });

  it("rejects unauthenticated requests with 401", async () => {
    const linkRes = await createLinkTokenPost(
      new NextRequest("http://localhost:3000/api/plaid/create-link-token", { method: "POST" })
    );
    assert.equal(linkRes.status, 401);

    const exchangeRes = await exchangePublicTokenPost(
      new NextRequest("http://localhost:3000/api/plaid/exchange-public-token", {
        method: "POST",
        body: JSON.stringify({ public_token: "pub" }),
      })
    );
    assert.equal(exchangeRes.status, 401);

    const syncRes = await syncPost(
      new NextRequest("http://localhost:3000/api/plaid/sync", { method: "POST" })
    );
    assert.equal(syncRes.status, 401);
  });

  it("returns 400 when authenticated but server env vars are not configured", async () => {
    delete process.env.PLAID_CLIENT_ID;
    delete process.env.PLAID_SECRET;

    const linkRes = await createLinkTokenPost(
      new NextRequest("http://localhost:3000/api/plaid/create-link-token", {
        method: "POST",
        headers: authHeaders,
      })
    );
    assert.equal(linkRes.status, 400);
    const linkData = await linkRes.json();
    assert.ok(linkData.error.includes("Plaid credentials not configured"));

    const exchangeRes = await exchangePublicTokenPost(
      new NextRequest("http://localhost:3000/api/plaid/exchange-public-token", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ public_token: "pub" }),
      })
    );
    assert.equal(exchangeRes.status, 400);

    const syncRes = await syncPost(
      new NextRequest("http://localhost:3000/api/plaid/sync", {
        method: "POST",
        headers: authHeaders,
      })
    );
    assert.equal(syncRes.status, 400);
  });
});
