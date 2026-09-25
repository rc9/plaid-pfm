import test from "node:test";
import assert from "node:assert/strict";
import {
  isStandalone,
  isPhoneDevice,
  isDownloadedOnPhone,
  setDownloadedOnPhoneOverride,
} from "../src/lib/pwa";
import { pwaStorage } from "../src/lib/pwa-storage";
import { STORES, openDb, closeDb } from "../src/lib/indexed-db";
import { Account, FinancialStats, Transaction } from "../src/lib/db/types";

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

class MockIDBIndex {
  store: MockIDBObjectStore;
  name: string;
  keyPath: string;

  constructor(store: MockIDBObjectStore, name: string, keyPath: string) {
    this.store = store;
    this.name = name;
    this.keyPath = keyPath;
  }

  getAll(query?: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      const items = Array.from(this.store.data.values()).filter((item: any) => {
        return query === undefined || item[this.keyPath] === query;
      });
      req.result = items;
      if (req.onsuccess) req.onsuccess();
    }, 0);
    return req;
  }
}

class MockIDBObjectStore {
  name: string;
  keyPath: string;
  data = new Map<any, any>();
  indexes = new Map<string, MockIDBIndex>();

  constructor(name: string, keyPath: string) {
    this.name = name;
    this.keyPath = keyPath;
  }

  createIndex(name: string, keyPath: string) {
    const index = new MockIDBIndex(this, name, keyPath);
    this.indexes.set(name, index);
    return index;
  }

  index(name: string) {
    const idx = this.indexes.get(name);
    if (!idx) throw new Error(`Index not found: ${name}`);
    return idx;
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

  delete(key: any) {
    const req = new MockIDBRequest();
    setTimeout(() => {
      this.data.delete(key);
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

(global as any).window = {
  indexedDB: mockIndexedDB,
  innerWidth: 390,
  matchMedia: (query: string) => ({
    matches: query === "(display-mode: standalone)" || query === "(pointer: coarse)",
  }),
  navigator: {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    standalone: true,
  },
};
Object.defineProperty(global, "navigator", {
  value: (global as any).window.navigator,
  configurable: true,
  writable: true,
});

test("pwa-utils detection", async (t) => {
  await t.test("detects standalone display mode", () => {
    assert.equal(isStandalone(), true);
  });

  await t.test("detects phone device", () => {
    assert.equal(isPhoneDevice(), true);
  });

  await t.test("detects downloaded on phone when both standalone and phone", () => {
    assert.equal(isDownloadedOnPhone(), true);
  });

  await t.test("respects downloaded on phone override", () => {
    setDownloadedOnPhoneOverride(false);
    assert.equal(isDownloadedOnPhone(), false);

    setDownloadedOnPhoneOverride(true);
    assert.equal(isDownloadedOnPhone(), true);

    setDownloadedOnPhoneOverride(null);
  });
});

test("pwaStorage - when NOT downloaded on phone", async (t) => {
  setDownloadedOnPhoneOverride(false);
  closeDb();

  const mockAccount: Account = {
    id: "acc_1",
    item_id: "item_1",
    name: "Sapphire Reserve",
    official_name: "Chase Sapphire Reserve",
    mask: "1234",
    type: "credit",
    subtype: "credit card",
    current_balance: 1500,
    available_balance: 8500,
    limit_amount: 10000,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  await t.test("does NOT save accounts to indexeddb", async () => {
    await pwaStorage.saveAccounts([mockAccount]);
    const accounts = await pwaStorage.getAccounts();
    assert.deepEqual(accounts, []);
  });

  await t.test("does NOT save stats to indexeddb", async () => {
    const stats: FinancialStats = {
      netWorth: 50000,
      totalAssets: 60000,
      totalLiabilities: 10000,
      cashAssets: 20000,
      investmentAssets: 40000,
      creditDebt: 2000,
      mortgageDebt: 0,
      otherDebt: 8000,
      totalSpend: 3200,
      totalIncome: 7500,
      netCashflow: 4300,
      totalCreditDebt: 2000,
      totalLiquidAssets: 20000,
      categories: [],
      accounts: [],
    };
    await pwaStorage.saveStats("all", stats);
    const retrieved = await pwaStorage.getStats("all");
    assert.equal(retrieved, null);
  });

  await t.test("does NOT save or return transactions", async () => {
    const tx: Transaction = {
      id: "tx_1",
      account_id: "acc_1",
      amount: 45.5,
      date: "2026-09-20",
      authorized_date: null,
      name: "Starbucks",
      merchant_name: "Starbucks",
      category: "Food & Drink",
      category_detailed: "Coffee Shop",
      pending: false,
      payment_channel: "in store",
      iso_currency_code: "USD",
      notes: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    await pwaStorage.saveTransactions([tx]);
    const res = await pwaStorage.getTransactions();
    assert.equal(res.total, 0);
    assert.deepEqual(res.transactions, []);
  });

  await t.test("does NOT save or return plaid config to indexeddb", async () => {
    await pwaStorage.savePlaidConfig({
      clientId: "phone_client_id",
      secret: "phone_secret",
      environment: "sandbox",
    });
    const config = await pwaStorage.getPlaidConfig();
    assert.equal(config, null);
  });
});

test("pwaStorage - when downloaded on phone", async (t) => {
  setDownloadedOnPhoneOverride(true);
  closeDb();

  const mockAccount1: Account = {
    id: "acc_1",
    item_id: "item_1",
    name: "Chase Sapphire",
    official_name: null,
    mask: "1111",
    type: "credit",
    subtype: "credit card",
    current_balance: 1200,
    available_balance: 8800,
    limit_amount: 10000,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  const mockAccount2: Account = {
    id: "acc_2",
    item_id: "item_2",
    name: "Checking",
    official_name: null,
    mask: "2222",
    type: "depository",
    subtype: "checking",
    current_balance: 5400,
    available_balance: 5400,
    limit_amount: null,
    iso_currency_code: "USD",
    color_gradient: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };

  await t.test("saves and retrieves accounts", async () => {
    await pwaStorage.saveAccounts([mockAccount1, mockAccount2]);
    const accounts = await pwaStorage.getAccounts();
    assert.equal(accounts.length, 2);
    assert.equal(accounts[0].name, "Chase Sapphire");
  });

  await t.test("saves and retrieves financial stats", async () => {
    const stats: FinancialStats = {
      netWorth: 4200,
      totalAssets: 5400,
      totalLiabilities: 1200,
      cashAssets: 5400,
      investmentAssets: 0,
      creditDebt: 1200,
      mortgageDebt: 0,
      otherDebt: 0,
      totalSpend: 1200,
      totalIncome: 3500,
      netCashflow: 2300,
      totalCreditDebt: 1200,
      totalLiquidAssets: 5400,
      categories: [{ category: "Dining", amount: 200, percentage: 10, count: 4 }],
      accounts: [],
    };
    await pwaStorage.saveStats("stats_all_all", stats);
    const retrieved = await pwaStorage.getStats("stats_all_all");
    assert.ok(retrieved);
    assert.equal(retrieved?.netWorth, 4200);
  });

  await t.test("saves, filters, and sorts transactions", async () => {
    const txs: Transaction[] = [
      {
        id: "tx_1",
        account_id: "acc_1",
        amount: 50.0,
        date: "2026-09-21",
        authorized_date: null,
        name: "Trader Joe's",
        merchant_name: "Trader Joe's",
        category: "Groceries",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-21T00:00:00Z",
        updated_at: "2026-09-21T00:00:00Z",
      },
      {
        id: "tx_2",
        account_id: "acc_1",
        amount: 15.0,
        date: "2026-09-22",
        authorized_date: null,
        name: "Blue Bottle Coffee",
        merchant_name: "Blue Bottle",
        category: "Dining",
        category_detailed: null,
        pending: false,
        payment_channel: "in store",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-22T00:00:00Z",
        updated_at: "2026-09-22T00:00:00Z",
      },
      {
        id: "tx_3",
        account_id: "acc_2",
        amount: -2500.0,
        date: "2026-09-20",
        authorized_date: null,
        name: "Payroll Direct Deposit",
        merchant_name: "Acme Corp",
        category: "Income",
        category_detailed: null,
        pending: false,
        payment_channel: "online",
        iso_currency_code: "USD",
        notes: null,
        created_at: "2026-09-20T00:00:00Z",
        updated_at: "2026-09-20T00:00:00Z",
      },
    ];

    await pwaStorage.saveTransactions(txs);

    // All transactions
    const all = await pwaStorage.getTransactions();
    assert.equal(all.total, 3);
    assert.equal(all.transactions[0].id, "tx_2"); // latest date first by default

    // Filter by account
    const acc1Txs = await pwaStorage.getTransactions({ accountId: "acc_1" });
    assert.equal(acc1Txs.total, 2);

    // Filter by search
    const searchTxs = await pwaStorage.getTransactions({ search: "coffee" });
    assert.equal(searchTxs.total, 1);
    assert.equal(searchTxs.transactions[0].name, "Blue Bottle Coffee");

    // Filter by expense
    const expenseTxs = await pwaStorage.getTransactions({ type: "expense" });
    assert.equal(expenseTxs.total, 2);

    // Filter by income
    const incomeTxs = await pwaStorage.getTransactions({ type: "income" });
    assert.equal(incomeTxs.total, 1);
    assert.equal(incomeTxs.transactions[0].name, "Payroll Direct Deposit");
  });

  await t.test("saves, updates, and retrieves plaid config", async () => {
    await pwaStorage.savePlaidConfig({
      clientId: "test_pwa_client_id",
      secret: "test_pwa_secret",
      environment: "sandbox",
    });
    const config = await pwaStorage.getPlaidConfig();
    assert.ok(config);
    assert.equal(config?.clientId, "test_pwa_client_id");
    assert.equal(config?.secret, "test_pwa_secret");
    assert.equal(config?.environment, "sandbox");
    assert.ok(config?.updatedAt);

    // Update config
    await pwaStorage.savePlaidConfig({
      clientId: "updated_client_id",
      secret: "updated_secret",
      environment: "development",
    });
    const updated = await pwaStorage.getPlaidConfig();
    assert.ok(updated);
    assert.equal(updated?.clientId, "updated_client_id");
    assert.equal(updated?.secret, "updated_secret");
    assert.equal(updated?.environment, "development");
  });

  await t.test("saves and retrieves server plaid configuration status", async () => {
    await pwaStorage.saveServerPlaidStatus(true);
    const status = await pwaStorage.getServerPlaidStatus();
    assert.equal(status, true);

    await pwaStorage.saveServerPlaidStatus(false);
    const statusFalse = await pwaStorage.getServerPlaidStatus();
    assert.equal(statusFalse, false);
  });

  await t.test("clears all local data", async () => {
    await pwaStorage.clearAllLocalData();
    const accounts = await pwaStorage.getAccounts();
    assert.equal(accounts.length, 0);

    const txs = await pwaStorage.getTransactions();
    assert.equal(txs.total, 0);
  });
});
