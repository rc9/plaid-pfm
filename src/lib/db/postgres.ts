import { Pool } from "pg";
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

export class PostgresAdapter implements DatabaseAdapter {
  private pool: Pool;
  private initialized = false;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      ssl: connectionString.includes("localhost") || connectionString.includes("127.0.0.1")
        ? false
        : { rejectUnauthorized: false },
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS plaid_items (
        id VARCHAR(255) PRIMARY KEY,
        access_token TEXT NOT NULL,
        item_id VARCHAR(255) NOT NULL UNIQUE,
        institution_id VARCHAR(255),
        institution_name VARCHAR(255),
        sync_cursor TEXT,
        status VARCHAR(50) NOT NULL DEFAULT 'good',
        client_id VARCHAR(255),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE plaid_items ADD COLUMN IF NOT EXISTS client_id VARCHAR(255);

      CREATE TABLE IF NOT EXISTS accounts (
        id VARCHAR(255) PRIMARY KEY,
        item_id VARCHAR(255) NOT NULL REFERENCES plaid_items(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        official_name VARCHAR(255),
        mask VARCHAR(50),
        type VARCHAR(100) NOT NULL,
        subtype VARCHAR(100),
        current_balance NUMERIC NOT NULL DEFAULT 0,
        available_balance NUMERIC,
        limit_amount NUMERIC,
        iso_currency_code VARCHAR(10) DEFAULT 'USD',
        color_gradient VARCHAR(255),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id VARCHAR(255) PRIMARY KEY,
        account_id VARCHAR(255) NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        amount NUMERIC NOT NULL,
        date VARCHAR(20) NOT NULL,
        authorized_date VARCHAR(20),
        name TEXT NOT NULL,
        merchant_name TEXT,
        category VARCHAR(255),
        category_detailed VARCHAR(255),
        pending BOOLEAN NOT NULL DEFAULT FALSE,
        payment_channel VARCHAR(100),
        iso_currency_code VARCHAR(10) DEFAULT 'USD',
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_pg_tx_account ON transactions(account_id);
      CREATE INDEX IF NOT EXISTS idx_pg_tx_date ON transactions(date DESC);
      CREATE INDEX IF NOT EXISTS idx_pg_tx_category ON transactions(category);
    `);

    this.initialized = true;
  }

  async getPlaidItems(): Promise<PlaidItem[]> {
    await this.init();
    const res = await this.pool.query("SELECT * FROM plaid_items ORDER BY created_at DESC");
    return res.rows.map(this.mapItem);
  }

  async getPlaidItem(id: string): Promise<PlaidItem | null> {
    await this.init();
    const res = await this.pool.query("SELECT * FROM plaid_items WHERE id = $1 OR item_id = $1", [id]);
    return res.rows[0] ? this.mapItem(res.rows[0]) : null;
  }

  async savePlaidItem(item: Omit<PlaidItem, "created_at" | "updated_at">): Promise<PlaidItem> {
    await this.init();
    const query = `
      INSERT INTO plaid_items (id, access_token, item_id, institution_id, institution_name, sync_cursor, status, client_id, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
      ON CONFLICT(id) DO UPDATE SET
        access_token = EXCLUDED.access_token,
        institution_id = EXCLUDED.institution_id,
        institution_name = EXCLUDED.institution_name,
        sync_cursor = EXCLUDED.sync_cursor,
        status = EXCLUDED.status,
        client_id = EXCLUDED.client_id,
        updated_at = NOW()
      RETURNING *
    `;
    const res = await this.pool.query(query, [
      item.id,
      item.access_token,
      item.item_id,
      item.institution_id || null,
      item.institution_name || null,
      item.sync_cursor || null,
      item.status || "good",
      item.client_id || null,
    ]);
    return this.mapItem(res.rows[0]);
  }

  async updatePlaidItemCursor(itemId: string, cursor: string): Promise<void> {
    await this.init();
    await this.pool.query(
      "UPDATE plaid_items SET sync_cursor = $1, updated_at = NOW() WHERE id = $2 OR item_id = $2",
      [cursor, itemId]
    );
  }

  async deletePlaidItem(id: string): Promise<void> {
    await this.init();
    const accountsRes = await this.pool.query(
      "SELECT id FROM accounts WHERE item_id = $1 OR item_id IN (SELECT id FROM plaid_items WHERE item_id = $1)",
      [id]
    );
    const accountIds = accountsRes.rows.map((r: any) => r.id);
    if (accountIds.length > 0) {
      await this.pool.query("DELETE FROM transactions WHERE account_id = ANY($1)", [accountIds]);
      await this.pool.query("DELETE FROM accounts WHERE id = ANY($1)", [accountIds]);
    }
    await this.pool.query("DELETE FROM plaid_items WHERE id = $1 OR item_id = $1", [id]);
  }

  async getAccounts(itemId?: string): Promise<Account[]> {
    await this.init();
    let query = "SELECT * FROM accounts";
    const params: any[] = [];
    if (itemId) {
      query += " WHERE item_id = $1";
      params.push(itemId);
    }
    query += " ORDER BY type, name";
    const res = await this.pool.query(query, params);
    return res.rows.map(this.mapAccount);
  }

  async getAccount(id: string): Promise<Account | null> {
    await this.init();
    const res = await this.pool.query("SELECT * FROM accounts WHERE id = $1", [id]);
    return res.rows[0] ? this.mapAccount(res.rows[0]) : null;
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const existingRes = await client.query("SELECT * FROM accounts");
      const existingAccounts = existingRes.rows.map(this.mapAccount);

      for (let i = 0; i < accounts.length; i++) {
        const a = { ...accounts[i] };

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
        const query = `
          INSERT INTO accounts (id, item_id, name, official_name, mask, type, subtype, current_balance, available_balance, limit_amount, iso_currency_code, color_gradient, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
          ON CONFLICT(id) DO UPDATE SET
            item_id = EXCLUDED.item_id,
            name = EXCLUDED.name,
            official_name = EXCLUDED.official_name,
            mask = EXCLUDED.mask,
            type = EXCLUDED.type,
            subtype = EXCLUDED.subtype,
            current_balance = EXCLUDED.current_balance,
            available_balance = EXCLUDED.available_balance,
            limit_amount = EXCLUDED.limit_amount,
            iso_currency_code = EXCLUDED.iso_currency_code,
            color_gradient = COALESCE(accounts.color_gradient, EXCLUDED.color_gradient),
            updated_at = NOW()
        `;
        await client.query(query, [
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
        ]);
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async getTransactions(filters: TransactionFilters = {}): Promise<{ transactions: Transaction[]; total: number }> {
    await this.init();
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.accountId && filters.accountId !== "all") {
      conditions.push(`t.account_id = $${paramIndex++}`);
      params.push(filters.accountId);
    }

    if (filters.accountType && filters.accountType !== "all") {
      conditions.push(`a.type = $${paramIndex++}`);
      params.push(filters.accountType);
    }

    if (filters.search && filters.search.trim()) {
      conditions.push(`(t.name ILIKE $${paramIndex} OR t.merchant_name ILIKE $${paramIndex} OR t.category ILIKE $${paramIndex})`);
      paramIndex++;
      params.push(`%${filters.search.trim()}%`);
    }

    if (filters.category && filters.category !== "all") {
      conditions.push(`t.category = $${paramIndex++}`);
      params.push(filters.category);
    }

    if (filters.type === "expense") {
      conditions.push(`t.amount > 0`);
    } else if (filters.type === "income") {
      conditions.push(`t.amount < 0`);
    }

    if (filters.startDate) {
      conditions.push(`t.date >= $${paramIndex++}`);
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      conditions.push(`t.date <= $${paramIndex++}`);
      params.push(filters.endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const countRes = await this.pool.query(
      `SELECT COUNT(*) as count FROM transactions t JOIN accounts a ON t.account_id = a.id ${whereClause}`,
      params
    );
    const total = parseInt(countRes.rows[0].count, 10);

    let sortColumn = "t.date";
    if (filters.sortBy === "amount") sortColumn = "t.amount";
    if (filters.sortBy === "name") sortColumn = "t.name";
    const sortOrder = (filters.sortOrder || "desc").toUpperCase() === "ASC" ? "ASC" : "DESC";

    const limit = filters.limit || 50;
    const offset = filters.offset || 0;

    const dataParams = [...params, limit, offset];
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
      LIMIT $${paramIndex++} OFFSET $${paramIndex++}
    `;

    const dataRes = await this.pool.query(dataQuery, dataParams);
    const transactions = dataRes.rows.map(this.mapTransaction);

    return { transactions, total };
  }

  async getTransactionStats(filters: { accountId?: string; accountType?: string; startDate?: string; endDate?: string } = {}): Promise<FinancialStats> {
    await this.init();
    const conditions: string[] = [];
    const params: any[] = [];
    let pIdx = 1;

    if (filters.accountId && filters.accountId !== "all") {
      conditions.push(`t.account_id = $${pIdx++}`);
      params.push(filters.accountId);
    }
    if (filters.accountType && filters.accountType !== "all") {
      conditions.push(`a.type = $${pIdx++}`);
      params.push(filters.accountType);
    }
    if (filters.startDate) {
      conditions.push(`t.date >= $${pIdx++}`);
      params.push(filters.startDate);
    }
    if (filters.endDate) {
      conditions.push(`t.date <= $${pIdx++}`);
      params.push(filters.endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const totalsQuery = `
      SELECT 
        COALESCE(SUM(CASE WHEN t.amount > 0 THEN t.amount ELSE 0 END), 0) as total_spend,
        COALESCE(SUM(CASE WHEN t.amount < 0 THEN ABS(t.amount) ELSE 0 END), 0) as total_income
      FROM transactions t
      JOIN accounts a ON t.account_id = a.id
      ${whereClause}
    `;
    const totalsRes = await this.pool.query(totalsQuery, params);
    const totalSpend = parseFloat(totalsRes.rows[0]?.total_spend || 0);
    const totalIncome = parseFloat(totalsRes.rows[0]?.total_income || 0);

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
    const catRes = await this.pool.query(categoryQuery, params);
    const categories: CategorySummary[] = catRes.rows.map((c) => {
      const amt = parseFloat(c.amount || 0);
      return {
        category: c.category,
        amount: amt,
        percentage: totalSpend > 0 ? Math.round((amt / totalSpend) * 100) : 0,
        count: parseInt(c.count, 10),
      };
    });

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

      const spendRes = await this.pool.query(
        "SELECT COALESCE(SUM(amount), 0) as spend FROM transactions WHERE account_id = $1 AND amount > 0",
        [a.id]
      );
      accountSummaries.push({
        accountId: a.id,
        accountName: a.name,
        type: a.type,
        subtype: a.subtype,
        mask: a.mask,
        currentBalance: a.current_balance,
        limitAmount: a.limit_amount,
        totalSpend: parseFloat(spendRes.rows[0]?.spend || 0),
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
      totalSpend,
      totalIncome,
      netCashflow: totalIncome - totalSpend,
      totalCreditDebt: creditDebt,
      totalLiquidAssets: cashAssets,
      categories,
      accounts: accountSummaries,
    };
  }

  async upsertTransactions(transactions: Omit<Transaction, "created_at" | "updated_at">[]): Promise<void> {
    if (transactions.length === 0) return;
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const query = `
        INSERT INTO transactions (
          id, account_id, amount, date, authorized_date, name, merchant_name, 
          category, category_detailed, pending, payment_channel, iso_currency_code, notes, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
        ON CONFLICT(id) DO UPDATE SET
          amount = EXCLUDED.amount,
          date = EXCLUDED.date,
          authorized_date = EXCLUDED.authorized_date,
          name = EXCLUDED.name,
          merchant_name = EXCLUDED.merchant_name,
          category = EXCLUDED.category,
          category_detailed = EXCLUDED.category_detailed,
          pending = EXCLUDED.pending,
          payment_channel = EXCLUDED.payment_channel,
          iso_currency_code = EXCLUDED.iso_currency_code,
          notes = COALESCE(transactions.notes, EXCLUDED.notes),
          updated_at = NOW()
      `;
      for (const tx of transactions) {
        await client.query(query, [
          tx.id,
          tx.account_id,
          tx.amount,
          tx.date,
          tx.authorized_date || null,
          tx.name,
          tx.merchant_name || null,
          tx.category || null,
          tx.category_detailed || null,
          Boolean(tx.pending),
          tx.payment_channel || null,
          tx.iso_currency_code || "USD",
          tx.notes || null,
        ]);
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteTransactions(transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.init();
    await this.pool.query("DELETE FROM transactions WHERE id = ANY($1)", [transactionIds]);
  }

  private mapItem(row: any): PlaidItem {
    return {
      ...row,
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  }

  private mapAccount(row: any): Account {
    return {
      ...row,
      current_balance: parseFloat(row.current_balance || 0),
      available_balance: row.available_balance !== null ? parseFloat(row.available_balance) : null,
      limit_amount: row.limit_amount !== null ? parseFloat(row.limit_amount) : null,
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  }

  private mapTransaction(row: any): Transaction {
    return {
      ...row,
      amount: parseFloat(row.amount || 0),
      pending: Boolean(row.pending),
      created_at: new Date(row.created_at).toISOString(),
      updated_at: new Date(row.updated_at).toISOString(),
    };
  }
}
