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
import { signSessionJwt, verifySessionJwt } from "../src/lib/auth/session";
import { setDownloadedOnPhoneOverride } from "../src/lib/pwa";
import { pwaStorage } from "../src/lib/pwa-storage";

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
  db: new MockIDBDatabase("aura-pfm-db", 1),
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
      email: "test@aurapfm.local",
      name: "Test User",
      image: "https://example.com/avatar.png",
    });

    assert.ok(user.id);
    assert.equal(user.email, "test@aurapfm.local");
    assert.equal(user.name, "Test User");

    const fetched = await adapter.getUserById(user.id);
    assert.ok(fetched);
    assert.equal(fetched?.email, "test@aurapfm.local");

    const fetchedByEmail = await adapter.getUserByEmail("test@aurapfm.local");
    assert.ok(fetchedByEmail);
    assert.equal(fetchedByEmail?.id, user.id);

    // Update user
    const updated = await adapter.upsertUser({
      email: "test@aurapfm.local",
      name: "Updated Name",
    });
    assert.equal(updated.name, "Updated Name");
  });

  await t.test("Passkey credential lifecycle: save, get, update counter, delete", async () => {
    const user = await adapter.getUserByEmail("test@aurapfm.local");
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
    const user = await adapter.getUserByEmail("test@aurapfm.local");
    assert.ok(user);

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 86400000).toISOString();

    const session = await adapter.createSession({
      userId: user!.id,
      token,
      expiresAt,
      userAgent: "Aura Test Agent",
    });

    assert.ok(session.id);
    assert.equal(session.user_id, user!.id);
    assert.equal(session.token, token);

    const sessionWithUser = await adapter.getSessionByToken(token);
    assert.ok(sessionWithUser);
    assert.equal(sessionWithUser?.token, token);
    assert.equal(sessionWithUser?.user.email, "test@aurapfm.local");

    await adapter.deleteSession(token);
    const deletedSession = await adapter.getSessionByToken(token);
    assert.equal(deletedSession, null);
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
    const existing = await adapter.getUserByEmail("pg_test_auth@aurapfm.local");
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
      email: "pg_test_auth@aurapfm.local",
      name: "Postgres Auth User",
      image: null,
    });

    assert.ok(user.id);
    assert.equal(user.email, "pg_test_auth@aurapfm.local");

    const byId = await adapter.getUserById(user.id);
    assert.ok(byId);
    assert.equal(byId?.email, user.email);

    const byEmail = await adapter.getUserByEmail(user.email);
    assert.ok(byEmail);
    assert.equal(byEmail?.id, user.id);
  });

  await t.test("Passkey credential lifecycle in PostgreSQL", async () => {
    const user = await adapter.getUserByEmail("pg_test_auth@aurapfm.local");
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
    const user = await adapter.getUserByEmail("pg_test_auth@aurapfm.local");
    assert.ok(user);

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 86400000);

    const session = await adapter.createSession({
      userId: user!.id,
      token,
      expiresAt,
      userAgent: "Aura Test Agent PG",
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
    assert.equal(options.rp.name, "Aura PFM");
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
      email: "jwt@aurapfm.local",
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
    assert.equal(verified?.email, "jwt@aurapfm.local");
    assert.equal(verified?.token, "tok_456");
  });

  await t.test("rejects tampered JWT", async () => {
    const payload = {
      userId: "usr_jwt_test",
      email: "jwt@aurapfm.local",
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
    email: "pwa@aurapfm.local",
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
    assert.equal(cached?.email, "pwa@aurapfm.local");

    // Clearing
    await pwaStorage.saveAuthUser(null);
    const cleared = await pwaStorage.getAuthUser();
    assert.equal(cleared, null);

    setDownloadedOnPhoneOverride(null);
  });
});
