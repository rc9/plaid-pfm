import { PrismaClient, Prisma } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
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

export class PrismaPostgresAdapter implements DatabaseAdapter {
  private prisma: PrismaClient;
  private initialized = false;

  constructor(connectionString?: string) {
    this.prisma = getPrismaClient(connectionString);
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    try {
      await this.prisma.$connect();
      this.initialized = true;
    } catch (err: any) {
      console.error("[PrismaPostgresAdapter] Database connection failed:", err.message);
      throw err;
    }
  }

  async getPlaidLinks(): Promise<PlaidLink[]> {
    await this.init();
    const rows = await this.prisma.plaidLink.findMany({
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.mapPlaidLink(r));
  }

  async getPlaidLink(id: string): Promise<PlaidLink | null> {
    await this.init();
    const item = await this.prisma.plaidLink.findFirst({
      where: {
        OR: [{ id }, { itemId: id }],
      },
    });
    return item ? this.mapPlaidLink(item) : null;
  }

  async savePlaidLink(link: Omit<PlaidLink, "created_at" | "updated_at">): Promise<PlaidLink> {
    await this.init();
    const saved = await this.prisma.plaidLink.upsert({
      where: { id: link.id },
      create: {
        id: link.id,
        accessToken: link.access_token,
        itemId: link.item_id,
        institutionId: link.institution_id || null,
        institutionName: link.institution_name || null,
        syncCursor: link.sync_cursor || null,
        status: link.status || "good",
        clientId: link.client_id || null,
        userId: link.user_id || null,
      },
      update: {
        accessToken: link.access_token,
        institutionId: link.institution_id || null,
        institutionName: link.institution_name || null,
        syncCursor: link.sync_cursor || null,
        status: link.status || "good",
        clientId: link.client_id || null,
        ...(link.user_id ? { userId: link.user_id } : {}),
      },
    });
    return this.mapPlaidLink(saved);
  }

  async updatePlaidLinkCursor(itemId: string, cursor: string): Promise<void> {
    await this.init();
    await this.prisma.plaidLink.updateMany({
      where: {
        OR: [{ id: itemId }, { itemId }],
      },
      data: {
        syncCursor: cursor,
      },
    });
  }

  async deletePlaidLink(id: string): Promise<void> {
    await this.init();
    // Cascade delete on relations handles transactions & accounts
    await this.prisma.plaidLink.deleteMany({
      where: {
        OR: [{ id }, { itemId: id }],
      },
    });
  }


  async getAccounts(itemId?: string): Promise<Account[]> {
    await this.init();
    const rows = await this.prisma.account.findMany({
      where: itemId ? { itemId } : undefined,
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });
    return rows.map((r) => this.mapAccount(r));
  }

  async getAccount(id: string): Promise<Account | null> {
    await this.init();
    const account = await this.prisma.account.findUnique({
      where: { id },
    });
    return account ? this.mapAccount(account) : null;
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.init();

    const existingAccounts = await this.prisma.account.findMany();

    const upsertOps = accounts.map((rawAccount, idx) => {
      const a = { ...rawAccount };

      // De-duplicate accounts by mask, name, and type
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

      const gradient = a.color_gradient || GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];

      return this.prisma.account.upsert({
        where: { id: a.id },
        create: {
          id: a.id,
          itemId: a.item_id,
          name: a.name,
          officialName: a.official_name || null,
          mask: a.mask || null,
          type: a.type,
          subtype: a.subtype || null,
          currentBalance: a.current_balance ?? 0,
          availableBalance: a.available_balance ?? null,
          limitAmount: a.limit_amount ?? null,
          isoCurrencyCode: a.iso_currency_code || "USD",
          colorGradient: gradient,
        },
        update: {
          itemId: a.item_id,
          name: a.name,
          officialName: a.official_name || null,
          mask: a.mask || null,
          type: a.type,
          subtype: a.subtype || null,
          currentBalance: a.current_balance ?? 0,
          availableBalance: a.available_balance ?? null,
          limitAmount: a.limit_amount ?? null,
          isoCurrencyCode: a.iso_currency_code || "USD",
          colorGradient: a.color_gradient || undefined,
        },
      });
    });

    await this.prisma.$transaction(upsertOps);
  }

  async getTransactions(
    filters: TransactionFilters = {}
  ): Promise<{ transactions: Transaction[]; total: number }> {
    await this.init();

    const where: Prisma.TransactionWhereInput = {};

    if (filters.accountId && filters.accountId !== "all") {
      where.accountId = filters.accountId;
    }

    if (filters.accountType && filters.accountType !== "all") {
      where.account = { type: filters.accountType };
    }

    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { merchantName: { contains: q, mode: "insensitive" } },
        { category: { contains: q, mode: "insensitive" } },
      ];
    }

    if (filters.category && filters.category !== "all") {
      where.category = filters.category;
    }

    if (filters.type === "expense") {
      where.amount = { gt: 0 };
    } else if (filters.type === "income") {
      where.amount = { lt: 0 };
    }

    if (filters.startDate || filters.endDate) {
      where.date = {};
      if (filters.startDate) where.date.gte = filters.startDate;
      if (filters.endDate) where.date.lte = filters.endDate;
    }

    const total = await this.prisma.transaction.count({ where });

    const sortOrder: Prisma.SortOrder =
      (filters.sortOrder || "desc").toLowerCase() === "asc" ? "asc" : "desc";

    let orderBy: Prisma.TransactionOrderByWithRelationInput[] = [{ date: sortOrder }, { id: "desc" }];
    if (filters.sortBy === "amount") {
      orderBy = [{ amount: sortOrder }, { id: "desc" }];
    } else if (filters.sortBy === "name") {
      orderBy = [{ name: sortOrder }, { id: "desc" }];
    }

    const limit = filters.limit || 50;
    const offset = filters.offset || 0;

    const rows = await this.prisma.transaction.findMany({
      where,
      include: {
        account: {
          include: {
            link: true,
          },
        },
      },
      orderBy,
      take: limit,
      skip: offset,
    });

    const transactions = rows.map((r) => this.mapTransaction(r));

    return { transactions, total };
  }

  async getTransactionStats(
    filters: { accountId?: string; accountType?: string; startDate?: string; endDate?: string } = {}
  ): Promise<FinancialStats> {
    await this.init();

    const where: Prisma.TransactionWhereInput = {};

    if (filters.accountId && filters.accountId !== "all") {
      where.accountId = filters.accountId;
    }

    if (filters.accountType && filters.accountType !== "all") {
      where.account = { type: filters.accountType };
    }

    if (filters.startDate || filters.endDate) {
      where.date = {};
      if (filters.startDate) where.date.gte = filters.startDate;
      if (filters.endDate) where.date.lte = filters.endDate;
    }

    // Spend & Income sums
    const [spendAgg, incomeAgg] = await Promise.all([
      this.prisma.transaction.aggregate({
        where: { ...where, amount: { gt: 0 } },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: { ...where, amount: { lt: 0 } },
        _sum: { amount: true },
      }),
    ]);

    const totalSpend = spendAgg._sum.amount ?? 0;
    const totalIncome = Math.abs(incomeAgg._sum.amount ?? 0);

    // Categories breakdown
    const categoryGroups = await this.prisma.transaction.groupBy({
      by: ["category"],
      where: { ...where, amount: { gt: 0 } },
      _sum: { amount: true },
      _count: { _all: true },
      orderBy: {
        _sum: {
          amount: "desc",
        },
      },
    });

    const categories: CategorySummary[] = categoryGroups.map((cg) => {
      const amt = cg._sum.amount ?? 0;
      return {
        category: cg.category || "Uncategorized",
        amount: amt,
        percentage: totalSpend > 0 ? Math.round((amt / totalSpend) * 100) : 0,
        count: cg._count._all,
      };
    });

    // Accounts balance sheet
    const accounts = await this.getAccounts();
    let cashAssets = 0;
    let investmentAssets = 0;
    let creditDebt = 0;
    let mortgageDebt = 0;
    let otherDebt = 0;

    // Per-account spend aggregation
    const accountSpendGroups = await this.prisma.transaction.groupBy({
      by: ["accountId"],
      where: { amount: { gt: 0 } },
      _sum: { amount: true },
    });

    const spendMap = new Map<string, number>();
    for (const sg of accountSpendGroups) {
      spendMap.set(sg.accountId, sg._sum.amount ?? 0);
    }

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

      accountSummaries.push({
        accountId: a.id,
        accountName: a.name,
        type: a.type,
        subtype: a.subtype,
        mask: a.mask,
        currentBalance: a.current_balance,
        limitAmount: a.limit_amount,
        totalSpend: spendMap.get(a.id) ?? 0,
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
      categories,
      accounts: accountSummaries,
    };
  }

  async upsertTransactions(
    transactions: Omit<Transaction, "created_at" | "updated_at">[]
  ): Promise<void> {
    if (transactions.length === 0) return;
    await this.init();

    const ops = transactions.map((tx) =>
      this.prisma.transaction.upsert({
        where: { id: tx.id },
        create: {
          id: tx.id,
          accountId: tx.account_id,
          amount: tx.amount,
          date: tx.date,
          authorizedDate: tx.authorized_date || null,
          name: tx.name,
          merchantName: tx.merchant_name || null,
          category: tx.category || null,
          categoryDetailed: tx.category_detailed || null,
          pending: Boolean(tx.pending),
          paymentChannel: tx.payment_channel || null,
          isoCurrencyCode: tx.iso_currency_code || "USD",
          notes: tx.notes || null,
        },
        update: {
          accountId: tx.account_id,
          amount: tx.amount,
          date: tx.date,
          authorizedDate: tx.authorized_date || null,
          name: tx.name,
          merchantName: tx.merchant_name || null,
          category: tx.category || null,
          categoryDetailed: tx.category_detailed || null,
          pending: Boolean(tx.pending),
          paymentChannel: tx.payment_channel || null,
          isoCurrencyCode: tx.iso_currency_code || "USD",
          notes: tx.notes || undefined,
        },
      })
    );

    await this.prisma.$transaction(ops);
  }

  async deleteTransactions(transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.init();
    await this.prisma.transaction.deleteMany({
      where: {
        id: { in: transactionIds },
      },
    });
  }

  private mapPlaidLink(raw: any): PlaidLink {
    return {
      id: raw.id,
      access_token: raw.accessToken,
      item_id: raw.itemId,
      institution_id: raw.institutionId ?? null,
      institution_name: raw.institutionName ?? null,
      sync_cursor: raw.syncCursor ?? null,
      status: raw.status,
      client_id: raw.clientId ?? null,
      user_id: raw.userId ?? null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updated_at: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  private mapAccount(raw: any): Account {
    return {
      id: raw.id,
      item_id: raw.itemId,
      name: raw.name,
      official_name: raw.officialName ?? null,
      mask: raw.mask ?? null,
      type: raw.type,
      subtype: raw.subtype ?? null,
      current_balance: Number(raw.currentBalance),
      available_balance: raw.availableBalance !== null && raw.availableBalance !== undefined ? Number(raw.availableBalance) : null,
      limit_amount: raw.limitAmount !== null && raw.limitAmount !== undefined ? Number(raw.limitAmount) : null,
      iso_currency_code: raw.isoCurrencyCode ?? "USD",
      color_gradient: raw.colorGradient ?? null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updated_at: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  private mapTransaction(raw: any): Transaction {
    return {
      id: raw.id,
      account_id: raw.accountId,
      account_name: raw.account?.name,
      account_mask: raw.account?.mask ?? null,
      institution_name: raw.account?.link?.institutionName ?? null,
      amount: Number(raw.amount),
      date: raw.date,
      authorized_date: raw.authorizedDate ?? null,
      name: raw.name,
      merchant_name: raw.merchantName ?? null,
      category: raw.category ?? null,
      category_detailed: raw.categoryDetailed ?? null,
      pending: Boolean(raw.pending),
      payment_channel: raw.paymentChannel ?? null,
      iso_currency_code: raw.isoCurrencyCode ?? "USD",
      notes: raw.notes ?? null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updated_at: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  // --- User Operations ---
  async getUserById(id: string): Promise<User | null> {
    await this.init();
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user ? this.mapUser(user) : null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    await this.init();
    const user = await this.prisma.user.findUnique({ where: { email } });
    return user ? this.mapUser(user) : null;
  }

  async upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    await this.init();
    try {
      const saved = await this.prisma.user.upsert({
        where: { email: user.email },
        create: {
          ...(user.id ? { id: user.id } : {}),
          email: user.email,
          name: user.name ?? null,
          image: user.image ?? null,
        },
        update: {
          name: user.name ?? undefined,
          image: user.image ?? undefined,
        },
      });
      return this.mapUser(saved);
    } catch (err: any) {
      if (err.message?.includes("42P05") || err.message?.includes("prepared statement")) {
        console.warn("[PrismaPostgresAdapter] Prepared statement collision in upsertUser, falling back to findUnique + update/create...");
        const existing = await this.prisma.user.findUnique({ where: { email: user.email } });
        if (existing) {
          const updated = await this.prisma.user.update({
            where: { email: user.email },
            data: {
              name: user.name ?? undefined,
              image: user.image ?? undefined,
            },
          });
          return this.mapUser(updated);
        } else {
          const created = await this.prisma.user.create({
            data: {
              ...(user.id ? { id: user.id } : {}),
              email: user.email,
              name: user.name ?? null,
              image: user.image ?? null,
            },
          });
          return this.mapUser(created);
        }
      }
      throw err;
    }
  }

  // --- Passkey Operations ---
  async getPasskeysByUserId(userId: string): Promise<PasskeyCredential[]> {
    await this.init();
    const rows = await this.prisma.passkeyCredential.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.mapPasskey(r));
  }

  async getPasskeyById(id: string): Promise<PasskeyCredential | null> {
    await this.init();
    const row = await this.prisma.passkeyCredential.findUnique({
      where: { id },
    });
    return row ? this.mapPasskey(row) : null;
  }

  async savePasskey(passkey: Omit<PasskeyCredential, "created_at" | "last_used_at"> & { created_at?: string; last_used_at?: string }): Promise<void> {
    await this.init();
    try {
      await this.prisma.passkeyCredential.upsert({
        where: { id: passkey.id },
        create: {
          id: passkey.id,
          userId: passkey.user_id,
          publicKey: passkey.public_key,
          counter: BigInt(passkey.counter),
          deviceType: passkey.device_type ?? null,
          backedUp: passkey.backed_up,
          transports: passkey.transports ?? null,
          aaguid: passkey.aaguid ?? null,
          name: passkey.name ?? null,
        },
        update: {
          counter: BigInt(passkey.counter),
          deviceType: passkey.device_type ?? undefined,
          backedUp: passkey.backed_up,
          transports: passkey.transports ?? undefined,
          lastUsedAt: new Date(),
        },
      });
    } catch (err: any) {
      if (err.message?.includes("42P05") || err.message?.includes("prepared statement")) {
        console.warn("[PrismaPostgresAdapter] Prepared statement collision in savePasskey, retrying via update/create...");
        const existing = await this.prisma.passkeyCredential.findUnique({ where: { id: passkey.id } });
        if (existing) {
          await this.prisma.passkeyCredential.update({
            where: { id: passkey.id },
            data: {
              counter: BigInt(passkey.counter),
              deviceType: passkey.device_type ?? undefined,
              backedUp: passkey.backed_up,
              transports: passkey.transports ?? undefined,
              lastUsedAt: new Date(),
            },
          });
        } else {
          await this.prisma.passkeyCredential.create({
            data: {
              id: passkey.id,
              userId: passkey.user_id,
              publicKey: passkey.public_key,
              counter: BigInt(passkey.counter),
              deviceType: passkey.device_type ?? null,
              backedUp: passkey.backed_up,
              transports: passkey.transports ?? null,
              aaguid: passkey.aaguid ?? null,
              name: passkey.name ?? null,
            },
          });
        }
        return;
      }
      throw err;
    }
  }

  async updatePasskeyCounter(id: string, counter: number): Promise<void> {
    await this.init();
    await this.prisma.passkeyCredential.update({
      where: { id },
      data: {
        counter: BigInt(counter),
        lastUsedAt: new Date(),
      },
    });
  }

  async deletePasskey(id: string, userId: string): Promise<void> {
    await this.init();
    await this.prisma.passkeyCredential.deleteMany({
      where: { id, userId },
    });
  }

  // --- Session Operations ---
  async createSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session> {
    await this.init();
    const expiresDate = session.expiresAt instanceof Date ? session.expiresAt : new Date(session.expiresAt);
    const saved = await this.prisma.session.create({
      data: {
        ...(session.id ? { id: session.id } : {}),
        userId: session.userId,
        token: session.token,
        expiresAt: expiresDate,
        userAgent: session.userAgent ?? null,
      },
    });
    return this.mapSession(saved);
  }

  async getSessionByToken(token: string): Promise<(Session & { user: User }) | null> {
    await this.init();
    const row = await this.prisma.session.findUnique({
      where: { token },
      include: { user: true },
    });
    if (!row) return null;
    return {
      ...this.mapSession(row),
      user: this.mapUser(row.user),
    };
  }

  async deleteSession(token: string): Promise<void> {
    await this.init();
    await this.prisma.session.deleteMany({
      where: { token },
    });
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.init();
    await this.prisma.session.deleteMany({
      where: { userId },
    });
  }

  private mapUser(raw: any): User {
    return {
      id: raw.id,
      email: raw.email,
      name: raw.name ?? null,
      image: raw.image ?? null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updated_at: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  private mapPasskey(raw: any): PasskeyCredential {
    return {
      id: raw.id,
      user_id: raw.userId,
      public_key: raw.publicKey,
      counter: Number(raw.counter),
      device_type: raw.deviceType ?? null,
      backed_up: Boolean(raw.backedUp),
      transports: raw.transports ?? null,
      aaguid: raw.aaguid ?? null,
      name: raw.name ?? null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      last_used_at: raw.lastUsedAt instanceof Date ? raw.lastUsedAt.toISOString() : String(raw.lastUsedAt),
    };
  }

  private mapSession(raw: any): Session {
    return {
      id: raw.id,
      user_id: raw.userId,
      token: raw.token,
      expires_at: raw.expiresAt instanceof Date ? raw.expiresAt.toISOString() : String(raw.expiresAt),
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      user_agent: raw.userAgent ?? null,
    };
  }
}
