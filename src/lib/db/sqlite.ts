import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import {
  DatabaseAdapter,
  PlaidItem,
  Account,
  Transaction,
  TransactionFilters,
  FinancialStats,
  CategorySummary,
  AccountSummary,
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
      CREATE TABLE IF NOT EXISTS plaid_items (
        id TEXT PRIMARY KEY,
        access_token TEXT NOT NULL,
        item_id TEXT NOT NULL UNIQUE,
        institution_id TEXT,
        institution_name TEXT,
        sync_cursor TEXT,
        status TEXT NOT NULL DEFAULT 'good',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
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
        FOREIGN KEY (item_id) REFERENCES plaid_items(id) ON DELETE CASCADE
      );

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
    `);

    this.initialized = true;
  }

  async getPlaidItems(): Promise<PlaidItem[]> {
    await this.init();
    const db = this.getDb();
    const rows = db.prepare("SELECT * FROM plaid_items ORDER BY created_at DESC").all() as PlaidItem[];
    return rows;
  }

  async getPlaidItem(id: string): Promise<PlaidItem | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM plaid_items WHERE id = ? OR item_id = ?").get(id, id) as PlaidItem | undefined;
    return row || null;
  }

  async savePlaidItem(item: Omit<PlaidItem, "created_at" | "updated_at">): Promise<PlaidItem> {
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO plaid_items (id, access_token, item_id, institution_id, institution_name, sync_cursor, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        access_token = excluded.access_token,
        institution_id = excluded.institution_id,
        institution_name = excluded.institution_name,
        sync_cursor = excluded.sync_cursor,
        status = excluded.status,
        updated_at = excluded.updated_at
    `).run(
      item.id,
      item.access_token,
      item.item_id,
      item.institution_id || null,
      item.institution_name || null,
      item.sync_cursor || null,
      item.status || "good",
      now,
      now
    );

    return (await this.getPlaidItem(item.id))!;
  }

  async updatePlaidItemCursor(itemId: string, cursor: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare(`
      UPDATE plaid_items 
      SET sync_cursor = ?, updated_at = datetime('now') 
      WHERE id = ? OR item_id = ?
    `).run(cursor, itemId, itemId);
  }

  async deletePlaidItem(id: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    db.prepare("DELETE FROM plaid_items WHERE id = ? OR item_id = ?").run(id, id);
  }

  async getAccounts(itemId?: string): Promise<Account[]> {
    await this.init();
    const db = this.getDb();
    if (itemId) {
      return db.prepare("SELECT * FROM accounts WHERE item_id = ? ORDER BY type, name").all(itemId) as Account[];
    }
    return db.prepare("SELECT * FROM accounts ORDER BY type, name").all() as Account[];
  }

  async getAccount(id: string): Promise<Account | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as Account | undefined;
    return row || null;
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    const insertStmt = db.prepare(`
      INSERT INTO accounts (id, item_id, name, official_name, mask, type, subtype, current_balance, available_balance, limit_amount, iso_currency_code, color_gradient, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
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

    const insertMany = db.transaction((accts: Omit<Account, "created_at" | "updated_at">[]) => {
      for (let i = 0; i < accts.length; i++) {
        const a = accts[i];
        const gradient = a.color_gradient || GRADIENT_PALETTES[i % GRADIENT_PALETTES.length];
        insertStmt.run(
          a.id,
          a.item_id,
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

    if (filters.accountId && filters.accountId !== "all") {
      conditions.push("t.account_id = ?");
      params.push(filters.accountId);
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
    const countQuery = `SELECT COUNT(*) as count FROM transactions t ${whereClause}`;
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
      JOIN plaid_items p ON a.item_id = p.id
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

  async getTransactionStats(filters: { accountId?: string; startDate?: string; endDate?: string } = {}): Promise<FinancialStats> {
    await this.init();
    const db = this.getDb();

    const conditions: string[] = [];
    const params: any[] = [];

    if (filters.accountId && filters.accountId !== "all") {
      conditions.push("account_id = ?");
      params.push(filters.accountId);
    }
    if (filters.startDate) {
      conditions.push("date >= ?");
      params.push(filters.startDate);
    }
    if (filters.endDate) {
      conditions.push("date <= ?");
      params.push(filters.endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Total spend and income
    const totalsQuery = `
      SELECT 
        COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) as total_spend,
        COALESCE(SUM(CASE WHEN amount < 0 THEN ABS(amount) ELSE 0 END), 0) as total_income
      FROM transactions
      ${whereClause}
    `;
    const totals = db.prepare(totalsQuery).get(...params) as { total_spend: number; total_income: number };

    // Categories breakdown
    const categoryQuery = `
      SELECT 
        COALESCE(category, 'Uncategorized') as category,
        SUM(amount) as amount,
        COUNT(*) as count
      FROM transactions
      ${whereClause ? whereClause + " AND amount > 0" : "WHERE amount > 0"}
      GROUP BY category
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

    // Accounts summary
    const accounts = await this.getAccounts();
    let totalCreditDebt = 0;
    let totalLiquidAssets = 0;

    const accountSummaries: AccountSummary[] = [];

    for (const a of accounts) {
      if (a.type === "credit") {
        totalCreditDebt += a.current_balance;
      } else if (a.type === "depository") {
        totalLiquidAssets += a.current_balance;
      }

      const spendRow = db.prepare(`
        SELECT COALESCE(SUM(amount), 0) as spend 
        FROM transactions 
        WHERE account_id = ? AND amount > 0
      `).get(a.id) as { spend: number };

      accountSummaries.push({
        accountId: a.id,
        accountName: a.name,
        mask: a.mask,
        currentBalance: a.current_balance,
        limitAmount: a.limit_amount,
        totalSpend: spendRow.spend,
        colorGradient: a.color_gradient || GRADIENT_PALETTES[0],
      });
    }

    return {
      totalSpend: totals.total_spend,
      totalIncome: totals.total_income,
      netCashflow: totals.total_income - totals.total_spend,
      totalCreditDebt,
      totalLiquidAssets,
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
}
