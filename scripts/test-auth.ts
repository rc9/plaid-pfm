import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { SqliteAdapter } from "../src/lib/db/sqlite";
import { PrismaPostgresAdapter } from "../src/lib/db/prisma-postgres";
import {
  getRPConfig,
  createPasskeyRegistrationOptions,
  createPasskeyAuthenticationOptions,
} from "../src/lib/auth/passkey";
import {
  signSessionJwt,
  verifySessionJwt,
  getAuthenticatedUser,
  requireAuth,
  UnauthorizedError,
} from "../src/lib/auth/session";
import {
  isUnauthorizedError,
  toUnauthorizedResponse,
  handleAuthError,
} from "../src/lib/auth/http";
import { setDownloadedOnPhoneOverride } from "../src/lib/pwa";
import { pwaStorage } from "../src/lib/pwa-storage";
import { NextResponse } from "next/server";

// Setup browser globals for test environment
class MockIDBRequest {
  result: any = null;
  error: any = null;
  onsuccess: any = null;
  onerror: any = null;
  onupgradeneeded: any = null;
}

class MockIDBTransaction {
  db: any;
  mode: string;
  oncomplete: any = null;
  onerror: any = null;
  onabort: any = null;

  constructor(db: any, mode: string) {
    this.db = db;
    this.mode = mode;
  }

  objectStore(name: string) {
    return this.db.stores.get(name);
  }
}

class MockIDBObjectStore {
  name: string;
  keyPath: string;
  data = new Map<any, any>();

  constructor(name: string, keyPath: string) {
    this.name = name;
    this.keyPath = keyPath;
  }

  createIndex(name: string, keyPath: string) {
    return {};
  }

  get(key: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      req.result = this.data.get(key);
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  getAll() {
    const req = new MockIDBRequest();
    setTimeout(() => {
      req.result = Array.from(this.data.values());
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  put(value: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      const key = value[this.keyPath];
      this.data.set(key, value);
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }

  clear() {
    const req = new MockIDBRequest();
    setTimeout(() => {
      this.data.clear();
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }
}

class MockIDBDatabase {
  name: string;
  version: number;
  stores = new Map<string, MockIDBObjectStore>();
  objectStoreNames = {
    contains: (name: string) => this.stores.has(name),
  };
  onclose: any = null;

  constructor(name: string, version: number) {
    this.name = name;
    this.version = version;
  }

  createObjectStore(name: string, options: { keyPath: string }) {
    const store = new MockIDBObjectStore(name, options.keyPath);
    this.stores.set(name, store);
    return store;
  }

  transaction(storeNames: string | string[], mode: string) {
    const tx = new MockIDBTransaction(this, mode);
    setTimeout(() => {
      if (tx.oncomplete) tx.oncomplete();
    }, 5);
    return tx;
  }

  close() {
    if (this.onclose) this.onclose();
  }
}

const mockIndexedDB = {
  db: new MockIDBDatabase("ego-pfm-db", 1),
  open(name: string, version: number) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      req.result = this.db;
      if (req.onupgradeneeded) {
        req.onupgradeneeded({ target: req });
      }
      if (req.onsuccess) {
        req.onsuccess();
      }
    }, 0);
    return req;
  },
};

(global as any).indexedDB = mockIndexedDB;
(global as any).window = {
  indexedDB: mockIndexedDB,
  matchMedia: () => ({ matches: false }),
  navigator: {
    userAgent: "Mozilla/5.0",
  },
};
Object.defineProperty(global, "navigator", {
  value: (global as any).window.navigator,
  configurable: true,
  writable: true,
});

test("SQLite Adapter - Auth, Users & Passkeys", async (t) => {
  const testDbDir = path.join(process.cwd(), "tmp_test");
  const testDbPath = path.join(testDbDir, `auth_test_${Date.now()}.db`);
  const adapter = new SqliteAdapter(testDbPath);

  t.after(() => {
    try {
      if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
      if (fs.existsSync(testDbDir)) fs.rmdirSync(testDbDir);
    } catch {}
  });

  await t.test("upsertUser creates and updates user", async () => {
    const user = await adapter.upsertUser({
      email: "test@egopfm.local",
      name: "Test User",
      image: "https://example.com/avatar.png",
    });

    assert.ok(user.id);
    assert.equal(user.email, "test@egopfm.local");
    assert.equal(user.name, "Test User");

    const fetched = await adapter.getUserById(user.id);
    assert.ok(fetched);
    assert.equal(fetched?.email, "test@egopfm.local");

    const fetchedByEmail = await adapter.getUserByEmail("test@egopfm.local");
    assert.ok(fetchedByEmail);
    assert.equal(fetchedByEmail?.id, user.id);

    // Update user
    const updated = await adapter.upsertUser({
      email: "test@egopfm.local",
      name: "Updated Name",
    });
    assert.equal(updated.name, "Updated Name");
  });

  await t.test("Passkey credential lifecycle: save, get, update counter, delete", async () => {
    const user = await adapter.getUserByEmail("test@egopfm.local");
    assert.ok(user);

    const credentialId = "cred_base64url_test_123";
    const dummyPublicKey = Buffer.from("dummy_public_key_bytes_123456789").toString("base64url");

    await adapter.savePasskey({
      id: credentialId,
      user_id: user!.id,
      public_key: dummyPublicKey,
      counter: 0,
      device_type: "singleDevice",
      backed_up: false,
      transports: JSON.stringify(["internal"]),
      aaguid: "00000000-0000-0000-0000-000000000000",
      name: "iPhone Face ID",
    });

    const passkey = await adapter.getPasskeyById(credentialId);
    assert.ok(passkey);
    assert.equal(passkey?.id, credentialId);
    assert.equal(passkey?.user_id, user!.id);
    assert.equal(passkey?.public_key, dummyPublicKey);
    assert.equal(passkey?.counter, 0);
    assert.equal(passkey?.name, "iPhone Face ID");

    // Retrieve by user ID
    const list = await adapter.getPasskeysByUserId(user!.id);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, credentialId);

    // Update counter
    await adapter.updatePasskeyCounter(credentialId, 1);
    const updatedPasskey = await adapter.getPasskeyById(credentialId);
    assert.equal(updatedPasskey?.counter, 1);

    // Delete passkey
    await adapter.deletePasskey(credentialId, user!.id);
    const deleted = await adapter.getPasskeyById(credentialId);
    assert.equal(deleted, null);
  });

  await t.test("Session lifecycle: create, get by token with user relation, delete", async () => {
    const user = await adapter.getUserByEmail("test@egopfm.local");
    assert.ok(user);

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    const session = await adapter.createSession({
      userId: user!.id,
      token,
      expiresAt,
      userAgent: "Ego Test Agent",
    });

    assert.ok(session.id);
    assert.equal(session.user_id, user!.id);
    assert.equal(session.token, token);

    const sessionWithUser = await adapter.getSessionByToken(token);
    assert.ok(sessionWithUser);
    assert.equal(sessionWithUser?.token, token);
    assert.equal(sessionWithUser?.user.email, "test@egopfm.local");

    await adapter.deleteSession(token);
    const deletedSession = await adapter.getSessionByToken(token);
    assert.equal(deletedSession, null);
  });

  await t.test("Account scoping and data isolation by user (SQLite)", async () => {
    const userA = await adapter.upsertUser({ email: "user_a@egopfm.local", name: "User A" });
    const userB = await adapter.upsertUser({ email: "user_b@egopfm.local", name: "User B" });

    // Save accounts for user A
    await adapter.saveAccounts([
      {
        id: "acc_sqlite_a_1",
        user_id: userA.id,
        item_id: null,
        name: "User A Checking",
        official_name: "User A Checking Account",
        mask: "1111",
        type: "depository",
        subtype: "checking",
        current_balance: 5000,
        available_balance: 5000,
        limit_amount: null,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    // Save accounts for user B
    await adapter.saveAccounts([
      {
        id: "acc_sqlite_b_1",
        user_id: userB.id,
        item_id: null,
        name: "User B Savings",
        official_name: "User B Savings Account",
        mask: "2222",
        type: "depository",
        subtype: "savings",
        current_balance: 12000,
        available_balance: 12000,
        limit_amount: null,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    // User A can only get User A accounts
    const aAccounts = await adapter.getAccounts({ userId: userA.id });
    assert.equal(aAccounts.length, 1);
    assert.equal(aAccounts[0].id, "acc_sqlite_a_1");
    assert.equal(aAccounts[0].user_id, userA.id);

    // User B can only get User B accounts
    const bAccounts = await adapter.getAccounts({ userId: userB.id });
    assert.equal(bAccounts.length, 1);
    assert.equal(bAccounts[0].id, "acc_sqlite_b_1");
    assert.equal(bAccounts[0].user_id, userB.id);

    // getAccount with userId check
    const aSingle = await adapter.getAccount("acc_sqlite_a_1", userA.id);
    assert.ok(aSingle);
    assert.equal(aSingle?.id, "acc_sqlite_a_1");

    const aSingleByB = await adapter.getAccount("acc_sqlite_a_1", userB.id);
    assert.equal(aSingleByB, null); // User B cannot access User A's account
  });
});

test("PostgreSQL Adapter - Auth, Users & Passkeys", async (t) => {
  const TEST_DATABASE_URL =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public";

  const adapter = new PrismaPostgresAdapter(TEST_DATABASE_URL);

  await t.test("initializes and cleans previous test user", async () => {
    await adapter.init();
    const existing = await adapter.getUserByEmail("pg_test_auth@egopfm.local");
    if (existing) {
      await adapter.deleteUserSessions(existing.id);
      const passkeys = await adapter.getPasskeysByUserId(existing.id);
      for (const pk of passkeys) {
        await adapter.deletePasskey(pk.id, existing.id);
      }
    }
  });

  await t.test("upsertUser and fetch operations", async () => {
    const user = await adapter.upsertUser({
      email: "pg_test_auth@egopfm.local",
      name: "Postgres Auth User",
      image: null,
    });

    assert.ok(user.id);
    assert.equal(user.email, "pg_test_auth@egopfm.local");

    const byId = await adapter.getUserById(user.id);
    assert.ok(byId);
    assert.equal(byId?.email, user.email);

    const byEmail = await adapter.getUserByEmail(user.email);
    assert.ok(byEmail);
    assert.equal(byEmail?.id, user.id);
  });

  await t.test("Passkey credential lifecycle in PostgreSQL", async () => {
    const user = await adapter.getUserByEmail("pg_test_auth@egopfm.local");
    assert.ok(user);

    const credId = "pg_cred_base64url_test_456";
    const dummyKey = Buffer.from("pg_dummy_public_key_bytes").toString("base64url");

    await adapter.savePasskey({
      id: credId,
      user_id: user!.id,
      public_key: dummyKey,
      counter: 0,
      device_type: "multiDevice",
      backed_up: true,
      transports: JSON.stringify(["hybrid", "internal"]),
      name: "MacBook Touch ID",
    });

    const pk = await adapter.getPasskeyById(credId);
    assert.ok(pk);
    assert.equal(pk?.id, credId);
    assert.equal(pk?.public_key, dummyKey);
    assert.equal(pk?.counter, 0);
    assert.equal(pk?.backed_up, true);

    await adapter.updatePasskeyCounter(credId, 5);
    const updated = await adapter.getPasskeyById(credId);
    assert.equal(updated?.counter, 5);

    await adapter.deletePasskey(credId, user!.id);
    const deleted = await adapter.getPasskeyById(credId);
    assert.equal(deleted, null);
  });

  await t.test("Session lifecycle in PostgreSQL", async () => {
    const user = await adapter.getUserByEmail("pg_test_auth@egopfm.local");
    assert.ok(user);

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 86400000);

    const session = await adapter.createSession({
      userId: user!.id,
      token,
      expiresAt,
      userAgent: "Ego Test Agent PG",
    });

    assert.ok(session.id);
    assert.equal(session.token, token);

    const found = await adapter.getSessionByToken(token);
    assert.ok(found);
    assert.equal(found?.user.email, user!.email);

    await adapter.deleteSession(token);
    const deleted = await adapter.getSessionByToken(token);
    assert.equal(deleted, null);
  });

  await t.test("Account scoping and data isolation by user (PostgreSQL)", async () => {
    const userA = await adapter.upsertUser({ email: "pg_user_a@egopfm.local", name: "PG User A" });
    const userB = await adapter.upsertUser({ email: "pg_user_b@egopfm.local", name: "PG User B" });

    // Save accounts for user A
    await adapter.saveAccounts([
      {
        id: "acc_pg_a_1",
        user_id: userA.id,
        item_id: null,
        name: "PG User A Checking",
        official_name: "PG User A Checking Account",
        mask: "3333",
        type: "depository",
        subtype: "checking",
        current_balance: 7500,
        available_balance: 7500,
        limit_amount: null,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    // Save accounts for user B
    await adapter.saveAccounts([
      {
        id: "acc_pg_b_1",
        user_id: userB.id,
        item_id: null,
        name: "PG User B Savings",
        official_name: "PG User B Savings Account",
        mask: "4444",
        type: "depository",
        subtype: "savings",
        current_balance: 15000,
        available_balance: 15000,
        limit_amount: null,
        iso_currency_code: "USD",
        color_gradient: null,
      },
    ]);

    // User A can only get User A accounts
    const aAccounts = await adapter.getAccounts({ userId: userA.id });
    assert.equal(aAccounts.length, 1);
    assert.equal(aAccounts[0].id, "acc_pg_a_1");
    assert.equal(aAccounts[0].user_id, userA.id);

    // User B can only get User B accounts
    const bAccounts = await adapter.getAccounts({ userId: userB.id });
    assert.equal(bAccounts.length, 1);
    assert.equal(bAccounts[0].id, "acc_pg_b_1");
    assert.equal(bAccounts[0].user_id, userB.id);

    // getAccount with userId check
    const aSingle = await adapter.getAccount("acc_pg_a_1", userA.id);
    assert.ok(aSingle);
    assert.equal(aSingle?.id, "acc_pg_a_1");

    const aSingleByB = await adapter.getAccount("acc_pg_a_1", userB.id);
    assert.equal(aSingleByB, null); // User B cannot access User A's account
  });
});

test("Backend Request Authentication & Token Verification (requireAuth & HTTP auth helpers)", async (t) => {
  const TEST_DATABASE_URL =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public";
  const adapter = new PrismaPostgresAdapter(TEST_DATABASE_URL);
  await adapter.init();

  const user = await adapter.upsertUser({
    email: "auth_guard_tester@egopfm.local",
    name: "Auth Guard Tester",
  });

  const validJwt = await signSessionJwt({
    userId: user.id,
    email: user.email,
    name: user.name,
    image: null,
    sessionId: "sess_guard_test",
    token: "tok_guard_test",
  });

  await t.test("requireAuth throws UnauthorizedError without authentication, and toUnauthorizedResponse produces 401", async () => {
    const req = new Request("http://localhost:3000/api/accounts");
    await assert.rejects(async () => {
      await requireAuth(req);
    }, (err: unknown) => {
      assert.ok(isUnauthorizedError(err));
      assert.ok(err instanceof UnauthorizedError);
      const res = toUnauthorizedResponse(err);
      assert.equal(res.status, 401);
      return true;
    });
  });

  await t.test("authenticates request with valid Bearer JWT header", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        authorization: `Bearer ${validJwt}`,
      },
    });
    const result = await requireAuth(req);
    assert.equal(result.user.id, user.id);
    assert.equal(result.user.email, user.email);
  });

  await t.test("authenticates request with x-auth-token header", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        "x-auth-token": validJwt,
      },
    });
    const result = await requireAuth(req);
    assert.equal(result.user.id, user.id);
  });

  await t.test("authenticates request with cookie header", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        cookie: `ego_session=${validJwt}`,
      },
    });
    const result = await requireAuth(req);
    assert.equal(result.user.id, user.id);
  });

  await t.test("rejects tampered or invalid JWT with UnauthorizedError", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        authorization: `Bearer ${validJwt}invalid`,
      },
    });
    await assert.rejects(async () => {
      await requireAuth(req);
    }, (err: unknown) => {
      assert.ok(isUnauthorizedError(err));
      const res = toUnauthorizedResponse(err);
      assert.equal(res.status, 401);
      return true;
    });
  });
});

test("Passkey & WebAuthn Options Generation", async (t) => {
  await t.test("getRPConfig extracts host, rpID, and origin correctly", () => {
    const req = new Request("http://localhost:3000/api/auth/passkey/register-options", {
      headers: {
        host: "pfm.ryokou.com",
        "x-forwarded-proto": "https",
      },
    });

    const config = getRPConfig(req);
    assert.equal(config.rpID, "pfm.ryokou.com");
    assert.equal(config.origin, "https://pfm.ryokou.com");
  });

  await t.test("createPasskeyRegistrationOptions builds valid WebAuthn options", async () => {
    const user = {
      id: "usr_12345",
      email: "alice@example.com",
      name: "Alice Example",
      image: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const options = await createPasskeyRegistrationOptions(user, [], "localhost");
    assert.ok(options.challenge);
    assert.equal(options.rp.name, "Ego PFM");
    assert.equal(options.rp.id, "localhost");
    assert.equal(options.user.name, "alice@example.com");
    assert.equal(options.user.displayName, "Alice Example");
    assert.ok(options.pubKeyCredParams.length > 0);
  });

  await t.test("createPasskeyAuthenticationOptions builds valid assertion options", async () => {
    const options = await createPasskeyAuthenticationOptions(null, "localhost");
    assert.ok(options.challenge);
    assert.equal(options.rpId, "localhost");
    assert.equal(options.allowCredentials, undefined); // resident key supported
  });
});

test("Jose Session JWT Signing and Verification", async (t) => {
  await t.test("signs and verifies valid session JWT", async () => {
    const payload = {
      userId: "usr_jwt_test",
      email: "jwt@egopfm.local",
      name: "JWT User",
      image: null,
      sessionId: "sess_123",
      token: "tok_456",
    };

    const jwt = await signSessionJwt(payload, "1h");
    assert.ok(typeof jwt === "string");
    assert.ok(jwt.split(".").length === 3);

    const verified = await verifySessionJwt(jwt);
    assert.ok(verified);
    assert.equal(verified?.userId, "usr_jwt_test");
    assert.equal(verified?.email, "jwt@egopfm.local");
    assert.equal(verified?.token, "tok_456");
  });

  await t.test("rejects tampered JWT", async () => {
    const payload = {
      userId: "usr_jwt_test",
      email: "jwt@egopfm.local",
      name: "JWT User",
      image: null,
      sessionId: "sess_123",
      token: "tok_456",
    };

    const jwt = await signSessionJwt(payload, "1h");
    const tampered = jwt.slice(0, -5) + "aaaaa";
    const verified = await verifySessionJwt(tampered);
    assert.equal(verified, null);
  });
});

test("PWA Storage Auth Caching", async (t) => {
  const mockUser = {
    id: "usr_pwa_test",
    email: "pwa@egopfm.local",
    name: "PWA User",
    image: null,
  };

  await t.test("does NOT cache auth user when not downloaded on phone", async () => {
    setDownloadedOnPhoneOverride(false);
    await pwaStorage.saveAuthUser(mockUser);
    const cached = await pwaStorage.getAuthUser();
    assert.equal(cached, null);
  });

  await t.test("caches and retrieves auth user when downloaded on phone", async () => {
    setDownloadedOnPhoneOverride(true);
    await pwaStorage.saveAuthUser(mockUser);
    const cached = await pwaStorage.getAuthUser();
    assert.ok(cached);
    assert.equal(cached?.id, "usr_pwa_test");
    assert.equal(cached?.email, "pwa@egopfm.local");

    // Clearing
    await pwaStorage.saveAuthUser(null);
    const cleared = await pwaStorage.getAuthUser();
    assert.equal(cleared, null);

    setDownloadedOnPhoneOverride(null);
  });
});
