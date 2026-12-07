import { screenCache } from "@/lib/cache/screen-cache";
import { PrismaClient, Prisma } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
import crypto from "crypto";
import { getCategoryMeta } from "../categories";
import { classifyCashflowTransaction } from "../cashflow";
import {
  DatabaseAdapter,
  PlaidLink,
  Account,
  Transaction,
  TransactionFilters,
  TransactionStatsFilters,
  FinancialStats,
  CategorySummary,
  AccountSummary,
  User,
  UserAuthenticationRecord,
  UpsertUserAuthenticationInput,
  PasskeyCredential,
  Session,
  CashflowBreakdownFilters,
  CashflowBreakdownData,
  MonthComparisonItem,
  CategoryBreakdownItem,
  SubcategoryItem,
  AccountBenefitStateRecord,
  UpsertAccountBenefitStateInput,
  AccountBenefitPeriodSnapshotRecord,
  UpsertAccountBenefitPeriodSnapshotInput,
  BenefitStatus,
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
  Statement,
  UpsertStatementInput,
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

  async getPlaidLinks(userId: string): Promise<PlaidLink[]> {
    await this.init();
    const rows = await this.prisma.plaidLink.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.mapPlaidLink(r));
  }

  async getPlaidLink(id: string, userId: string): Promise<PlaidLink | null> {
    await this.init();
    const item = await this.prisma.plaidLink.findFirst({
      where: {
        userId,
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
        userId: link.user_id,
      },
      update: {
        accessToken: link.access_token,
        institutionId: link.institution_id || null,
        institutionName: link.institution_name || null,
        syncCursor: link.sync_cursor || null,
        status: link.status || "good",
        userId: link.user_id,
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

  async deletePlaidLink(id: string, userId: string): Promise<void> {
    await this.init();
    
    const links = await this.prisma.plaidLink.findMany({
      where: {
        userId,
        OR: [{ id }, { itemId: id }],
      },
      select: { id: true, itemId: true },
    });
    const linkIds = links.flatMap((l) => [l.id, l.itemId]);
    if (linkIds.length === 0) return;

    await this.prisma.account.deleteMany({
      where: {
        itemId: { in: linkIds },
        userId,
      },
    });

    await this.prisma.plaidLink.deleteMany({
      where: {
        id: { in: links.map((l) => l.id) },
        userId,
      },
    });

    screenCache.invalidateUser(userId);
  }

  async getAccounts(filter: { userId: string; itemId?: string }): Promise<Account[]> {
    await this.init();
    const where: Prisma.AccountWhereInput = {
      userId: filter.userId,
    };
    if (filter.itemId) {
      where.itemId = filter.itemId;
    }
    const rows = await this.prisma.account.findMany({
      where,
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });
    return rows.map((r) => this.mapAccount(r));
  }

  async getAccount(id: string, userId: string): Promise<Account | null> {
    await this.init();
    const account = await this.prisma.account.findFirst({
      where: {
        id,
        userId,
      },
    });
    return account ? this.mapAccount(account) : null;
  }

  async updateAccountName(id: string, userId: string, name: string): Promise<Account> {
    await this.init();
    const existing = await this.prisma.account.findFirst({
      where: {
        id,
        userId,
      },
    });
    if (!existing) {
      throw new Error(`Account ${id} not found for user ${userId}`);
    }

    const updated = await this.prisma.account.update({
      where: { id },
      data: {
        name,
        officialName: name,
      },
    });
    return this.mapAccount(updated);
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

      // 1. Match existing account by ID
      let matchedExisting = existingAccounts.find((ea) => ea.id === a.id);

      // De-duplicate accounts by mask, name, and type within user if no direct ID match
      if (!matchedExisting && a.mask) {
        const duplicate = existingAccounts.find(
          (ea) =>
            ea.id !== a.id &&
            ea.userId === resolvedUserId &&
            ea.mask === a.mask &&
            (ea.name.trim().toLowerCase() === a.name.trim().toLowerCase() ||
              ea.type.toLowerCase() === a.type.toLowerCase())
        );
        if (duplicate) {
          a.id = duplicate.id;
          rawAccount.id = duplicate.id;
          matchedExisting = duplicate;
        }
      }

      const gradient =
        a.color_gradient || matchedExisting?.colorGradient || GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];

      // Maintain hardcoded/edited name across refreshes:
      // If the account already exists in DB, preserve its current name and officialName
      const isCustomName = Boolean(matchedExisting && matchedExisting.name && matchedExisting.name !== a.name);
      const nameToPreserve = matchedExisting ? matchedExisting.name : a.name;
      const officialNameToPreserve = isCustomName
        ? matchedExisting?.officialName || matchedExisting?.name || a.official_name || null
        : matchedExisting
        ? matchedExisting.officialName ?? a.official_name ?? null
        : a.official_name || null;

      return this.prisma.account.upsert({
        where: { id: a.id },
        create: {
          id: a.id,
          plaidAccountId: a.plaid_account_id,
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
          nextPaymentDueDate: a.next_payment_due_date || null,
          nextPaymentAmount:
            a.next_payment_amount !== undefined ? (a.next_payment_amount ?? null) : null,
          lastPaymentAmount:
            a.last_payment_amount !== undefined ? (a.last_payment_amount ?? null) : null,
          lastPaymentDate:
            a.last_payment_date !== undefined ? (a.last_payment_date ?? null) : null,
          minimumPaymentAmount:
            a.minimum_payment_amount !== undefined ? (a.minimum_payment_amount ?? null) : null,
        },
        update: {
          plaidAccountId: a.plaid_account_id,
          userId: resolvedUserId,
          itemId: a.item_id || null,
          name: nameToPreserve,
          officialName: officialNameToPreserve,
          mask: a.mask || null,
          type: a.type,
          subtype: a.subtype || null,
          currentBalance: a.current_balance ?? 0,
          availableBalance: a.available_balance ?? null,
          limitAmount: a.limit_amount ?? null,
          isoCurrencyCode: a.iso_currency_code || "USD",
          colorGradient: a.color_gradient || matchedExisting?.colorGradient || undefined,
          nextPaymentDueDate:
            a.next_payment_due_date !== undefined
              ? (a.next_payment_due_date || null)
              : (matchedExisting?.nextPaymentDueDate || null),
          nextPaymentAmount:
            a.next_payment_amount !== undefined
              ? (a.next_payment_amount ?? null)
              : (matchedExisting?.nextPaymentAmount ?? null),
          lastPaymentAmount:
            a.last_payment_amount !== undefined
              ? a.last_payment_amount
              : (matchedExisting?.lastPaymentAmount ?? null),
          lastPaymentDate:
            a.last_payment_date !== undefined
              ? a.last_payment_date
              : (matchedExisting?.lastPaymentDate ?? null),
          minimumPaymentAmount:
            a.minimum_payment_amount !== undefined
              ? a.minimum_payment_amount
              : (matchedExisting?.minimumPaymentAmount ?? null),
        },
      });
    });

    await this.prisma.$transaction(upsertOps);

    const userIds = new Set<string>();
    for (const a of accounts) {
      if (a.user_id) userIds.add(a.user_id);
    }
    for (const uid of userIds) {
      screenCache.invalidateUser(uid);
    }
  }

  async getTransactions(
    filters: TransactionFilters
  ): Promise<{ transactions: Transaction[]; total: number }> {
    await this.init();

    const where: Prisma.TransactionWhereInput = {};

    const accountWhere: Prisma.AccountWhereInput = {
      userId: filters.userId,
    };
    if (filters.accountType && filters.accountType !== "all") {
      accountWhere.type = filters.accountType;
    }
    where.account = accountWhere;

    const activeAccountIds = (filters.accountIds || []).filter((id) => id && id !== "all");
    if (activeAccountIds.length > 0) {
      where.accountId = { in: activeAccountIds };
    } else if (filters.accountId && filters.accountId !== "all") {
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

    if (filters.transactionIds && filters.transactionIds.length > 0) {
      where.id = { in: filters.transactionIds };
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
    filters: TransactionStatsFilters
  ): Promise<FinancialStats> {
    await this.init();

    const where: Prisma.TransactionWhereInput = {};

    const accountWhere: Prisma.AccountWhereInput = {
      userId: filters.userId,
    };
    if (filters.accountType && filters.accountType !== "all") {
      accountWhere.type = filters.accountType;
    }
    where.account = accountWhere;

    const activeAccountIds = (filters.accountIds || []).filter((id) => id && id !== "all");
    if (activeAccountIds.length > 0) {
      where.accountId = { in: activeAccountIds };
    } else if (filters.accountId && filters.accountId !== "all") {
      where.accountId = filters.accountId;
    }

    let period: string | undefined;
    let periodLabel: string | undefined;

    if (filters.allTime) {
      period = "all";
      periodLabel = "All Time";
    } else if (filters.startDate || filters.endDate) {
      where.date = {};
      if (filters.startDate) where.date.gte = filters.startDate;
      if (filters.endDate) where.date.lte = filters.endDate;
      period = filters.startDate ? filters.startDate.substring(0, 7) : undefined;
    } else {
      const now = new Date();
      const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

      let targetMonth = filters.month;
      if (!targetMonth) {
        const latestTx = await this.prisma.transaction.findFirst({
          where: { account: { userId: filters.userId } },
          select: { date: true },
          orderBy: { date: "desc" },
        });
        targetMonth =
          latestTx?.date && latestTx.date.length >= 7
            ? latestTx.date.substring(0, 7)
            : currentMonthStr;
      }

      where.date = {
        gte: `${targetMonth}-01`,
        lte: `${targetMonth}-31`,
      };
      period = targetMonth;
    }

    if (period && period !== "all") {
      const monthNames = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
      ];
      const [yStr, mStr] = period.split("-");
      const mNum = parseInt(mStr, 10);
      if (mNum >= 1 && mNum <= 12) {
        periodLabel = `${monthNames[mNum - 1]} ${yStr}`;
      }
    }

    const transactions = await this.prisma.transaction.findMany({
      where,
      include: {
        account: {
          select: {
            id: true,
            type: true,
            subtype: true,
            name: true,
            officialName: true,
          },
        },
      },
    });

    let rawSpend = 0;
    let rawIncome = 0;
    const spendMap = new Map<string, number>();
    const categorySpendMap = new Map<string, { sum: number; count: number }>();
    const categoryIncomeMap = new Map<string, { sum: number; count: number }>();

    for (const tx of transactions) {
      const classification = classifyCashflowTransaction(tx);
      if (classification === "outflow") {
        const amt = Math.abs(tx.amount);
        rawSpend += amt;
        spendMap.set(tx.accountId, (spendMap.get(tx.accountId) || 0) + amt);

        const catName = tx.category || "Uncategorized";
        const catData = categorySpendMap.get(catName) || { sum: 0, count: 0 };
        catData.sum += amt;
        catData.count += 1;
        categorySpendMap.set(catName, catData);
      } else if (classification === "inflow") {
        const amt = Math.abs(tx.amount);
        rawIncome += amt;

        const catName = tx.category || "Income";
        const catData = categoryIncomeMap.get(catName) || { sum: 0, count: 0 };
        catData.sum += amt;
        catData.count += 1;
        categoryIncomeMap.set(catName, catData);
      }
    }

    const totalSpend = Math.round(rawSpend * 100) / 100;
    const totalIncome = Math.round(rawIncome * 100) / 100;

    const categories: CategorySummary[] = Array.from(categorySpendMap.entries())
      .map(([catName, data]) => {
        const amt = Math.round(data.sum * 100) / 100;
        const meta = getCategoryMeta(catName);
        return {
          category: catName,
          amount: amt,
          percentage: totalSpend > 0 ? Math.round((amt / totalSpend) * 100) : 0,
          count: data.count,
          highLevelCategory: meta.highLevelCategory,
          icon: meta.icon,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const incomeCategories: CategorySummary[] = Array.from(categoryIncomeMap.entries())
      .map(([catName, data]) => {
        const amt = Math.round(data.sum * 100) / 100;
        const meta = getCategoryMeta(catName);
        return {
          category: catName,
          amount: amt,
          percentage: totalIncome > 0 ? Math.round((amt / totalIncome) * 100) : 0,
          count: data.count,
          highLevelCategory: meta.highLevelCategory,
          icon: meta.icon,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    // Accounts balance sheet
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
        if (subtype.includes("mortgage") || (a.official_name || a.name).toLowerCase().includes("mortgage")) {
          mortgageDebt += a.current_balance;
        } else {
          otherDebt += a.current_balance;
        }
      }

      accountSummaries.push({
        accountId: a.id,
        accountName: a.official_name || a.name,
        officialName: a.official_name,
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
      period,
      periodLabel,
      categories,
      incomeCategories,
      accounts: accountSummaries,
    };
  }

  async getCashflowBreakdown(
    filters: CashflowBreakdownFilters
  ): Promise<CashflowBreakdownData> {
    await this.init();

    // 1. Fetch user accounts
    const userAccounts = await this.getAccounts({ userId: filters.userId });
    const accountFilterList = userAccounts.map((a) => ({
      id: a.id,
      name: a.official_name || a.name,
      official_name: a.official_name,
      mask: a.mask,
      type: a.type,
      currentBalance: a.current_balance,
    }));

    const activeAccountIds = filters.accountIds && filters.accountIds.length > 0
      ? filters.accountIds.filter((a) => a !== "all")
      : filters.accountId && filters.accountId !== "all"
      ? [filters.accountId]
      : [];

    const isAccountFiltered = activeAccountIds.length > 0;
    const filteredAccountNames = isAccountFiltered
      ? activeAccountIds.map((id) => {
          const acc = accountFilterList.find((a) => a.id === id);
          return acc ? (acc.official_name || acc.name) : "Account";
        })
      : [];
    const filteredAccountName = isAccountFiltered
      ? filteredAccountNames.length === 1
        ? filteredAccountNames[0]
        : filteredAccountNames.length <= 2
        ? filteredAccountNames.join(", ")
        : `${filteredAccountNames[0]} +${filteredAccountNames.length - 1} more`
      : undefined;

    // 2. Base where clause for transactions
    const baseWhere: Prisma.TransactionWhereInput = {
      account: { userId: filters.userId },
    };
    if (activeAccountIds.length === 1) {
      baseWhere.accountId = activeAccountIds[0];
    } else if (activeAccountIds.length > 1) {
      baseWhere.accountId = { in: activeAccountIds };
    }

    // 3. Find all available months, years, and categories from user's transactions
    const [dateRecords, userCategoryRecords] = await Promise.all([
      this.prisma.transaction.findMany({
        where: baseWhere,
        select: { date: true, category: true },
        distinct: ["date"],
        orderBy: { date: "desc" },
      }),
      this.prisma.transaction.findMany({
        where: {
          account: { userId: filters.userId },
          category: { not: null },
        },
        select: { category: true },
        distinct: ["category"],
      }),
    ]);

    const monthSet = new Set<string>();
    const yearSet = new Set<string>();
    const catSet = new Set<string>();

    for (const d of dateRecords) {
      if (d.date && d.date.length >= 7) {
        monthSet.add(d.date.substring(0, 7));
        yearSet.add(d.date.substring(0, 4));
      }
      if (d.category) {
        catSet.add(d.category);
      }
    }

    for (const c of userCategoryRecords) {
      if (c.category) catSet.add(c.category);
    }

    const now = new Date();
    const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const currentYearStr = String(now.getFullYear());

    if (monthSet.size === 0) {
      monthSet.add(currentMonthStr);
    }
    if (yearSet.size === 0) {
      yearSet.add(currentYearStr);
    }

    const availableMonths = Array.from(monthSet).sort().reverse();
    const availableYears = Array.from(yearSet).sort().reverse();
    const allCategories = Array.from(catSet).sort();

    // 4. Resolve timeframe and active period
    const timeframe: "monthly" | "yearly" = filters.timeframe === "yearly" ? "yearly" : "monthly";
    let selectedPeriod = "";
    let periodLabel = "";
    let periodStartDate: string | undefined;
    let periodEndDate: string | undefined;

    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    const monthNamesShort = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];

    if (timeframe === "yearly") {
      selectedPeriod = filters.year || availableYears[0] || currentYearStr;
      periodLabel =
        selectedPeriod === currentYearStr
          ? `${selectedPeriod} Year-to-Date`
          : `${selectedPeriod} Annual Summary`;
      periodStartDate = `${selectedPeriod}-01-01`;
      periodEndDate = `${selectedPeriod}-12-31`;
    } else {
      selectedPeriod = filters.month || availableMonths[0] || currentMonthStr;
      const [yStr, mStr] = selectedPeriod.split("-");
      const mNum = parseInt(mStr, 10);
      const mName = monthNames[mNum - 1] || mStr;
      periodLabel = `${mName} ${yStr}`;
      periodStartDate = `${selectedPeriod}-01`;
      periodEndDate = `${selectedPeriod}-31`;
    }

    // Resolve category filters (single or multi-select)
    const activeCategories = filters.categories && filters.categories.length > 0
      ? filters.categories.filter((c) => c !== "all")
      : filters.category && filters.category !== "all"
      ? [filters.category]
      : [];

    const isCategoryFiltered = activeCategories.length > 0;
    const filteredCategoryName = isCategoryFiltered
      ? activeCategories.length === 1
        ? activeCategories[0]
        : activeCategories.length <= 2
        ? activeCategories.join(", ")
        : `${activeCategories[0]} +${activeCategories.length - 1} more`
      : undefined;

    const categoryCondition: Prisma.StringFilter | string | undefined =
      activeCategories.length === 1
        ? activeCategories[0]
        : activeCategories.length > 1
        ? { in: activeCategories }
        : undefined;

    // 5. Query transactions in active period
    const periodWhere: Prisma.TransactionWhereInput = { ...baseWhere };
    if (periodStartDate && periodEndDate) {
      periodWhere.date = { gte: periodStartDate, lte: periodEndDate };
    }
    if (categoryCondition) {
      periodWhere.category = categoryCondition;
    }

    const periodTransactions = await this.prisma.transaction.findMany({
      where: periodWhere,
      include: {
        account: {
          select: {
            id: true,
            type: true,
            subtype: true,
            name: true,
            officialName: true,
          },
        },
      },
    });

    let rawOutflow = 0;
    let rawInflow = 0;
    const outCatMap = new Map<string, { amount: number; count: number; subcatMap: Map<string, { amount: number; count: number }> }>();
    const inCatMap = new Map<string, { amount: number; count: number }>();

    for (const tx of periodTransactions) {
      const classification = classifyCashflowTransaction(tx);
      if (classification === "outflow") {
        const amt = Math.abs(tx.amount);
        rawOutflow += amt;

        const catName = tx.category || "Uncategorized";
        const subName = tx.categoryDetailed || "General";

        if (!outCatMap.has(catName)) {
          outCatMap.set(catName, { amount: 0, count: 0, subcatMap: new Map() });
        }
        const catEntry = outCatMap.get(catName)!;
        catEntry.amount += amt;
        catEntry.count += 1;

        if (!catEntry.subcatMap.has(subName)) {
          catEntry.subcatMap.set(subName, { amount: 0, count: 0 });
        }
        const subEntry = catEntry.subcatMap.get(subName)!;
        subEntry.amount += amt;
        subEntry.count += 1;
      } else if (classification === "inflow") {
        const amt = Math.abs(tx.amount);
        rawInflow += amt;

        const catName = tx.category || "Income";
        if (!inCatMap.has(catName)) {
          inCatMap.set(catName, { amount: 0, count: 0 });
        }
        const catEntry = inCatMap.get(catName)!;
        catEntry.amount += amt;
        catEntry.count += 1;
      }
    }

    const cleanZero = (n: number) => (Math.abs(n) < 0.005 ? 0 : n);

    const outflow = cleanZero(Math.round(rawOutflow * 100) / 100);
    const inflow = cleanZero(Math.round(rawInflow * 100) / 100);
    const net = cleanZero(Math.round((inflow - outflow) * 100) / 100);
    const savingsRate = inflow > 0 ? cleanZero(Math.round(((inflow - outflow) / inflow) * 100)) : 0;

    let categoryShareOfTotal: number | undefined;
    if (isCategoryFiltered) {
      const allTxInPeriod = await this.prisma.transaction.findMany({
        where: {
          ...baseWhere,
          ...(periodStartDate && periodEndDate
            ? { date: { gte: periodStartDate, lte: periodEndDate } }
            : {}),
        },
        include: {
          account: {
            select: { id: true, type: true, subtype: true, name: true, officialName: true },
          },
        },
      });
      let totalAllSpend = 0;
      for (const tx of allTxInPeriod) {
        if (classifyCashflowTransaction(tx) === "outflow") {
          totalAllSpend += Math.abs(tx.amount);
        }
      }
      categoryShareOfTotal =
        totalAllSpend > 0 ? cleanZero(Math.round((outflow / totalAllSpend) * 100)) : 0;
    }

    let monthlyAverageOutflow: number | undefined;
    let yoyPaceChangePercent: number | null | undefined;
    if (timeframe === "yearly") {
      const selectedYearNum = parseInt(selectedPeriod, 10);
      const isCurrentYear = selectedPeriod === currentYearStr;
      const monthsElapsed = isCurrentYear ? now.getMonth() + 1 : 12;
      monthlyAverageOutflow =
        monthsElapsed > 0 ? cleanZero(Math.round((outflow / monthsElapsed) * 100) / 100) : 0;

      const priorYearStr = String(selectedYearNum - 1);
      const priorYearStart = `${priorYearStr}-01-01`;
      const priorYearEnd = isCurrentYear
        ? `${priorYearStr}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
        : `${priorYearStr}-12-31`;

      const priorYearTxs = await this.prisma.transaction.findMany({
        where: {
          ...baseWhere,
          ...(categoryCondition ? { category: categoryCondition } : {}),
          date: { gte: priorYearStart, lte: priorYearEnd },
        },
        include: {
          account: {
            select: { id: true, type: true, subtype: true, name: true, officialName: true },
          },
        },
      });
      let priorSpend = 0;
      for (const tx of priorYearTxs) {
        if (classifyCashflowTransaction(tx) === "outflow") {
          priorSpend += Math.abs(tx.amount);
        }
      }
      if (priorSpend > 0) {
        yoyPaceChangePercent =
          cleanZero(Math.round(((outflow - priorSpend) / priorSpend) * 1000) / 10);
      } else {
        yoyPaceChangePercent = null;
      }
    }

    // 6. Horizontal comparison track (Years in yearly mode, stable months in monthly mode)
    let comparisonMonths: MonthComparisonItem[] = [];

    const comparisonWhere: Prisma.TransactionWhereInput = { ...baseWhere };
    if (categoryCondition) {
      comparisonWhere.category = categoryCondition;
    }

    if (timeframe === "yearly") {
      // Show YEARS in carousel when in yearly mode (descending order: most recent on the left)
      const sortedYears = [...availableYears].sort();
      const latestYearNum = parseInt(sortedYears[sortedYears.length - 1] || currentYearStr, 10);
      const yearWindow: string[] = [];
      for (let offset = 4; offset >= 0; offset--) {
        yearWindow.push(String(latestYearNum - offset));
      }
      const ascYears = Array.from(new Set([...yearWindow, ...sortedYears])).sort().slice(-5);

      const minYearDate = `${ascYears[0]}-01-01`;
      const maxYearDate = `${ascYears[ascYears.length - 1]}-12-31`;

      const txsInTarget = await this.prisma.transaction.findMany({
        where: {
          ...comparisonWhere,
          date: { gte: minYearDate, lte: maxYearDate },
        },
        include: {
          account: {
            select: { id: true, type: true, subtype: true, name: true, officialName: true },
          },
        },
      });

      const targetYears = [...ascYears].reverse();

      const yearDataMap = new Map<string, { inSum: number; outSum: number; count: number }>();
      for (const y of targetYears) {
        yearDataMap.set(y, { inSum: 0, outSum: 0, count: 0 });
      }

      for (const tx of txsInTarget) {
        const classification = classifyCashflowTransaction(tx);
        if (classification === "excluded") continue;

        const yKey = tx.date.substring(0, 4);
        const entry = yearDataMap.get(yKey);
        if (entry) {
          entry.count++;
          if (classification === "outflow") {
            entry.outSum += Math.abs(tx.amount);
          } else if (classification === "inflow") {
            entry.inSum += Math.abs(tx.amount);
          }
        }
      }

      comparisonMonths = targetYears.map((y) => {
        const yNum = parseInt(y, 10);
        const entry = yearDataMap.get(y) || { inSum: 0, outSum: 0, count: 0 };
        const inVal = cleanZero(Math.round(entry.inSum * 100) / 100);
        const outVal = cleanZero(Math.round(entry.outSum * 100) / 100);
        const netVal = cleanZero(Math.round((inVal - outVal) * 100) / 100);
        const rate = inVal > 0 ? cleanZero(Math.round(((inVal - outVal) / inVal) * 100)) : 0;

        return {
          month: y,
          label: y,
          fullLabel: `Year ${y}`,
          year: yNum,
          inflow: inVal,
          outflow: outVal,
          net: netVal,
          savingsRate: rate,
          txCount: entry.count,
        };
      });
    } else {
      // Monthly: Stable chronological window ending at the latest available month, descending (most recent on the left)
      const sortedMonths = [...availableMonths].sort();
      const latestMonthStr = sortedMonths[sortedMonths.length - 1] || currentMonthStr;
      const [latY, latM] = latestMonthStr.split("-").map(Number);
      const monthWindow: string[] = [];
      for (let offset = 5; offset >= 0; offset--) {
        const d = new Date(latY, latM - 1 - offset, 1);
        monthWindow.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
      }
      const ascMonths = Array.from(new Set([...monthWindow, ...sortedMonths])).sort().slice(-12);

      const minTargetDate = `${ascMonths[0]}-01`;
      const maxTargetDate = `${ascMonths[ascMonths.length - 1]}-31`;

      const txsInTarget = await this.prisma.transaction.findMany({
        where: {
          ...comparisonWhere,
          date: { gte: minTargetDate, lte: maxTargetDate },
        },
        include: {
          account: {
            select: { id: true, type: true, subtype: true, name: true, officialName: true },
          },
        },
      });

      const targetMonths = [...ascMonths].reverse();

      const monthDataMap = new Map<string, { inSum: number; outSum: number; count: number }>();
      for (const m of targetMonths) {
        monthDataMap.set(m, { inSum: 0, outSum: 0, count: 0 });
      }

      for (const tx of txsInTarget) {
        const classification = classifyCashflowTransaction(tx);
        if (classification === "excluded") continue;

        const mKey = tx.date.substring(0, 7);
        const entry = monthDataMap.get(mKey);
        if (entry) {
          entry.count++;
          if (classification === "outflow") {
            entry.outSum += Math.abs(tx.amount);
          } else if (classification === "inflow") {
            entry.inSum += Math.abs(tx.amount);
          }
        }
      }

      comparisonMonths = targetMonths.map((m) => {
        const [yStr, mStr] = m.split("-");
        const yNum = parseInt(yStr, 10);
        const mNum = parseInt(mStr, 10);
        const entry = monthDataMap.get(m) || { inSum: 0, outSum: 0, count: 0 };
        const inVal = cleanZero(Math.round(entry.inSum * 100) / 100);
        const outVal = cleanZero(Math.round(entry.outSum * 100) / 100);
        const netVal = cleanZero(Math.round((inVal - outVal) * 100) / 100);
        const rate = inVal > 0 ? cleanZero(Math.round(((inVal - outVal) / inVal) * 100)) : 0;
        const sLabel = monthNamesShort[mNum - 1] || mStr;

        return {
          month: m,
          label: sLabel,
          fullLabel: `${sLabel} ${yNum}`,
          year: yNum,
          monthNum: mNum,
          inflow: inVal,
          outflow: outVal,
          net: netVal,
          savingsRate: rate,
          txCount: entry.count,
        };
      });
    }

    // 7. Categories Breakdown: Top Outflows and Top Inflows
    let topOutflows: CategoryBreakdownItem[] = [];
    let topInflows: CategoryBreakdownItem[] = [];

    if (isCategoryFiltered && activeCategories.length === 1 && filteredCategoryName) {
      const catEntry = outCatMap.get(filteredCategoryName);
      const subcategories: SubcategoryItem[] = catEntry
        ? Array.from(catEntry.subcatMap.entries())
            .map(([subName, subData]) => {
              const amt = Math.round(subData.amount * 100) / 100;
              const meta = getCategoryMeta(subName);
              return {
                name: subName,
                amount: amt,
                percentage: outflow > 0 ? Math.round((amt / outflow) * 100) : 0,
                count: subData.count,
                highLevelCategory: meta.highLevelCategory,
                icon: meta.icon,
              };
            })
            .sort((a, b) => b.amount - a.amount)
        : [];

      const parentMeta = getCategoryMeta(filteredCategoryName);
      topOutflows = [
        {
          category: filteredCategoryName,
          amount: outflow,
          percentage: 100,
          count: subcategories.reduce((acc, s) => acc + s.count, 0),
          highLevelCategory: parentMeta.highLevelCategory,
          icon: parentMeta.icon,
          subcategories,
        },
      ];
    } else {
      topOutflows = Array.from(outCatMap.entries())
        .map(([catName, data]) => {
          const amt = Math.round(data.amount * 100) / 100;
          const meta = getCategoryMeta(catName);
          const subcategories: SubcategoryItem[] = Array.from(data.subcatMap.entries())
            .map(([subName, subData]) => {
              const subAmt = Math.round(subData.amount * 100) / 100;
              const subMeta = getCategoryMeta(subName);
              return {
                name: subName,
                amount: subAmt,
                percentage: amt > 0 ? Math.round((subAmt / amt) * 100) : 0,
                count: subData.count,
                highLevelCategory: subMeta.highLevelCategory,
                icon: subMeta.icon,
              };
            })
            .sort((a, b) => b.amount - a.amount);

          return {
            category: catName,
            amount: amt,
            percentage: outflow > 0 ? Math.round((amt / outflow) * 100) : 0,
            count: data.count,
            highLevelCategory: meta.highLevelCategory,
            icon: meta.icon,
            subcategories,
          };
        })
        .sort((a, b) => b.amount - a.amount);

      topInflows = Array.from(inCatMap.entries())
        .map(([catName, data]) => {
          const amt = Math.round(data.amount * 100) / 100;
          const meta = getCategoryMeta(catName);
          return {
            category: catName,
            amount: amt,
            percentage: inflow > 0 ? Math.round((amt / inflow) * 100) : 0,
            count: data.count,
            highLevelCategory: meta.highLevelCategory,
            icon: meta.icon,
            subcategories: [],
          };
        })
        .sort((a, b) => b.amount - a.amount);
    }

    const categoriesMeta: Record<string, { highLevelCategory: string; icon: string }> = {};
    for (const cat of allCategories) {
      const meta = getCategoryMeta(cat);
      categoriesMeta[cat] = {
        highLevelCategory: meta.highLevelCategory,
        icon: meta.icon,
      };
    }

    return {
      timeframe,
      selectedPeriod,
      periodLabel,
      availableMonths,
      availableYears,
      inflow,
      outflow,
      net,
      savingsRate,
      isCategoryFiltered,
      filteredCategoryName,
      filteredCategories: isCategoryFiltered ? activeCategories : undefined,
      isAccountFiltered,
      filteredAccountName,
      filteredAccountIds: isAccountFiltered ? activeAccountIds : undefined,
      categoryShareOfTotal,
      monthlyAverageOutflow,
      yoyPaceChangePercent,
      comparisonMonths,
      topOutflows,
      topInflows,
      accounts: accountFilterList,
      allCategories,
      categoriesMeta,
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

    const accountIds = Array.from(new Set(transactions.map((t) => t.account_id).filter(Boolean)));
    if (accountIds.length > 0) {
      const accounts = await this.prisma.account.findMany({
        where: { id: { in: accountIds } },
        select: { userId: true },
      });
      for (const a of accounts) {
        if (a.userId) {
          screenCache.invalidateUser(a.userId);
        }
      }
    }
  }

  async deleteTransactions(transactionIds: string[]): Promise<void> {
    if (transactionIds.length === 0) return;
    await this.init();

    const txs = await this.prisma.transaction.findMany({
      where: { id: { in: transactionIds } },
      select: { account: { select: { userId: true } } },
    });

    await this.prisma.transaction.deleteMany({
      where: {
        id: { in: transactionIds },
      },
    });

    for (const tx of txs) {
      if (tx.account?.userId) {
        screenCache.invalidateUser(tx.account.userId);
      }
    }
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
      user_id: raw.userId ?? null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updated_at: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  private mapAccount(raw: any): Account {
    return {
      id: raw.id,
      plaid_account_id: raw.plaidAccountId ?? raw.plaid_account_id,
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
      next_payment_due_date: raw.nextPaymentDueDate ?? raw.next_payment_due_date ?? null,
      next_payment_amount:
        raw.nextPaymentAmount !== null && raw.nextPaymentAmount !== undefined
          ? Number(raw.nextPaymentAmount)
          : raw.next_payment_amount !== null && raw.next_payment_amount !== undefined
          ? Number(raw.next_payment_amount)
          : null,
      last_payment_amount:
        raw.lastPaymentAmount !== null && raw.lastPaymentAmount !== undefined
          ? Number(raw.lastPaymentAmount)
          : raw.last_payment_amount !== null && raw.last_payment_amount !== undefined
          ? Number(raw.last_payment_amount)
          : null,
      last_payment_date: raw.lastPaymentDate ?? raw.last_payment_date ?? null,
      minimum_payment_amount:
        raw.minimumPaymentAmount !== null && raw.minimumPaymentAmount !== undefined
          ? Number(raw.minimumPaymentAmount)
          : raw.minimum_payment_amount !== null && raw.minimum_payment_amount !== undefined
          ? Number(raw.minimum_payment_amount)
          : null,
      created_at: raw.createdAt instanceof Date ? raw.createdAt.toISOString() : String(raw.createdAt),
      updated_at: raw.updatedAt instanceof Date ? raw.updatedAt.toISOString() : String(raw.updatedAt),
    };
  }

  private mapTransaction(raw: any): Transaction {
    const meta = getCategoryMeta(raw.category || raw.categoryDetailed);
    return {
      id: raw.id,
      account_id: raw.accountId,
      account_name: raw.account?.officialName || raw.account?.official_name || raw.account?.name,
      account_mask: raw.account?.mask ?? null,
      institution_name: raw.account?.link?.institutionName ?? null,
      amount: Number(raw.amount),
      date: raw.date,
      authorized_date: raw.authorizedDate ?? null,
      name: raw.name,
      merchant_name: raw.merchantName ?? null,
      category: raw.category ?? null,
      category_detailed: raw.categoryDetailed ?? null,
      high_level_category: meta.highLevelCategory,
      icon: meta.icon,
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

  // --- User Authentication Operations ---
  async getUserAuthentication(userId: string, provider: string): Promise<UserAuthenticationRecord | null> {
    await this.init();
    if ((this.prisma as any).userAuthentication) {
      try {
        const row = await (this.prisma as any).userAuthentication.findUnique({
          where: { userId_provider: { userId, provider } },
        });
        return row ? this.mapUserAuthentication(row) : null;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at
       FROM user_authentication
       WHERE user_id = $1 AND provider = $2
       LIMIT 1`,
      userId,
      provider
    );
    return rows.length > 0 ? this.mapUserAuthentication(rows[0]) : null;
  }

  async getUserAuthenticationByProviderId(
    provider: string,
    providerUserId: string
  ): Promise<(UserAuthenticationRecord & { user: User }) | null> {
    await this.init();
    if ((this.prisma as any).userAuthentication) {
      try {
        const row = await (this.prisma as any).userAuthentication.findUnique({
          where: { provider_providerUserId: { provider, providerUserId } },
          include: { user: true },
        });
        if (!row) return null;
        return {
          ...this.mapUserAuthentication(row),
          user: this.mapUser(row.user),
        };
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT ua.id, ua.user_id, ua.provider, ua.provider_user_id, ua.password_hash, ua.password_salt, ua.created_at, ua.updated_at,
              u.id as u_id, u.email as u_email, u.name as u_name, u.image as u_image, u.created_at as u_created_at, u.updated_at as u_updated_at
       FROM user_authentication ua
       JOIN users u ON ua.user_id = u.id
       WHERE ua.provider = $1 AND ua.provider_user_id = $2
       LIMIT 1`,
      provider,
      providerUserId
    );
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      ...this.mapUserAuthentication(r),
      user: this.mapUser({
        id: r.u_id,
        email: r.u_email,
        name: r.u_name,
        image: r.u_image,
        createdAt: r.u_created_at,
        updatedAt: r.u_updated_at,
      }),
    };
  }

  async upsertUserAuthentication(auth: UpsertUserAuthenticationInput): Promise<UserAuthenticationRecord> {
    await this.init();
    if ((this.prisma as any).userAuthentication) {
      try {
        const saved = await (this.prisma as any).userAuthentication.upsert({
          where: { userId_provider: { userId: auth.userId, provider: auth.provider } },
          create: {
            userId: auth.userId,
            provider: auth.provider,
            providerUserId: auth.providerUserId ?? null,
            passwordHash: auth.passwordHash ?? null,
            passwordSalt: auth.passwordSalt ?? null,
          },
          update: {
            providerUserId: auth.providerUserId !== undefined ? auth.providerUserId : undefined,
            passwordHash: auth.passwordHash !== undefined ? auth.passwordHash : undefined,
            passwordSalt: auth.passwordSalt !== undefined ? auth.passwordSalt : undefined,
          },
        });
        return this.mapUserAuthentication(saved);
      } catch (err: any) {
        if (err.message?.includes("42P05") || err.message?.includes("prepared statement")) {
          return this.rawUpsertUserAuthentication(auth);
        }
        throw err;
      }
    }
    return this.rawUpsertUserAuthentication(auth);
  }

  private async rawUpsertUserAuthentication(auth: UpsertUserAuthenticationInput): Promise<UserAuthenticationRecord> {
    const existingRows = await this.prisma.$queryRawUnsafe<any[]>(
      `SELECT id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at
       FROM user_authentication
       WHERE user_id = $1 AND provider = $2
       LIMIT 1`,
      auth.userId,
      auth.provider
    );
    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const providerUserId = auth.providerUserId !== undefined ? auth.providerUserId : existing.provider_user_id;
      const passwordHash = auth.passwordHash !== undefined ? auth.passwordHash : existing.password_hash;
      const passwordSalt = auth.passwordSalt !== undefined ? auth.passwordSalt : existing.password_salt;
      const updated = await this.prisma.$queryRawUnsafe<any[]>(
        `UPDATE user_authentication
         SET provider_user_id = $1, password_hash = $2, password_salt = $3, updated_at = NOW()
         WHERE user_id = $4 AND provider = $5
         RETURNING id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at`,
        providerUserId,
        passwordHash,
        passwordSalt,
        auth.userId,
        auth.provider
      );
      return this.mapUserAuthentication(updated[0]);
    }
    const id = crypto.randomUUID();
    const inserted = await this.prisma.$queryRawUnsafe<any[]>(
      `INSERT INTO user_authentication (id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at`,
      id,
      auth.userId,
      auth.provider,
      auth.providerUserId ?? null,
      auth.passwordHash ?? null,
      auth.passwordSalt ?? null
    );
    return this.mapUserAuthentication(inserted[0]);
  }

  async createUserWithAuthentication(input: {
    email: string;
    name?: string | null;
    image?: string | null;
    provider: string;
    providerUserId?: string | null;
    passwordHash?: string | null;
    passwordSalt?: string | null;
  }): Promise<{ user: User; authentication: UserAuthenticationRecord }> {
    await this.init();
    if ((this.prisma as any).user && (this.prisma as any).userAuthentication) {
      try {
        const result = await this.prisma.$transaction(async (tx: any) => {
          const createdUser = await tx.user.create({
            data: {
              email: input.email,
              name: input.name ?? null,
              image: input.image ?? null,
            },
          });
          const createdAuth = await tx.userAuthentication.create({
            data: {
              userId: createdUser.id,
              provider: input.provider,
              providerUserId: input.providerUserId ?? null,
              passwordHash: input.passwordHash ?? null,
              passwordSalt: input.passwordSalt ?? null,
            },
          });
          return {
            user: this.mapUser(createdUser),
            authentication: this.mapUserAuthentication(createdAuth),
          };
        });
        return result;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    const userId = crypto.randomUUID();
    const authId = crypto.randomUUID();
    const result = await this.prisma.$transaction(async (tx: any) => {
      const userRows = await tx.$queryRawUnsafe(
        `INSERT INTO users (id, email, name, image, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW())
         RETURNING id, email, name, image, created_at, updated_at`,
        userId,
        input.email,
        input.name ?? null,
        input.image ?? null
      );
      const authRows = await tx.$queryRawUnsafe(
        `INSERT INTO user_authentication (id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         RETURNING id, user_id, provider, provider_user_id, password_hash, password_salt, created_at, updated_at`,
        authId,
        userId,
        input.provider,
        input.providerUserId ?? null,
        input.passwordHash ?? null,
        input.passwordSalt ?? null
      );
      return {
        user: this.mapUser(userRows[0]),
        authentication: this.mapUserAuthentication(authRows[0]),
      };
    });
    return result;
  }

  async deleteUserAuthentication(userId: string, provider: string): Promise<void> {
    await this.init();
    if ((this.prisma as any).userAuthentication) {
      try {
        await (this.prisma as any).userAuthentication.deleteMany({
          where: { userId, provider },
        });
        return;
      } catch (err: any) {
        if (!err.message?.includes("42P05") && !err.message?.includes("prepared statement")) {
          throw err;
        }
      }
    }
    await this.prisma.$executeRawUnsafe(
      `DELETE FROM user_authentication WHERE user_id = $1 AND provider = $2`,
      userId,
      provider
    );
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

  private mapUserAuthentication(raw: any): UserAuthenticationRecord {
    const userId = raw.userId ?? raw.user_id;
    const providerUserId = raw.providerUserId ?? raw.provider_user_id;
    const passwordHash = raw.passwordHash ?? raw.password_hash;
    const passwordSalt = raw.passwordSalt ?? raw.password_salt;
    const createdAt = raw.createdAt ?? raw.created_at;
    const updatedAt = raw.updatedAt ?? raw.updated_at;

    return {
      id: raw.id,
      user_id: userId,
      provider: raw.provider,
      provider_user_id: providerUserId ?? null,
      password_hash: passwordHash ?? null,
      password_salt: passwordSalt ?? null,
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

  private mapAccountBenefitState(raw: any): AccountBenefitStateRecord {
    const periodStart = raw.periodStart ?? raw.period_start;
    const periodEnd = raw.periodEnd ?? raw.period_end;
    const updatedAt = raw.updatedAt ?? raw.updated_at;

    return {
      id: raw.id,
      account_id: raw.accountId ?? raw.account_id,
      benefit_id: raw.benefitId ?? raw.benefit_id,
      period_start: periodStart instanceof Date ? periodStart.toISOString() : String(periodStart),
      period_end: periodEnd instanceof Date ? periodEnd.toISOString() : String(periodEnd),
      spent_amount: Number(raw.spentAmount ?? raw.spent_amount ?? 0),
      status: (raw.status as BenefitStatus) ?? BenefitStatus.ACTIVE,
      last_transaction_date_applied: raw.lastTransactionDateApplied ?? raw.last_transaction_date_applied ?? null,
      updated_at: updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt),
    };
  }

  async getAccountBenefitStates(accountId: string): Promise<AccountBenefitStateRecord[]> {
    await this.init();
    const rows = await this.prisma.accountBenefitState.findMany({
      where: { accountId },
      orderBy: { benefitId: "asc" },
    });
    return rows.map((r: any) => this.mapAccountBenefitState(r));
  }

  async getAccountBenefitStatesByUser(userId: string): Promise<AccountBenefitStateRecord[]> {
    await this.init();
    const rows = await this.prisma.accountBenefitState.findMany({
      where: {
        account: { userId },
      },
      orderBy: { benefitId: "asc" },
    });
    return rows.map((r: any) => this.mapAccountBenefitState(r));
  }

  async getAccountBenefitState(accountId: string, benefitId: string): Promise<AccountBenefitStateRecord | null> {
    await this.init();
    const row = await this.prisma.accountBenefitState.findUnique({
      where: {
        accountId_benefitId: {
          accountId,
          benefitId,
        },
      },
    });
    return row ? this.mapAccountBenefitState(row) : null;
  }

  async upsertAccountBenefitState(data: UpsertAccountBenefitStateInput): Promise<AccountBenefitStateRecord> {
    await this.init();
    const periodStart = data.period_start instanceof Date ? data.period_start : new Date(data.period_start);
    const periodEnd = data.period_end instanceof Date ? data.period_end : new Date(data.period_end);

    const row = await this.prisma.accountBenefitState.upsert({
      where: {
        accountId_benefitId: {
          accountId: data.account_id,
          benefitId: data.benefit_id,
        },
      },
      create: {
        accountId: data.account_id,
        benefitId: data.benefit_id,
        periodStart,
        periodEnd,
        spentAmount: data.spent_amount,
        status: data.status ?? BenefitStatus.ACTIVE,
        lastTransactionDateApplied: data.last_transaction_date_applied ?? null,
      },
      update: {
        periodStart,
        periodEnd,
        spentAmount: data.spent_amount,
        status: data.status ?? BenefitStatus.ACTIVE,
        lastTransactionDateApplied: data.last_transaction_date_applied ?? null,
      },
    });
    return this.mapAccountBenefitState(row);
  }

  async deleteAccountBenefitStates(accountId: string): Promise<void> {
    await this.init();
    await this.prisma.accountBenefitState.deleteMany({
      where: { accountId },
    });
  }

  private mapAccountBenefitPeriodSnapshot(raw: any): AccountBenefitPeriodSnapshotRecord {
    const periodStart = raw.periodStart ?? raw.period_start;
    const periodEnd = raw.periodEnd ?? raw.period_end;
    const createdAt = raw.createdAt ?? raw.created_at;
    const updatedAt = raw.updatedAt ?? raw.updated_at;

    return {
      id: raw.id,
      account_id: raw.accountId ?? raw.account_id,
      benefit_id: raw.benefitId ?? raw.benefit_id,
      period_label: raw.periodLabel ?? raw.period_label,
      period_start: periodStart instanceof Date ? periodStart.toISOString() : String(periodStart),
      period_end: periodEnd instanceof Date ? periodEnd.toISOString() : String(periodEnd),
      spent_amount: Number(raw.spentAmount ?? raw.spent_amount ?? 0),
      status: (raw.status as BenefitStatus) ?? BenefitStatus.EXPIRED,
      last_transaction_date_applied: raw.lastTransactionDateApplied ?? raw.last_transaction_date_applied ?? null,
      matching_transaction_ids: Array.isArray(raw.matchingTransactionIds ?? raw.matching_transaction_ids)
        ? (raw.matchingTransactionIds ?? raw.matching_transaction_ids)
        : [],
      created_at: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt),
      updated_at: updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt),
    };
  }

  async getBenefitPeriodSnapshots(accountId: string): Promise<AccountBenefitPeriodSnapshotRecord[]> {
    await this.init();
    const rows = await this.prisma.accountBenefitPeriodSnapshot.findMany({
      where: { accountId },
      orderBy: { periodStart: "desc" },
    });
    return rows.map((r: any) => this.mapAccountBenefitPeriodSnapshot(r));
  }

  async getBenefitPeriodSnapshotsByUser(userId: string): Promise<AccountBenefitPeriodSnapshotRecord[]> {
    await this.init();
    const rows = await this.prisma.accountBenefitPeriodSnapshot.findMany({
      where: {
        account: { userId },
      },
      orderBy: { periodStart: "desc" },
    });
    return rows.map((r: any) => this.mapAccountBenefitPeriodSnapshot(r));
  }

  async saveBenefitPeriodSnapshots(snapshots: UpsertAccountBenefitPeriodSnapshotInput[]): Promise<void> {
    await this.init();
    for (const data of snapshots) {
      const periodStart = data.period_start instanceof Date ? data.period_start : new Date(data.period_start);
      const periodEnd = data.period_end instanceof Date ? data.period_end : new Date(data.period_end);

      await this.prisma.accountBenefitPeriodSnapshot.upsert({
        where: {
          accountId_benefitId_periodStart: {
            accountId: data.account_id,
            benefitId: data.benefit_id,
            periodStart,
          },
        },
        create: {
          accountId: data.account_id,
          benefitId: data.benefit_id,
          periodLabel: data.period_label,
          periodStart,
          periodEnd,
          spentAmount: data.spent_amount,
          status: data.status ?? BenefitStatus.EXPIRED,
          lastTransactionDateApplied: data.last_transaction_date_applied ?? null,
          matchingTransactionIds: data.matching_transaction_ids ?? [],
        },
        update: {
          periodLabel: data.period_label,
          periodEnd,
          spentAmount: data.spent_amount,
          status: data.status ?? BenefitStatus.EXPIRED,
          lastTransactionDateApplied: data.last_transaction_date_applied ?? null,
          matchingTransactionIds: data.matching_transaction_ids ?? [],
        },
      });
    }
  }

  async deleteBenefitPeriodSnapshots(accountId: string): Promise<void> {
    await this.init();
    await this.prisma.accountBenefitPeriodSnapshot.deleteMany({
      where: { accountId },
    });
  }

  async getTransactionsForAccount(
    accountId: string,
    options?: { startDate?: string; endDate?: string; orderByDate?: "asc" | "desc" }
  ): Promise<Transaction[]> {
    await this.init();
    const where: Prisma.TransactionWhereInput = { accountId };
    if (options?.startDate || options?.endDate) {
      where.date = {};
      if (options.startDate) where.date.gte = options.startDate;
      if (options.endDate) where.date.lte = options.endDate;
    }
    const rows = await this.prisma.transaction.findMany({
      where,
      orderBy: { date: options?.orderByDate || "asc" },
    });
    return rows.map((r: any) => this.mapTransaction(r));
  }

  async getLatestTransactionForAccount(accountId: string): Promise<Transaction | null> {
    await this.init();
    const row = await this.prisma.transaction.findFirst({
      where: { accountId },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    });
    return row ? this.mapTransaction(row) : null;
  }

  async getEarliestTransactionForAccount(accountId: string): Promise<Transaction | null> {
    await this.init();
    const row = await this.prisma.transaction.findFirst({
      where: { accountId },
      orderBy: { date: "asc" },
    });
    return row ? this.mapTransaction(row) : null;
  }

  private mapBill(r: any): Bill {
    const dueDateOverride = r.dueDateOverride ?? r.due_date_override ?? null;
    return {
      id: r.id,
      userId: r.userId,
      accountId: r.accountId,
      name: r.name,
      statementAmount: Number(r.statementAmount),
      minimumAmountDue: r.minimumAmountDue !== null ? Number(r.minimumAmountDue) : null,
      dueDate: r.dueDate,
      dueDateOverride,
      isDueDateOverridden: Boolean(dueDateOverride),
      statementDate: r.statementDate ?? r.statement_date ?? null,
      source: r.source ?? "transaction_derived",
      isFinalized: Boolean(r.isFinalized ?? r.is_finalized),
      isPaid: Boolean(r.isPaid),
      paidDate: r.paidDate || null,
      isPaidOverridden: Boolean(r.isPaidOverridden),
      paidTransactionIds: Array.isArray(r.paidTransactionIds) ? r.paidTransactionIds : [],
      autoPayEnabled: Boolean(r.autoPayEnabled),
      category: r.category || null,
      notes: r.notes || null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  private mapBillNotificationSettings(r: any): BillNotificationSettings {
    return {
      id: r.id,
      userId: r.userId,
      enabled: Boolean(r.enabled),
      leadDays: Number(r.leadDays),
      notifyOnDueDate: Boolean(r.notifyOnDueDate),
      pushSubscription: r.pushSubscription || null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  private mapStatement(r: any): Statement {
    return {
      id: r.id,
      userId: r.userId,
      accountId: r.accountId,
      statementDate: r.statementDate,
      dueDate: r.dueDate,
      statementAmount: Number(r.statementAmount),
      minimumDue: r.minimumDue !== null ? Number(r.minimumDue) : null,
      isFinalized: Boolean(r.isFinalized),
      source: r.source || "transaction_derived",
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async getBills(userId: string, month?: string): Promise<Bill[]> {
    await this.init();
    const where: Prisma.BillWhereInput = { userId };
    if (month) {
      where.OR = [
        { dueDateOverride: { startsWith: month } },
        { dueDateOverride: null, dueDate: { startsWith: month } },
      ];
    }
    const rows = await this.prisma.bill.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { name: "asc" }],
    });
    return rows.map((r: any) => this.mapBill(r));
  }

  async getBill(id: string, userId: string): Promise<Bill | null> {
    await this.init();
    const row = await this.prisma.bill.findFirst({
      where: { id, userId },
    });
    return row ? this.mapBill(row) : null;
  }

  async upsertBill(bill: UpsertBillInput): Promise<Bill> {
    await this.init();
    const isPaidOverridden =
      bill.isPaidOverridden !== undefined
        ? bill.isPaidOverridden
        : bill.isPaid !== undefined;

    if (bill.id) {
      const row = await this.prisma.bill.upsert({
        where: { id: bill.id },
        create: {
          id: bill.id,
          userId: bill.userId,
          accountId: bill.accountId || null,
          name: bill.name,
          statementAmount: bill.statementAmount,
          minimumAmountDue: bill.minimumAmountDue ?? null,
          dueDate: bill.dueDate,
          dueDateOverride: bill.dueDateOverride ?? null,
          statementDate: bill.statementDate ?? null,
          source: bill.source ?? "transaction_derived",
          isFinalized: bill.isFinalized ?? false,
          isPaid: bill.isPaid ?? false,
          paidDate: bill.paidDate ?? null,
          isPaidOverridden: isPaidOverridden ?? false,
          paidTransactionIds: bill.paidTransactionIds || [],
          autoPayEnabled: bill.autoPayEnabled ?? false,
          category: bill.category ?? "Bills",
          notes: bill.notes ?? null,
        },
        update: {
          accountId: bill.accountId !== undefined ? bill.accountId : undefined,
          name: bill.name,
          statementAmount: bill.statementAmount,
          minimumAmountDue: bill.minimumAmountDue !== undefined ? bill.minimumAmountDue : undefined,
          dueDate: bill.dueDate,
          dueDateOverride: bill.dueDateOverride !== undefined ? bill.dueDateOverride : undefined,
          statementDate: bill.statementDate !== undefined ? bill.statementDate : undefined,
          source: bill.source !== undefined ? bill.source : undefined,
          isFinalized: bill.isFinalized !== undefined ? bill.isFinalized : undefined,
          isPaid: bill.isPaid !== undefined ? bill.isPaid : undefined,
          paidDate: bill.paidDate !== undefined ? bill.paidDate : undefined,
          isPaidOverridden: bill.isPaidOverridden !== undefined ? bill.isPaidOverridden : (bill.isPaid !== undefined ? true : undefined),
          paidTransactionIds: bill.paidTransactionIds !== undefined ? bill.paidTransactionIds : undefined,
          autoPayEnabled: bill.autoPayEnabled !== undefined ? bill.autoPayEnabled : undefined,
          category: bill.category !== undefined ? bill.category : undefined,
          notes: bill.notes !== undefined ? bill.notes : undefined,
        },
      });
      return this.mapBill(row);
    } else {
      const row = await this.prisma.bill.create({
        data: {
          userId: bill.userId,
          accountId: bill.accountId || null,
          name: bill.name,
          statementAmount: bill.statementAmount,
          minimumAmountDue: bill.minimumAmountDue ?? null,
          dueDate: bill.dueDate,
          dueDateOverride: bill.dueDateOverride ?? null,
          statementDate: bill.statementDate ?? null,
          source: bill.source ?? "transaction_derived",
          isFinalized: bill.isFinalized ?? false,
          isPaid: bill.isPaid ?? false,
          paidDate: bill.paidDate ?? null,
          isPaidOverridden: isPaidOverridden ?? false,
          paidTransactionIds: bill.paidTransactionIds || [],
          autoPayEnabled: bill.autoPayEnabled ?? false,
          category: bill.category ?? "Bills",
          notes: bill.notes ?? null,
        },
      });
      return this.mapBill(row);
    }
  }

  async updateBillDueDate(
    id: string,
    userId: string,
    dueDateOverride: string | null
  ): Promise<Bill> {
    await this.init();
    const row = await this.prisma.bill.update({
      where: { id },
      data: {
        dueDateOverride,
      },
    });
    return this.mapBill(row);
  }

  async markBillPaid(
    id: string,
    userId: string,
    isPaid: boolean,
    paidDate?: string,
    isPaidOverridden: boolean = true,
    paidTransactionIds?: string[]
  ): Promise<Bill> {
    await this.init();
    const row = await this.prisma.bill.update({
      where: { id },
      data: {
        isPaid,
        paidDate: isPaid ? (paidDate || new Date().toISOString().split("T")[0]) : null,
        isPaidOverridden,
        paidTransactionIds: isPaid ? (paidTransactionIds || []) : [],
      },
    });
    return this.mapBill(row);
  }

  async deleteBill(id: string, userId: string): Promise<void> {
    await this.init();
    await this.prisma.bill.deleteMany({
      where: { id, userId },
    });
  }

  async getBillNotificationSettings(userId: string): Promise<BillNotificationSettings | null> {
    await this.init();
    const row = await this.prisma.billNotificationSettings.findUnique({
      where: { userId },
    });
    return row ? this.mapBillNotificationSettings(row) : null;
  }

  async upsertBillNotificationSettings(settings: UpsertBillNotificationSettingsInput): Promise<BillNotificationSettings> {
    await this.init();
    const row = await this.prisma.billNotificationSettings.upsert({
      where: { userId: settings.userId },
      create: {
        userId: settings.userId,
        enabled: settings.enabled ?? true,
        leadDays: settings.leadDays ?? 3,
        notifyOnDueDate: settings.notifyOnDueDate ?? true,
        pushSubscription: settings.pushSubscription ?? null,
      },
      update: {
        enabled: settings.enabled !== undefined ? settings.enabled : undefined,
        leadDays: settings.leadDays !== undefined ? settings.leadDays : undefined,
        notifyOnDueDate: settings.notifyOnDueDate !== undefined ? settings.notifyOnDueDate : undefined,
        pushSubscription: settings.pushSubscription !== undefined ? settings.pushSubscription : undefined,
      },
    });
    return this.mapBillNotificationSettings(row);
  }

  // Statements
  async getStatements(userId: string, month?: string): Promise<Statement[]> {
    await this.init();
    const where: Prisma.StatementWhereInput = { userId };
    if (month) {
      where.dueDate = { startsWith: month };
    }
    const rows = await this.prisma.statement.findMany({
      where,
      orderBy: { dueDate: "asc" },
    });
    return rows.map((r: any) => this.mapStatement(r));
  }

  async getStatement(accountId: string, dueDate: string): Promise<Statement | null> {
    await this.init();
    const row = await this.prisma.statement.findUnique({
      where: {
        accountId_dueDate: { accountId, dueDate },
      },
    });
    return row ? this.mapStatement(row) : null;
  }

  async upsertStatement(statement: UpsertStatementInput): Promise<Statement> {
    await this.init();
    const row = await this.prisma.statement.upsert({
      where: {
        accountId_dueDate: {
          accountId: statement.accountId,
          dueDate: statement.dueDate,
        },
      },
      create: {
        userId: statement.userId,
        accountId: statement.accountId,
        statementDate: statement.statementDate,
        dueDate: statement.dueDate,
        statementAmount: statement.statementAmount,
        minimumDue: statement.minimumDue ?? null,
        isFinalized: statement.isFinalized ?? false,
        source: statement.source || "transaction_derived",
      },
      update: {
        statementDate: statement.statementDate,
        statementAmount: statement.statementAmount,
        minimumDue: statement.minimumDue !== undefined ? statement.minimumDue : undefined,
        isFinalized: statement.isFinalized !== undefined ? statement.isFinalized : undefined,
        source: statement.source !== undefined ? statement.source : undefined,
      },
    });
    return this.mapStatement(row);
  }
}
