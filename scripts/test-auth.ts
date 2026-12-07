import { describe, it, expect, assert, vi, beforeAll } from "vitest";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import {PrismaPostgresAdapter} from "../lib/db/prisma-postgres";
import { PrismaUserAdapter } from "../domains/users/adapters/PrismaUserAdapter";
import { LocalPasswordIdentityProvider } from "../domains/users/adapters/LocalPasswordIdentityProvider";
import { UserService } from "../domains/users/services/UserService";
import {
  createPasskeyAuthenticationOptions,
  createPasskeyRegistrationOptions,
  getRPConfig,
} from "../lib/auth/passkey";
import {requireAuth, signSessionJwt, UnauthorizedError, verifySessionJwt,} from "../lib/auth/session";
import {isUnauthorizedError, toUnauthorizedResponse,} from "../lib/auth/http";
import {setDownloadedOnPhoneOverride} from "../lib/pwa";
import {pwaStorage} from "../lib/pwa-storage";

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

describe("PostgreSQL Adapter - Auth, Users & Passkeys", () => {
  const TEST_DATABASE_URL =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public";

  const adapter = new PrismaPostgresAdapter(TEST_DATABASE_URL);

  it("initializes and cleans previous test user", async () => {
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

  it("upsertUser and fetch operations", async () => {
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

  it("UserAuthentication salted password lifecycle in PostgreSQL", async () => {
    const email = "pg_password_user@egopfm.local";
    const existing = await adapter.getUserByEmail(email);
    if (existing) {
      await adapter.deleteUserAuthentication(existing.id, "password");
      await adapter.deleteUserSessions(existing.id);
    }

    const repo = new PrismaUserAdapter(adapter);
    const service = new UserService(repo, new LocalPasswordIdentityProvider(repo));

    if (!existing) {
      const created = await service.signUpWithEmailPassword({
        email,
        password: "pg-password-test-123",
        name: "PG Password User",
      });
      assert.equal(created.email, email);
    } else {
      const { hashPassword } = await import("../lib/auth/password");
      const { hash, salt } = await hashPassword("pg-password-test-123");
      await adapter.upsertUserAuthentication({
        userId: existing.id,
        provider: "password",
        providerUserId: email,
        passwordHash: hash,
        passwordSalt: salt,
      });
    }

    const user = await adapter.getUserByEmail(email);
    assert.ok(user);
    const authRow = await adapter.getUserAuthentication(user!.id, "password");
    assert.ok(authRow);
    assert.equal(authRow?.provider, "password");
    assert.ok(authRow?.password_salt);
    assert.ok(authRow?.password_hash);
    assert.notEqual(authRow?.password_hash, "pg-password-test-123");

    const signedIn = await service.signInWithEmailPassword({
      email: "  PG_PASSWORD_USER@egopfm.local ",
      password: "pg-password-test-123",
    });
    assert.equal(signedIn.id, user!.id);

    let failed = false;
    try {
      await service.signInWithEmailPassword({
        email,
        password: "wrong-password",
      });
    } catch {
      failed = true;
    }
    assert.equal(failed, true);
  });

  it("Passkey credential lifecycle in PostgreSQL", async () => {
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

  it("Session lifecycle in PostgreSQL", async () => {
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

  it("Account scoping and data isolation by user (PostgreSQL)", async () => {
    const userA = await adapter.upsertUser({ email: "pg_user_a@egopfm.local", name: "PG User A" });
    const userB = await adapter.upsertUser({ email: "pg_user_b@egopfm.local", name: "PG User B" });

    // Save accounts for user A
    await adapter.saveAccounts([
      {
        id: "acc_pg_a_1",
        plaid_account_id: "acc_pg_a_1",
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
        plaid_account_id: "acc_pg_b_1",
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

describe("Backend Request Authentication & Token Verification (requireAuth & HTTP auth helpers)", () => {
  const TEST_DATABASE_URL =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/plaid_pfm?schema=public";
  const adapter = new PrismaPostgresAdapter(TEST_DATABASE_URL);
  let user: any;
  let validJwt: string;

  beforeAll(async () => {
    await adapter.init();
    user = await adapter.upsertUser({
      email: "auth_guard_tester@egopfm.local",
      name: "Auth Guard Tester",
    });
    validJwt = await signSessionJwt({
      userId: user.id,
      email: user.email,
      name: user.name,
      image: null,
      sessionId: "sess_guard_test",
      token: "tok_guard_test",
    });
  });

  it("requireAuth throws UnauthorizedError without authentication, and toUnauthorizedResponse produces 401", async () => {
    const req = new Request("http://localhost:3000/api/accounts");
    try {
      await requireAuth(req);
      assert.fail("Should have thrown UnauthorizedError");
    } catch (err: unknown) {
      assert.ok(isUnauthorizedError(err));
      assert.ok(err instanceof UnauthorizedError);
      const res = toUnauthorizedResponse(err);
      assert.equal(res.status, 401);
    }
  });

  it("authenticates request with valid Bearer JWT header", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        authorization: `Bearer ${validJwt}`,
      },
    });
    const result = await requireAuth(req);
    assert.equal(result.user.id, user.id);
    assert.equal(result.user.email, user.email);
  });

  it("authenticates request with x-auth-token header", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        "x-auth-token": validJwt,
      },
    });
    const result = await requireAuth(req);
    assert.equal(result.user.id, user.id);
  });

  it("authenticates request with cookie header", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        cookie: `ego_session=${validJwt}`,
      },
    });
    const result = await requireAuth(req);
    assert.equal(result.user.id, user.id);
  });

  it("rejects tampered or invalid JWT with UnauthorizedError", async () => {
    const req = new Request("http://localhost:3000/api/accounts", {
      headers: {
        authorization: `Bearer ${validJwt}invalid`,
      },
    });
    try {
      await requireAuth(req);
      assert.fail("Should have thrown UnauthorizedError");
    } catch (err: unknown) {
      assert.ok(isUnauthorizedError(err));
      const res = toUnauthorizedResponse(err);
      assert.equal(res.status, 401);
    }
  });
});

describe("Passkey & WebAuthn Options Generation", () => {
  it("getRPConfig extracts host, rpID, and origin correctly", () => {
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

  it("createPasskeyRegistrationOptions builds valid WebAuthn options", async () => {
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

  it("createPasskeyAuthenticationOptions builds valid assertion options", async () => {
    const options = await createPasskeyAuthenticationOptions(null, "localhost");
    assert.ok(options.challenge);
    assert.equal(options.rpId, "localhost");
    assert.equal(options.allowCredentials, undefined); // resident key supported
  });
});

describe("Jose Session JWT Signing and Verification", () => {
  it("signs and verifies valid session JWT", async () => {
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

  it("rejects tampered JWT", async () => {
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

describe("PWA Storage Auth Caching", () => {
  const mockUser = {
    id: "usr_pwa_test",
    email: "pwa@egopfm.local",
    name: "PWA User",
    image: null,
  };

  it("does NOT cache auth user when not downloaded on phone", async () => {
    setDownloadedOnPhoneOverride(false);
    await pwaStorage.saveAuthUser(mockUser);
    const cached = await pwaStorage.getAuthUser();
    assert.equal(cached, null);
  });

  it("caches and retrieves auth user when downloaded on phone", async () => {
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
