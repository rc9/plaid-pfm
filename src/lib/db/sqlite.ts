import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import {
  DatabaseAdapter,
  PlaidLink,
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
        FOREIGN KEY (item_id) REFERENCES plaid_links(id) ON DELETE CASCADE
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

    // Migrate from legacy plaid_items table if it exists
    try {
      const hasOldTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='plaid_items'").get();
      if (hasOldTable) {
        db.exec("INSERT OR IGNORE INTO plaid_links SELECT * FROM plaid_items;");
      }
    } catch {
      // ignore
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

  async getPlaidLinks(): Promise<PlaidLink[]> {
    await this.init();
    const db = this.getDb();
    const rows = db.prepare("SELECT * FROM plaid_links ORDER BY created_at DESC").all() as PlaidLink[];
    return rows;
  }

  async getPlaidLink(id: string): Promise<PlaidLink | null> {
    await this.init();
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM plaid_links WHERE id = ? OR item_id = ?").get(id, id) as PlaidLink | undefined;
    return row || null;
  }

  async savePlaidLink(link: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink> {
    await this.init();
    const db = this.getDb();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO plaid_links (id, access_token, item_id, institution_id, institution_name, sync_cursor, status, client_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        access_token = excluded.access_token,
        institution_id = excluded.institution_id,
        institution_name = excluded.institution_name,
        sync_cursor = excluded.sync_cursor,
        status = excluded.status,
        client_id = excluded.client_id,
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

  async deletePlaidLink(id: string): Promise<void> {
    await this.init();
    const db = this.getDb();
    
    // Find all account IDs belonging to this link
    const accounts = db.prepare("SELECT id FROM accounts WHERE item_id = ? OR item_id IN (SELECT id FROM plaid_links WHERE item_id = ?)").all(id, id) as { id: string }[];
    const accountIds = accounts.map((a) => a.id);

    if (accountIds.length > 0) {
      const placeholders = accountIds.map(() => "?").join(",");
      db.prepare(`DELETE FROM transactions WHERE account_id IN (${placeholders})`).run(...accountIds);
      db.prepare(`DELETE FROM accounts WHERE id IN (${placeholders})`).run(...accountIds);
    }

    db.prepare("DELETE FROM plaid_links WHERE id = ? OR item_id = ?").run(id, id);
  }

  // Backwards compatibility aliases
  async getPlaidItems(): Promise<PlaidLink[]> {
    return this.getPlaidLinks();
  }

  async getPlaidItem(id: string): Promise<PlaidLink | null> {
    return this.getPlaidLink(id);
  }

  async savePlaidItem(item: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink> {
    return this.savePlaidLink(item);
  }

  async updatePlaidItemCursor(itemId: string, cursor: string): Promise<void> {
    return this.updatePlaidLinkCursor(itemId, cursor);
  }

  async deletePlaidItem(id: string): Promise<void> {
    return this.deletePlaidLink(id);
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

    // Fetch existing accounts to detect duplicates by mask and name
    const existingAccounts = db.prepare("SELECT * FROM accounts").all() as Account[];

    const insertMany = db.transaction((accts: Omit<Account, "created_at" | "updated_at">[]) => {
      for (let i = 0; i < accts.length; i++) {
        const a = { ...accts[i] };

        // If an existing account matches mask, name, and type but has a different ID,
        // reuse the existing ID so existing transactions remain linked and data is overridden in place
        if (a.mask) {
          const duplicate = existingAccounts.find(
            (ea) =>
              ea.id !== a.id &&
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
      JOIN plaid_links p ON a.item_id = p.id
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

  async getTransactionStats(filters: { accountId?: string; accountType?: string; startDate?: string; endDate?: string } = {}): Promise<FinancialStats> {
    await this.init();
    const db = this.getDb();

    const conditions: string[] = [];
    const params: any[] = [];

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
    const accounts = await this.getAccounts();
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
      totalCreditDebt: creditDebt,
      totalLiquidAssets: cashAssets,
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
