import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import {
  getPlaidConfig,
  setPlaidRuntimeCredentials,
  persistPlaidEnv,
} from "../src/lib/plaid";
import { GET, POST } from "../src/app/api/plaid/config/route";
import { NextRequest } from "next/server";

test("plaid runtime configuration", async (t) => {
  const originalClientId = process.env.PLAID_CLIENT_ID;
  const originalSecret = process.env.PLAID_SECRET;
  const originalEnv = process.env.PLAID_ENV;

  await t.test("setPlaidRuntimeCredentials updates runtime config and process.env", () => {
    setPlaidRuntimeCredentials("test_client_id_12345", "test_secret_67890", "sandbox");
    const config = getPlaidConfig();
    assert.equal(config.clientId, "test_client_id_12345");
    assert.equal(config.secret, "test_secret_67890");
    assert.equal(config.env, "sandbox");
    assert.equal(process.env.PLAID_CLIENT_ID, "test_client_id_12345");
  });

  await t.test("persistPlaidEnv writes to .env.local without overwriting unrelated vars", () => {
    const envPath = path.resolve(process.cwd(), ".env.local");
    const originalContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";

    try {
      persistPlaidEnv("persisted_client_id", "persisted_secret", "development");
      const updatedContent = fs.readFileSync(envPath, "utf-8");
      assert.ok(updatedContent.includes("PLAID_CLIENT_ID=persisted_client_id"));
      assert.ok(updatedContent.includes("PLAID_SECRET=persisted_secret"));
      assert.ok(updatedContent.includes("PLAID_ENV=development"));
      if (originalContent.includes("DATABASE_TYPE")) {
        assert.ok(updatedContent.includes("DATABASE_TYPE="));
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

test("/api/plaid/config endpoints", async (t) => {
  await t.test("GET returns current configuration status and masked client ID", async () => {
    setPlaidRuntimeCredentials("6ab46ef6c23a71000cb88077", "dfe81cf778699d733234eb6398631b", "sandbox");

    const response = await GET();
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.isConfigured, true);
    assert.equal(data.maskedClientId, "6ab4...8077");
    assert.equal(data.environment, "sandbox");
    assert.equal(data.hasSecret, true);
  });

  await t.test("POST rejects missing clientId", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      body: JSON.stringify({ clientId: "", secret: "sec", environment: "sandbox" }),
    });

    const response = await POST(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Client ID is required"));
  });

  await t.test("POST rejects missing secret", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      body: JSON.stringify({ clientId: "id", secret: "", environment: "sandbox" }),
    });

    const response = await POST(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Secret is required"));
  });

  await t.test("POST rejects invalid environment", async () => {
    const req = new NextRequest("http://localhost:3000/api/plaid/config", {
      method: "POST",
      body: JSON.stringify({ clientId: "id", secret: "sec", environment: "invalid_env" }),
    });

    const response = await POST(req);
    assert.equal(response.status, 400);
    const data = await response.json();
    assert.ok(data.error.includes("Invalid environment"));
  });

  await t.test("POST saves credentials with skipVerification flag", async () => {
    const envPath = path.resolve(process.cwd(), ".env.local");
    const originalContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";

    try {
      const req = new NextRequest("http://localhost:3000/api/plaid/config", {
        method: "POST",
        body: JSON.stringify({
          clientId: "new_client_id_test",
          secret: "new_secret_test",
          environment: "sandbox",
          skipVerification: true,
        }),
      });

      const response = await POST(req);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.success, true);
      assert.equal(data.isConfigured, true);

      const cfg = getPlaidConfig();
      assert.equal(cfg.clientId, "new_client_id_test");
      assert.equal(cfg.secret, "new_secret_test");
    } finally {
      fs.writeFileSync(envPath, originalContent, "utf-8");
    }
  });
});
