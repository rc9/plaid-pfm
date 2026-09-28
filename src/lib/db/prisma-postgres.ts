import { PrismaClient, Prisma } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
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

export class PrismaPostgresAdapter implements DatabaseAdapter {
  private prisma: PrismaClient;
  private connectionString?: string;
  private initialized = false;

  constructor(connectionString?: string) {
    this.connectionString = connectionString;
    this.prisma = getPrismaClient(connectionString);
  }

  async init(): Promise<void> {
    if (!this.prisma || !(this.prisma as any).user) {
      this.prisma = getPrismaClient(this.connectionString);
    }
    if (this.initialized) return;

    try {
      await this.prisma.$connect();
      this.initialized = true;
    } catch (err: any) {
      console.error("[PrismaPostgresAdapter] Database connection failed:", err.message);
      throw err;
    }
  }

  async getPlaidLinks(userId?: string): Promise<PlaidLink[]> {
    await this.init();
    const rows = await this.prisma.plaidLink.findMany({
      where: userId ? { userId } : undefined,
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.mapPlaidLink(r));
  }

  async getPlaidLink(id: string, userId?: string): Promise<PlaidLink | null> {
    await this.init();
    const item = await this.prisma.plaidLink.findFirst({
      where: {
        AND: [
          userId ? { userId } : {},
          { OR: [{ id }, { itemId: id }] },
        ],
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

  async deletePlaidLink(id: string, userId?: string): Promise<void> {
    await this.init();
    
    const links = await this.prisma.plaidLink.findMany({
      where: {
        AND: [
          userId ? { userId } : {},
          { OR: [{ id }, { itemId: id }] },
        ],
      },
      select: { id: true, itemId: true },
    });
    const linkIds = links.flatMap((l) => [l.id, l.itemId]);
    if (linkIds.length === 0) return;

    await this.prisma.account.deleteMany({
      where: {
        itemId: { in: linkIds },
        ...(userId ? { userId } : {}),
      },
    });

    await this.prisma.plaidLink.deleteMany({
      where: {
        id: { in: links.map((l) => l.id) },
      },
    });
  }

  async getAccounts(filter?: string | { userId?: string; itemId?: string }): Promise<Account[]> {
    await this.init();
    if (typeof filter === "string") {
      const rows = await this.prisma.account.findMany({
        where: { itemId: filter },
        orderBy: [{ type: "asc" }, { name: "asc" }],
      });
      return rows.map((r) => this.mapAccount(r));
    }
    const where: Prisma.AccountWhereInput = {};
    if (filter?.userId) {
      where.userId = filter.userId;
    }
    if (filter?.itemId) {
      where.itemId = filter.itemId;
    }
    const rows = await this.prisma.account.findMany({
      where,
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });
    return rows.map((r) => this.mapAccount(r));
  }

  async getAccount(id: string, userId?: string): Promise<Account | null> {
    await this.init();
    const account = await this.prisma.account.findFirst({
      where: {
        id,
        ...(userId ? { userId } : {}),
      },
    });
    return account ? this.mapAccount(account) : null;
  }

  async saveAccounts(accounts: Omit<Account, "created_at" | "updated_at">[]): Promise<void> {
    if (accounts.length === 0) return;
    await this.init();

    const existingAccounts = await this.prisma.account.findMany();

    // Ensure fallback user exists if any account has missing user_id
    let defaultUserId: string | null = null;
    if (accounts.some((a) => !a.user_id)) {
      const demoUser = await this.upsertUser({
        email: "demo@egopfm.local",
        name: "Demo Investor",
      });
      defaultUserId = demoUser.id;
    }

    const upsertOps = accounts.map((rawAccount, idx) => {
      const a = { ...rawAccount };
      const resolvedUserId = a.user_id || defaultUserId!;

      // De-duplicate accounts by mask, name, and type within user
      if (a.mask) {
        const duplicate = existingAccounts.find(
          (ea) =>
            ea.id !== a.id &&
            ea.userId === resolvedUserId &&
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
          userId: resolvedUserId,
          itemId: a.item_id || null,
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
          userId: resolvedUserId,
          itemId: a.item_id || null,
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

    const accountWhere: Prisma.AccountWhereInput = {};
    if (filters.userId) {
      accountWhere.userId = filters.userId;
    }
    if (filters.accountType && filters.accountType !== "all") {
      accountWhere.type = filters.accountType;
    }
    if (Object.keys(accountWhere).length > 0) {
      where.account = accountWhere;
    }

    if (filters.accountId && filters.accountId !== "all") {
      where.accountId = filters.accountId;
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
    filters: { userId?: string; accountId?: string; accountType?: string; startDate?: string; endDate?: string } = {}
  ): Promise<FinancialStats> {
    await this.init();

    const where: Prisma.TransactionWhereInput = {};

    const accountWhere: Prisma.AccountWhereInput = {};
    if (filters.userId) {
      accountWhere.userId = filters.userId;
    }
    if (filters.accountType && filters.accountType !== "all") {
      accountWhere.type = filters.accountType;
    }
    if (Object.keys(accountWhere).length > 0) {
      where.account = accountWhere;
    }

    if (filters.accountId && filters.accountId !== "all") {
      where.accountId = filters.accountId;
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
    const accounts = await this.getAccounts({ userId: filters.userId });
    let cashAssets = 0;
    let investmentAssets = 0;
    let creditDebt = 0;
    let mortgageDebt = 0;
    let otherDebt = 0;

    // Per-account spend aggregation
    const accountSpendGroups = await this.prisma.transaction.groupBy({
      by: ["accountId"],
      where: { ...where, amount: { gt: 0 } },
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
      user_id: raw.userId ?? raw.user_id,
      item_id: raw.itemId ?? raw.item_id ?? null,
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
    if ((this.prisma as any).user) {
      try {
        const user = await (this.prisma as any).user.findUnique({ where: { id } });
        return user ? this.mapUser(user) : null;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, email, name, image, created_at, updated_at FROM users WHERE id = $1 LIMIT 1`,
      id
    );
    return rows.length > 0 ? this.mapUser(rows[0]) : null;
  }

  async getUserByEmail(email: string): Promise<User | null> {
    await this.init();
    if ((this.prisma as any).user) {
      try {
        const user = await (this.prisma as any).user.findUnique({ where: { email } });
        return user ? this.mapUser(user) : null;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, email, name, image, created_at, updated_at FROM users WHERE email = $1 LIMIT 1`,
      email
    );
    return rows.length > 0 ? this.mapUser(rows[0]) : null;
  }

  async upsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    await this.init();
    if ((this.prisma as any).user) {
      try {
        const saved = await (this.prisma as any).user.upsert({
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
          console.warn("[PrismaPostgresAdapter] Prepared statement collision in upsertUser, retrying via raw SQL...");
          return this.rawUpsertUser(user);
        }
        throw err;
      }
    }
    return this.rawUpsertUser(user);
  }

  private async rawUpsertUser(user: { id?: string; email: string; name?: string | null; image?: string | null }): Promise<User> {
    const existingRows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, email, name, image, created_at, updated_at FROM users WHERE email = $1 LIMIT 1`,
      user.email
    );
    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const newName = user.name !== undefined ? user.name : existing.name;
      const newImage = user.image !== undefined ? user.image : existing.image;
      const updatedRows = await this.prisma.$queryRawUnsafe<any[]>(
        `UPDATE users SET name = $1, image = $2, updated_at = NOW() WHERE email = $3 RETURNING id, email, name, image, created_at, updated_at`,
        newName,
        newImage,
        user.email
      );
      return this.mapUser(updatedRows[0]);
    } else {
      const id = user.id || crypto.randomUUID();
      const insertedRows = await this.prisma.$queryRawUnsafe<any[]>(
        `INSERT INTO users (id, email, name, image, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), NOW()) RETURNING id, email, name, image, created_at, updated_at`,
        id,
        user.email,
        user.name ?? null,
        user.image ?? null
      );
      return this.mapUser(insertedRows[0]);
    }
  }

  // --- Passkey Operations ---
  async getPasskeysByUserId(userId: string): Promise<PasskeyCredential[]> {
    await this.init();
    if ((this.prisma as any).passkeyCredential) {
      try {
        const rows = await (this.prisma as any).passkeyCredential.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
        });
        return rows.map((r: any) => this.mapPasskey(r));
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, name, created_at, last_used_at FROM passkey_credentials WHERE user_id = $1 ORDER BY created_at DESC`,
      userId
    );
    return rows.map((r) => this.mapPasskey(r));
  }

  async getPasskeyById(id: string): Promise<PasskeyCredential | null> {
    await this.init();
    if ((this.prisma as any).passkeyCredential) {
      try {
        const row = await (this.prisma as any).passkeyCredential.findUnique({
          where: { id },
        });
        return row ? this.mapPasskey(row) : null;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, name, created_at, last_used_at FROM passkey_credentials WHERE id = $1 LIMIT 1`,
      id
    );
    return rows.length > 0 ? this.mapPasskey(rows[0]) : null;
  }

  async savePasskey(passkey: Omit<PasskeyCredential, "created_at" | "last_used_at"> & { created_at?: string; last_used_at?: string }): Promise<void> {
    await this.init();
    if ((this.prisma as any).passkeyCredential) {
      try {
        await (this.prisma as any).passkeyCredential.upsert({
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
        return;
      } catch (err: any) {
        if (err.message?.includes("42P05") || err.message?.includes("prepared statement")) {
          console.warn("[PrismaPostgresAdapter] Prepared statement collision in savePasskey, retrying via raw SQL...");
          return this.rawSavePasskey(passkey);
        }
        throw err;
      }
    }
    return this.rawSavePasskey(passkey);
  }

  private async rawSavePasskey(passkey: Omit<PasskeyCredential, "created_at" | "last_used_at"> & { created_at?: string; last_used_at?: string }): Promise<void> {
    const existingRows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id FROM passkey_credentials WHERE id = $1 LIMIT 1`,
      passkey.id
    );
    if (existingRows.length > 0) {
      await this.prisma.$executeRawUnsafe(
        `UPDATE passkey_credentials SET counter = $1, device_type = COALESCE($2, device_type), backed_up = $3, transports = COALESCE($4, transports), last_used_at = NOW() WHERE id = $5`,
        BigInt(passkey.counter),
        passkey.device_type ?? null,
        passkey.backed_up,
        passkey.transports ?? null,
        passkey.id
      );
    } else {
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO passkey_credentials (id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, name, created_at, last_used_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())`,
        passkey.id,
        passkey.user_id,
        passkey.public_key,
        BigInt(passkey.counter),
        passkey.device_type ?? null,
        passkey.backed_up,
        passkey.transports ?? null,
        passkey.aaguid ?? null,
        passkey.name ?? null
      );
    }
  }

  async updatePasskeyCounter(id: string, counter: number): Promise<void> {
    await this.init();
    if ((this.prisma as any).passkeyCredential) {
      try {
        await (this.prisma as any).passkeyCredential.update({
          where: { id },
          data: {
            counter: BigInt(counter),
            lastUsedAt: new Date(),
          },
        });
        return;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    await this.prisma.$executeRawUnsafe(
      `UPDATE passkey_credentials SET counter = $1, last_used_at = NOW() WHERE id = $2`,
      BigInt(counter),
      id
    );
  }

  async deletePasskey(id: string, userId: string): Promise<void> {
    await this.init();
    if ((this.prisma as any).passkeyCredential) {
      try {
        await (this.prisma as any).passkeyCredential.deleteMany({
          where: { id, userId },
        });
        return;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    await this.prisma.$executeRawUnsafe(
      `DELETE FROM passkey_credentials WHERE id = $1 AND user_id = $2`,
      id,
      userId
    );
  }

  // --- Session Operations ---
  async createSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session> {
    await this.init();
    if ((this.prisma as any).session) {
      try {
        const expiresDate = session.expiresAt instanceof Date ? session.expiresAt : new Date(session.expiresAt);
        const saved = await (this.prisma as any).session.create({
          data: {
            ...(session.id ? { id: session.id } : {}),
            userId: session.userId,
            token: session.token,
            expiresAt: expiresDate,
            userAgent: session.userAgent ?? null,
          },
        });
        return this.mapSession(saved);
      } catch (err: any) {
        if (err.message?.includes("42P05") || err.message?.includes("prepared statement")) {
          return this.rawCreateSession(session);
        }
        throw err;
      }
    }
    return this.rawCreateSession(session);
  }

  private async rawCreateSession(session: { id?: string; userId: string; token: string; expiresAt: Date | string; userAgent?: string | null }): Promise<Session> {
    const id = session.id || crypto.randomUUID();
    const expiresDate = session.expiresAt instanceof Date ? session.expiresAt : new Date(session.expiresAt);
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `INSERT INTO sessions (id, user_id, token, expires_at, created_at, user_agent) VALUES ($1, $2, $3, $4, NOW(), $5) RETURNING id, user_id, token, expires_at, created_at, user_agent`,
      id,
      session.userId,
      session.token,
      expiresDate,
      session.userAgent ?? null
    );
    return this.mapSession(rows[0]);
  }

  async getSessionByToken(token: string): Promise<(Session & { user: User }) | null> {
    await this.init();
    if ((this.prisma as any).session) {
      try {
        const row = await (this.prisma as any).session.findUnique({
          where: { token },
          include: { user: true },
        });
        if (!row) return null;
        return {
          ...this.mapSession(row),
          user: this.mapUser(row.user),
        };
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT s.id, s.user_id, s.token, s.expires_at, s.created_at, s.user_agent,
              u.id as u_id, u.email as u_email, u.name as u_name, u.image as u_image, u.created_at as u_created_at, u.updated_at as u_updated_at
       FROM sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.token = $1
       LIMIT 1`,
      token
    );
    if (rows.length === 0) return null;
    const r = rows[0];
    const sessionData = this.mapSession(r);
    const userData = this.mapUser({
      id: r.u_id,
      email: r.u_email,
      name: r.u_name,
      image: r.u_image,
      createdAt: r.u_created_at,
      updatedAt: r.u_updated_at,
    });
    return {
      ...sessionData,
      user: userData,
    };
  }

  async deleteSession(token: string): Promise<void> {
    await this.init();
    if ((this.prisma as any).session) {
      try {
        await (this.prisma as any).session.deleteMany({
          where: { token },
        });
        return;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    await this.prisma.$executeRawUnsafe(
      `DELETE FROM sessions WHERE token = $1`,
      token
    );
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.init();
    if ((this.prisma as any).session) {
      try {
        await (this.prisma as any).session.deleteMany({
          where: { userId },
        });
        return;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    await this.prisma.$executeRawUnsafe(
      `DELETE FROM sessions WHERE user_id = $1`,
      userId
    );
  }

  private mapUser(raw: any): User {
    const createdAt = raw.createdAt ?? raw.created_at;
    const updatedAt = raw.updatedAt ?? raw.updated_at;
    return {
      id: raw.id,
      email: raw.email,
      name: raw.name ?? null,
      image: raw.image ?? null,
      created_at: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt),
      updated_at: updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt),
    };
  }

  private mapPasskey(raw: any): PasskeyCredential {
    const userId = raw.userId ?? raw.user_id;
    const publicKey = raw.publicKey ?? raw.public_key;
    const deviceType = raw.deviceType ?? raw.device_type;
    const backedUp = raw.backedUp ?? raw.backed_up;
    const createdAt = raw.createdAt ?? raw.created_at;
    const lastUsedAt = raw.lastUsedAt ?? raw.last_used_at;

    return {
      id: raw.id,
      user_id: userId,
      public_key: publicKey,
      counter: Number(raw.counter),
      device_type: deviceType ?? null,
      backed_up: Boolean(backedUp),
      transports: raw.transports ?? null,
      aaguid: raw.aaguid ?? null,
      name: raw.name ?? null,
      created_at: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt),
      last_used_at: lastUsedAt instanceof Date ? lastUsedAt.toISOString() : String(lastUsedAt),
    };
  }

  private mapSession(raw: any): Session {
    const userId = raw.userId ?? raw.user_id;
    const expiresAt = raw.expiresAt ?? raw.expires_at;
    const createdAt = raw.createdAt ?? raw.created_at;
    const userAgent = raw.userAgent ?? raw.user_agent;

    return {
      id: raw.id,
      user_id: userId,
      token: raw.token,
      expires_at: expiresAt instanceof Date ? expiresAt.toISOString() : String(expiresAt),
      created_at: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt),
      user_agent: userAgent ?? null,
    };
  }
}
