import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  DatabaseAdapter,
  PlaidLink,
  Account,
  Transaction,
  TransactionFilters,
  FinancialStats,
  CategorySummary,
  AccountSummary,
  User,
  PasskeyCredential,
  Session,
} from "./types";

const GRADIENT_PALETTES = [
  "from-cyan-400 via-teal-500 to-emerald-500",
  "from-amber-400 via-orange-500 to-rose-500",
  "from-purple-500 via-indigo-500 to-blue-600",
  "from-pink-500 via-rose-500 to-yellow-400",
  "from-emerald-400 via-green-500 to-teal-700",
  "from-fuchsia-500 via-purple-600 to-violet-800",
];

export class SqliteAdapter implements DatabaseAdapter {
  private db: Database.Database | null = null;
  private dbPath: string;
  private initialized = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  private getDb(): Database.Database {
    if (!this.db) {
      const dir = path.dirname(this.dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      this.db = new Database(this.dbPath);
      this.db.pragma("journal_mode = WAL");
      this.db.pragma("foreign_keys = ON");
    }
    return this.db;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const db = this.getDb();

    db.exec(`
      CREATE TABLE IF NOT EXISTS plaid_links (
        id TEXT PRIMARY KEY,
        access_token TEXT NOT NULL,
        item_id TEXT NOT NULL UNIQUE,
        institution_id TEXT,
        institution_name TEXT,
        sync_cursor TEXT,
        status TEXT NOT NULL DEFAULT 'good',
        client_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        item_id TEXT,
        name TEXT NOT NULL,
        official_name TEXT,
        mask TEXT,
        type TEXT NOT NULL,
        subtype TEXT,
        current_balance REAL NOT NULL DEFAULT 0,
        available_balance REAL,
        limit_amount REAL,
        iso_currency_code TEXT DEFAULT 'USD',
        color_gradient TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (item_id) REFERENCES plaid_links(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_account_user ON accounts(user_id);

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        amount REAL NOT NULL,
        date TEXT NOT NULL,
        authorized_date TEXT,
        name TEXT NOT NULL,
        merchant_name TEXT,
        category TEXT,
        category_detailed TEXT,
        pending INTEGER NOT NULL DEFAULT 0,
        payment_channel TEXT,
        iso_currency_code TEXT DEFAULT 'USD',
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);
      CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date DESC);
      CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category);

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT,
        image TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS passkey_credentials (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        public_key TEXT NOT NULL,
        counter INTEGER NOT NULL DEFAULT 0,
        device_type TEXT,
        backed_up INTEGER NOT NULL DEFAULT 0,
        transports TEXT,
        aaguid TEXT,
        name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_used_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_passkey_user ON passkey_credentials(user_id);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        user_agent TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_session_user ON sessions(user_id);
    `);

    try {
      db.exec("ALTER TABLE plaid_links ADD COLUMN user_id TEXT;");
    } catch {
      // Column may already exist
    }

    try {
      const pragmaAccts = db.prepare("PRAGMA table_info(accounts)").all() as any[];
      const hasUserId = pragmaAccts.some((col) => col.name === "user_id");
      if (!hasUserId) {
        db.exec("ALTER TABLE accounts ADD COLUMN user_id TEXT;");
      }
    } catch {
      // Column may already exist
    }

    // Ensure client_id column exists for existing tables
    try {
      const pragma = db.prepare("PRAGMA table_info(plaid_links)").all() as any[];
      const hasClientId = pragma.some((col) => col.name === "client_id");
      if (!hasClientId) {
        db.exec("ALTER TABLE plaid_links ADD COLUMN client_id TEXT;");
      }
    } catch {
      // column already exists
    }

    this.initialized = true;
  }

  async getPlaidLinks(userId?: string): Promise<PlaidLink[]> {
    await this.init();
    const db = this.getDb();
    if (userId) {
      return db.prepare("SELECT * FROM plaid_links WHERE user_id = ? ORDER BY created_at DESC").all(userId) as PlaidLink[];
    }
    return db.prepare("SELECT * FROM plaid_links ORDER BY created_at DESC").all() as PlaidLink[];
  }

  async getPlaidLink(id: string, userId?: string): Promise<PlaidLink | null> {
    await this.init();
    const db = this.getDb();
    if (userId) {
      const row = db.prepare("SELECT * FROM plaid_links WHERE user_id = ? AND (id = ? OR item_id = ?)").get(userId, id, id) as PlaidLink | undefined;
      return row || null;
    }
    const row = db.prepare("SELECT * FROM plaid_links WHERE id = ? OR item_id = ?").get(id, id) as PlaidLink | undefined;
    return row || null;
  }

  async savePlaidLink(link: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink> {
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO plaid_links (id, access_token, item_id, institution_id, institution_name, sync_cursor, status, client_id, user_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        access_token = excluded.access_token,
        institution_id = excluded.institution_id,
        institution_name = excluded.institution_name,
        sync_cursor = excluded.sync_cursor,
        status = excluded.status,
        client_id = excluded.client_id,
        user_id = COALESCE(excluded.user_id, plaid_links.user_id),
        updated_at = excluded.updated_at
    `).run(
      link.id,
      link.access_token,
      link.item_id,
      link.institution_id || null,
      link.institution_name || null,
      link.sync_cursor || null,
      link.status || "good",
      link.client_id || null,
      link.user_id || null,
      now,
      now
    );

    return (await this.getPlaidLink(link.id))!;
  }

  async updatePlaidLinkCursor(itemId: string, cursor: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare(`
      UPDATE plaid_links 
      SET sync_cursor = ?, updated_at = datetime('now') 
      WHERE id = ? OR item_id = ?
    `).run(cursor, itemId, itemId);
  }

  async deletePlaidLink(id: string, userId?: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    
    // Find all account IDs belonging to this link
    const query = userId
      ? "SELECT id FROM accounts WHERE (item_id = ? OR item_id IN (SELECT id FROM plaid_links WHERE item_id = ?)) AND user_id = ?"
      : "SELECT id FROM accounts WHERE item_id = ? OR item_id IN (SELECT id FROM plaid_links WHERE item_id = ?)";
    const params = userId ? [id, id, userId] : [id, id];
    const accounts = db.prepare(query).all(...params) as { id: string }[];
    const accountIds = accounts.map((a) => a.id);

    if (accountIds.length > 0) {
      const placeholders = accountIds.map(() => "?").join(",");
      db.prepare(`DELETE FROM transactions WHERE account_id IN (${placeholders})`).run(...accountIds);
      db.prepare(`DELETE FROM accounts WHERE id IN (${placeholders})`).run(...accountIds);
    }

    if (userId) {
      db.prepare("DELETE FROM plaid_links WHERE user_id = ? AND (id = ? OR item_id = ?)").run(userId, id, id);
    } else {
      db.prepare("DELETE FROM plaid_links WHERE id = ? OR item_id = ?").run(id, id);
    }
  }

  async getAccounts(filter?: string | { userId?: string; itemId?: string }): Promise<Account[]> {
    await this.init();
    const db = this.getDb();
    if (typeof filter === "string") {
      return db.prepare("SELECT * FROM accounts WHERE item_id = ? ORDER BY type, name").all(filter) as Account[];
    }
    const conditions: string[] = [];
    const params: any[] = [];
    if (filter?.userId) {
      conditions.push("user_id = ?");
      params.push(filter.userId);
    }
    if (filter?.itemId) {
      conditions.push("item_id = ?");
      params.push(filter.itemId);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    return db.prepare(`SELECT * FROM accounts ${where} ORDER BY type, name`).all(...params) as Account[];
  }

  async getAccount(id: string, userId?: string): Promise<Account | null> {
    await this.init();
    const db = this.getDb();
    if (userId) {
      const row = db.prepare("SELECT * FROM accounts WHERE id = ? AND user_id = ?").get(id, userId) as Account | undefined;
      return row || null;
    }
    const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as Account | undefined;
    return row || null;
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    const insertStmt = db.prepare(`
      INSERT INTO accounts (id, user_id, item_id, name, official_name, mask, type, subtype, current_balance, available_balance, limit_amount, iso_currency_code, color_gradient, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        user_id = excluded.user_id,
        item_id = excluded.item_id,
        name = excluded.name,
        official_name = excluded.official_name,
        mask = excluded.mask,
        type = excluded.type,
        subtype = excluded.subtype,
        current_balance = excluded.current_balance,
        available_balance = excluded.available_balance,
        limit_amount = excluded.limit_amount,
        iso_currency_code = excluded.iso_currency_code,
        color_gradient = coalesce(accounts.color_gradient, excluded.color_gradient),
        updated_at = excluded.updated_at
    `);

    // Fetch existing accounts to detect duplicates by user_id, mask and name
    const existingAccounts = db.prepare("SELECT * FROM accounts").all() as Account[];

    // Ensure fallback user exists if any account has missing user_id
    let defaultUserId: string | null = null;
    if (accounts.some((a) => !a.user_id)) {
      const demoUser = await this.upsertUser({
        email: "demo@egopfm.local",
        name: "Demo Investor",
      });
      defaultUserId = demoUser.id;
    }

    const insertMany = db.transaction((accts: Omit<Account, "created_at" | "updated_at">[]) => {
      for (let i = 0; i < accts.length; i++) {
        const a = { ...accts[i] };
        const resolvedUserId = a.user_id || defaultUserId!;

        // If an existing account matches user_id, mask, name, and type but has a different ID,
        // reuse the existing ID so existing transactions remain linked and data is overridden in place
        if (a.mask) {
          const duplicate = existingAccounts.find(
            (ea) =>
              ea.id !== a.id &&
              ea.user_id === resolvedUserId &&
              ea.mask === a.mask &&
              ea.name.trim().toLowerCase() === a.name.trim().toLowerCase() &&
              ea.type.toLowerCase() === a.type.toLowerCase()
          );
          if (duplicate) {
            a.id = duplicate.id;
          }
        }

        const gradient = a.color_gradient || GRADIENT_PALETTES[i % GRADIENT_PALETTES.length];
        insertStmt.run(
          a.id,
          resolvedUserId,
          a.item_id || null,
          a.name,
          a.official_name || null,
          a.mask || null,
          a.type,
          a.subtype || null,
          a.current_balance ?? 0,
          a.available_balance ?? null,
          a.limit_amount ?? null,
          a.iso_currency_code || "USD",
          gradient,
          now,
          now
        );
      }
    });

    insertMany(accounts);
  }

  async getTransactions(filters: TransactionFilters = {}): Promise<{ transactions: Transaction[]; total: number }> {
    await this.init();
    const db = this.getDb();

    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.userId) {
      conditions.push("a.user_id = ?");
      params.push(filters.userId);
    }

    if (filters.accountId && filters.accountId !== "all") {
      conditions.push("t.account_id = ?");
      params.push(filters.accountId);
    }

    if (filters.accountType && filters.accountType !== "all") {
      conditions.push("a.type = ?");
      params.push(filters.accountType);
    }

    if (filters.search && filters.search.trim()) {
      conditions.push("(t.name LIKE ? OR t.merchant_name LIKE ? OR t.category LIKE ?)");
      const term = `%${filters.search.trim()}%`;
      params.push(term, term, term);
    }

    if (filters.category && filters.category !== "all") {
      conditions.push("t.category = ?");
      params.push(filters.category);
    }

    if (filters.type === "expense") {
      conditions.push("t.amount > 0");
    } else if (filters.type === "income") {
      conditions.push("t.amount < 0");
    }

    if (filters.startDate) {
      conditions.push("t.date >= ?");
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push("t.date <= ?");
      params.push(filters.endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Count total matching
    const countQuery = `
      SELECT COUNT(*) as count 
      FROM transactions t 
      JOIN accounts a ON t.account_id = a.id 
      ${whereClause}
    `;
    const countRow = db.prepare(countQuery).get(...params) as { count: number };
    const total = countRow.count;

    // Sorting
    let sortColumn = "t.date";
    if (filters.sortBy === "amount") sortColumn = "t.amount";
    if (filters.sortBy === "name") sortColumn = "t.name";
    const sortOrder = (filters.sortOrder || "desc").toUpperCase() === "ASC" ? "ASC" : "DESC";

    const limit = filters.limit || 50;
    const offset = filters.offset || 0;

    const dataQuery = `
      SELECT 
        t.*,
        a.name as account_name,
        a.mask as account_mask,
        p.institution_name as institution_name
      FROM transactions t
      JOIN accounts a ON t.account_id = a.id
      LEFT JOIN plaid_links p ON a.item_id = p.id
      ${whereClause}
      ORDER BY ${sortColumn} ${sortOrder}, t.id DESC
      LIMIT ? OFFSET ?
    `;

    const rawRows = db.prepare(dataQuery).all(...params, limit, offset) as any[];

    const transactions: Transaction[] = rawRows.map((r) => ({
      ...r,
      pending: Boolean(r.pending),
    }));

    return { transactions, total };
  }

  async getTransactionStats(filters: { userId?: string; accountId?: string; accountType?: string; startDate?: string; endDate?: string } = {}): Promise<FinancialStats> {
    await this.init();
    const db = this.getDb();

    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.userId) {
      conditions.push("a.user_id = ?");
      params.push(filters.userId);
    }
    if (filters.accountId && filters.accountId !== "all") {
      conditions.push("t.account_id = ?");
      params.push(filters.accountId);
    }
    if (filters.accountType && filters.accountType !== "all") {
      conditions.push("a.type = ?");
      params.push(filters.accountType);
    }
    if (filters.startDate) {
      conditions.push("t.date >= ?");
      params.push(filters.startDate);
    }
    if (filters.endDate) {
      conditions.push("t.date <= ?");
      params.push(filters.endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Total spend and income
    const totalsQuery = `
      SELECT 
        COALESCE(SUM(CASE WHEN t.amount > 0 THEN t.amount ELSE 0 END), 0) as total_spend,
        COALESCE(SUM(CASE WHEN t.amount < 0 THEN ABS(t.amount) ELSE 0 END), 0) as total_income
      FROM transactions t
      JOIN accounts a ON t.account_id = a.id
      ${whereClause}
    `;
    const totals = db.prepare(totalsQuery).get(...params) as { total_spend: number; total_income: number };

    // Categories breakdown
    const categoryQuery = `
      SELECT 
        COALESCE(t.category, 'Uncategorized') as category,
        SUM(t.amount) as amount,
        COUNT(*) as count
      FROM transactions t
      JOIN accounts a ON t.account_id = a.id
      ${whereClause ? whereClause + " AND t.amount > 0" : "WHERE t.amount > 0"}
      GROUP BY t.category
      ORDER BY amount DESC
    `;
    const catRows = db.prepare(categoryQuery).all(...params) as { category: string; amount: number; count: number }[];
    const totalSpend = totals.total_spend;
    const categories: CategorySummary[] = catRows.map((c) => ({
      category: c.category,
      amount: c.amount,
      percentage: totalSpend > 0 ? Math.round((c.amount / totalSpend) * 100) : 0,
      count: c.count,
    }));

    // Accounts summary & Complete Balance Sheet
    const accounts = await this.getAccounts({ userId: filters.userId });
    let cashAssets = 0;
    let investmentAssets = 0;
    let creditDebt = 0;
    let mortgageDebt = 0;
    let otherDebt = 0;

    const accountSummaries: AccountSummary[] = [];

    for (const a of accounts) {
      const type = (a.type || "").toLowerCase();
      const subtype = (a.subtype || "").toLowerCase();

      if (type === "depository") {
        cashAssets += a.current_balance;
      } else if (type === "investment") {
        investmentAssets += a.current_balance;
      } else if (type === "credit") {
        creditDebt += a.current_balance;
      } else if (type === "loan") {
        if (subtype.includes("mortgage") || a.name.toLowerCase().includes("mortgage")) {
          mortgageDebt += a.current_balance;
        } else {
          otherDebt += a.current_balance;
        }
      }

      const spendRow = db.prepare(`
        SELECT COALESCE(SUM(amount), 0) as spend 
        FROM transactions 
        WHERE account_id = ? AND amount > 0
      `).get(a.id) as { spend: number };

      accountSummaries.push({
        accountId: a.id,
        accountName: a.name,
        type: a.type,
        subtype: a.subtype,
        mask: a.mask,
        currentBalance: a.current_balance,
        limitAmount: a.limit_amount,
        totalSpend: spendRow.spend,
        colorGradient: a.color_gradient || GRADIENT_PALETTES[0],
      });
    }

    const totalAssets = cashAssets + investmentAssets;
    const totalLiabilities = creditDebt + mortgageDebt + otherDebt;
    const netWorth = totalAssets - totalLiabilities;

    return {
      netWorth,
      totalAssets,
      totalLiabilities,
      cashAssets,
      investmentAssets,
      creditDebt,
      mortgageDebt,
      otherDebt,
      totalSpend: totals.total_spend,
      totalIncome: totals.total_income,
      netCashflow: totals.total_income - totals.total_spend,
      categories,
      accounts: accountSummaries,
    };
  }

  async upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void> {
    if (transactions.length === 0) return;
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    const insertStmt = db.prepare(`
      INSERT INTO transactions (
        id, account_id, amount, date, authorized_date, name, merchant_name, 
        category, category_detailed, pending, payment_channel, iso_currency_code, notes, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        amount = excluded.amount,
        date = excluded.date,
        authorized_date = excluded.authorized_date,
        name = excluded.name,
        merchant_name = excluded.merchant_name,
        category = excluded.category,
        category_detailed = excluded.category_detailed,
        pending = excluded.pending,
        payment_channel = excluded.payment_channel,
        iso_currency_code = excluded.iso_currency_code,
        notes = coalesce(transactions.notes, excluded.notes),
        updated_at = excluded.updated_at
    `);

    const insertBatch = db.transaction((txs: Omit<Transaction, "created_at" | "updated_at">[]) => {
      for (const tx of txs) {
        insertStmt.run(
          tx.id,
          tx.account_id,
          tx.amount,
          tx.date,
          tx.authorized_date || null,
          tx.name,
          tx.merchant_name || null,
          tx.category || null,
          tx.category_detailed || null,
          tx.pending ? 1 : 0,
          tx.payment_channel || null,
          tx.iso_currency_code || "USD",
          tx.notes || null,
          now,
          now
        );
      }
    });

    insertBatch(transactions);
  }

  async deleteTransactions(transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.init();
    const db = this.getDb();
    const placeholders = transactionIds.map(() => "?").join(",");
    db.prepare(`DELETE FROM transactions WHERE id IN (${placeholders})`).run(...transactionIds);
  }

  // --- User Operations ---
  async getUserById(id: string): Promise<User | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as any;
    return row ? this.mapUser(row) : null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as any;
    return row ? this.mapUser(row) : null;
  }

  async upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    await this.init();
    const db = this.getDb();
    const id = user.id || crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, email, name, image, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET
        name = COALESCE(excluded.name, users.name),
        image = COALESCE(excluded.image, users.image),
        updated_at = excluded.updated_at
    `).run(id, user.email, user.name ?? null, user.image ?? null, now, now);

    return (await this.getUserByEmail(user.email))!;
  }

  // --- Passkey Operations ---
  async getPasskeysByUserId(userId: string): Promise<PasskeyCredential[]> {
    await this.init();
    const db = this.getDb();
    const rows = db.prepare("SELECT * FROM passkey_credentials WHERE user_id = ? ORDER BY created_at DESC").all(userId) as any[];
    return rows.map((r) => this.mapPasskey(r));
  }

  async getPasskeyById(id: string): Promise<PasskeyCredential | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM passkey_credentials WHERE id = ?").get(id) as any;
    return row ? this.mapPasskey(row) : null;
  }

  async savePasskey(passkey: Omit<PasskeyCredential, "created_at" | "last_used_at"> & { created_at?: string; last_used_at?: string }): Promise<void> {
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO passkey_credentials (id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, name, created_at, last_used_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        counter = excluded.counter,
        device_type = excluded.device_type,
        backed_up = excluded.backed_up,
        transports = excluded.transports,
        last_used_at = excluded.last_used_at
    `).run(
      passkey.id,
      passkey.user_id,
      passkey.public_key,
      passkey.counter,
      passkey.device_type ?? null,
      passkey.backed_up ? 1 : 0,
      passkey.transports ?? null,
      passkey.aaguid ?? null,
      passkey.name ?? null,
      passkey.created_at || now,
      passkey.last_used_at || now
    );
  }

  async updatePasskeyCounter(id: string, counter: number): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare("UPDATE passkey_credentials SET counter = ?, last_used_at = datetime('now') WHERE id = ?").run(counter, id);
  }

  async deletePasskey(id: string, userId: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare("DELETE FROM passkey_credentials WHERE id = ? AND user_id = ?").run(id, userId);
  }

  // --- Session Operations ---
  async createSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session> {
    await this.init();
    const db = this.getDb();
    const id = session.id || crypto.randomUUID();
    const expiresAt = session.expiresAt instanceof Date ? session.expiresAt.toISOString() : session.expiresAt;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO sessions (id, user_id, token, expires_at, created_at, user_agent)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, session.userId, session.token, expiresAt, now, session.userAgent ?? null);

    return {
      id,
      user_id: session.userId,
      token: session.token,
      expires_at: expiresAt,
      created_at: now,
      user_agent: session.userAgent ?? null,
    };
  }

  async getSessionByToken(token: string): Promise<(Session & { user: User }) | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare(`
      SELECT 
        s.id as s_id, s.user_id as s_user_id, s.token as s_token, s.expires_at as s_expires_at,
        s.created_at as s_created_at, s.user_agent as s_user_agent,
        u.id as u_id, u.email as u_email, u.name as u_name, u.image as u_image,
        u.created_at as u_created_at, u.updated_at as u_updated_at
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ?
    `).get(token) as any;

    if (!row) return null;

    return {
      id: row.s_id,
      user_id: row.s_user_id,
      token: row.s_token,
      expires_at: row.s_expires_at,
      created_at: row.s_created_at,
      user_agent: row.s_user_agent,
      user: {
        id: row.u_id,
        email: row.u_email,
        name: row.u_name,
        image: row.u_image,
        created_at: row.u_created_at,
        updated_at: row.u_updated_at,
      },
    };
  }

  async deleteSession(token: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }

  private mapUser(row: any): User {
    return {
      id: row.id,
      email: row.email,
      name: row.name ?? null,
      image: row.image ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private mapPasskey(row: any): PasskeyCredential {
    return {
      id: row.id,
      user_id: row.user_id,
      public_key: row.public_key,
      counter: Number(row.counter),
      device_type: row.device_type ?? null,
      backed_up: Boolean(row.backed_up),
      transports: row.transports ?? null,
      aaguid: row.aaguid ?? null,
      name: row.name ?? null,
      created_at: row.created_at,
      last_used_at: row.last_used_at,
    };
  }
}
