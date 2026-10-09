import {
  DatabaseAdapter,
  Account,
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
} from "@/lib/db/types";
import { db as defaultDb } from "@/lib/db";

export type BillStatus = "upcoming" | "due_soon" | "due_today" | "overdue" | "paid";

export interface EnrichedBillItem extends Bill {
  status: BillStatus;
  account?: {
    id: string;
    name: string;
    official_name?: string | null;
    mask?: string | null;
    type: string;
    subtype?: string | null;
    colorGradient?: string | null;
  } | null;
  daysRemaining: number;
}

export interface BillsCalendarSummary {
  totalStatementDue: number;
  totalMinimumDue: number;
  totalPaidThisMonth: number;
  upcomingCount: number;
  dueSoonCount: number;
  overdueCount: number;
  paidCount: number;
  nextBillDue: EnrichedBillItem | null;
}

export interface BillsCalendarData {
  month: string; // "YYYY-MM"
  bills: EnrichedBillItem[];
  summary: BillsCalendarSummary;
  notificationSettings: BillNotificationSettings;
}

/**
 * Computes a deterministic billing due day (1-28) for an account based on its name/id.
 */
export function deriveAccountDueDay(account: Account): number {
  const nameLower = (account.official_name || account.name || "").toLowerCase();
  if (nameLower.includes("mortgage")) return 1;
  if (nameLower.includes("rent")) return 1;
  if (nameLower.includes("student") || nameLower.includes("nelnet")) return 8;
  if (nameLower.includes("auto") || nameLower.includes("tesla")) return 12;
  if (nameLower.includes("quest")) return 14;
  if (nameLower.includes("sapphire")) return 18;
  if (nameLower.includes("gold")) return 22;
  if (nameLower.includes("platinum") || nameLower.includes("plat")) return 26;
  if (nameLower.includes("venture")) return 24;
  if (nameLower.includes("prime") || nameLower.includes("amazon")) return 16;
  if (nameLower.includes("club")) return 20;

  // Fallback hash between 5 and 27
  let hash = 0;
  const str = account.id || account.name;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return 5 + (hash % 23);
}

/**
 * Computes minimum payment due for an account balance.
 */
export function deriveMinimumPayment(type: string, balance: number): number {
  if (balance <= 0) return 0;
  if (type === "loan") return balance; // Fixed loan installments usually require the full monthly amount
  return Math.min(balance, Math.max(25, Math.round(balance * 0.02 * 100) / 100));
}

export class BillsService {
  constructor(private readonly db: DatabaseAdapter = defaultDb) {}

  /**
   * Retrieves all bills, summary statistics, and notification settings for a specific month.
   */
  async getBillsCalendar(
    userId: string,
    month?: string,
    referenceNow: Date = new Date()
  ): Promise<BillsCalendarData> {
    const todayStr = referenceNow.toISOString().slice(0, 10);
    const targetMonth = month || todayStr.slice(0, 7);

    // 1. Fetch user accounts & stored bills
    const allAccounts = await this.db.getAccounts({ userId });
    const storedBills = await this.db.getBills(userId, targetMonth);

    // 2. Identify liability accounts (credit cards, mortgages, auto, student loans)
    const liabilityAccounts = allAccounts.filter(
      (a) => a.type === "credit" || a.type === "loan"
    );

    const accountMap = new Map<string, Account>();
    for (const acc of allAccounts) {
      accountMap.set(acc.id, acc);
    }

    // 3. Merge or generate bills for liability accounts in targetMonth
    const mergedBillsMap = new Map<string, Bill>();

    // Put stored bills in first
    for (const sb of storedBills) {
      const key = sb.accountId ? `${sb.accountId}_${sb.dueDate}` : sb.id;
      mergedBillsMap.set(key, sb);
    }

    // For any liability account without a bill in this month, generate a default one
    const [yearStr, monthStr] = targetMonth.split("-");
    const yearNum = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);
    // Find last day of target month
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

    for (const acc of liabilityAccounts) {
      const rawDueDay = deriveAccountDueDay(acc);
      const clampedDueDay = Math.min(rawDueDay, daysInMonth);
      const dueDate = `${targetMonth}-${String(clampedDueDay).padStart(2, "0")}`;
      const key = `${acc.id}_${dueDate}`;

      if (!mergedBillsMap.has(key)) {
        const statementAmount = acc.current_balance;
        const minDue = deriveMinimumPayment(acc.type, statementAmount);

        mergedBillsMap.set(key, {
          id: `derived_${acc.id}_${dueDate}`,
          userId,
          accountId: acc.id,
          name: acc.official_name || acc.name,
          statementAmount,
          minimumAmountDue: minDue,
          dueDate,
          isPaid: statementAmount <= 0,
          paidDate: statementAmount <= 0 ? dueDate : null,
          autoPayEnabled: false,
          category: acc.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
          notes: null,
          createdAt: referenceNow.toISOString(),
          updatedAt: referenceNow.toISOString(),
        });
      }
    }

    // 4. Enrich bills with status, daysRemaining, and account metadata
    const enrichedBills: EnrichedBillItem[] = [];

    for (const bill of mergedBillsMap.values()) {
      const acc = bill.accountId ? accountMap.get(bill.accountId) : null;

      // Calculate days remaining
      const dueTime = new Date(`${bill.dueDate}T23:59:59Z`).getTime();
      const nowTime = new Date(`${todayStr}T00:00:00Z`).getTime();
      const diffMs = dueTime - nowTime;
      const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24)) - 1;

      let status: BillStatus;
      if (bill.isPaid) {
        status = "paid";
      } else if (bill.dueDate < todayStr) {
        status = "overdue";
      } else if (bill.dueDate === todayStr) {
        status = "due_today";
      } else if (daysRemaining <= 3 && daysRemaining >= 0) {
        status = "due_soon";
      } else {
        status = "upcoming";
      }

      enrichedBills.push({
        ...bill,
        status,
        daysRemaining,
        account: acc
          ? {
              id: acc.id,
              name: acc.name,
              official_name: acc.official_name,
              mask: acc.mask,
              type: acc.type,
              subtype: acc.subtype,
              colorGradient: acc.color_gradient,
            }
          : null,
      });
    }

    // Sort bills by due date ascending, then name
    enrichedBills.sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.name.localeCompare(b.name);
    });

    // 5. Compute summary statistics
    let totalStatementDue = 0;
    let totalMinimumDue = 0;
    let totalPaidThisMonth = 0;
    let upcomingCount = 0;
    let dueSoonCount = 0;
    let overdueCount = 0;
    let paidCount = 0;
    let nextBillDue: EnrichedBillItem | null = null;

    for (const b of enrichedBills) {
      totalStatementDue += b.statementAmount;
      if (b.minimumAmountDue) totalMinimumDue += b.minimumAmountDue;

      if (b.isPaid) {
        totalPaidThisMonth += b.statementAmount;
        paidCount++;
      } else {
        if (b.status === "overdue") overdueCount++;
        else if (b.status === "due_soon" || b.status === "due_today") dueSoonCount++;
        else upcomingCount++;

        // Candidate for next bill due: earliest unpaid bill
        if (!nextBillDue) {
          nextBillDue = b;
        }
      }
    }

    // 6. Fetch or default notification settings
    let notifSettings = await this.db.getBillNotificationSettings(userId);
    if (!notifSettings) {
      notifSettings = {
        id: `default_notif_${userId}`,
        userId,
        enabled: true,
        leadDays: 3,
        notifyOnDueDate: true,
        pushSubscription: null,
        createdAt: referenceNow.toISOString(),
        updatedAt: referenceNow.toISOString(),
      };
    }

    return {
      month: targetMonth,
      bills: enrichedBills,
      summary: {
        totalStatementDue: Math.round(totalStatementDue * 100) / 100,
        totalMinimumDue: Math.round(totalMinimumDue * 100) / 100,
        totalPaidThisMonth: Math.round(totalPaidThisMonth * 100) / 100,
        upcomingCount,
        dueSoonCount,
        overdueCount,
        paidCount,
        nextBillDue,
      },
      notificationSettings: notifSettings,
    };
  }

  /**
   * Toggles the paid status of a bill, persisting derived bills if needed.
   */
  async markBillPaid(
    userId: string,
    billId: string,
    isPaid: boolean,
    paidDate?: string
  ): Promise<Bill> {
    // If it's a derived bill, create a persisted record
    if (billId.startsWith("derived_")) {
      const parts = billId.split("_");
      // Format: derived_{accountId}_{dueDate}
      const dueDate = parts[parts.length - 1];
      const accountId = parts.slice(1, parts.length - 1).join("_");

      const account = await this.db.getAccount(accountId, userId);
      const statementAmount = account?.current_balance ?? 0;
      const minDue = account ? deriveMinimumPayment(account.type, statementAmount) : 0;

      return this.db.upsertBill({
        userId,
        accountId: account?.id || null,
        name: account?.official_name || account?.name || "Credit Bill",
        statementAmount,
        minimumAmountDue: minDue,
        dueDate,
        isPaid,
        paidDate: isPaid ? (paidDate || new Date().toISOString().slice(0, 10)) : null,
        autoPayEnabled: false,
        category: account?.type === "loan" ? "Loans & Mortgages" : "Credit Cards",
      });
    }

    return this.db.markBillPaid(billId, userId, isPaid, paidDate);
  }

  /**
   * Creates or updates a bill.
   */
  async upsertBill(userId: string, input: Omit<UpsertBillInput, "userId">): Promise<Bill> {
    let id = input.id;
    if (id && id.startsWith("derived_")) {
      id = undefined;
    }
    return this.db.upsertBill({
      ...input,
      id,
      userId,
    });
  }

  /**
   * Deletes a bill.
   */
  async deleteBill(userId: string, billId: string): Promise<void> {
    if (billId.startsWith("derived_")) {
      return; // Derived bills aren't in DB
    }
    return this.db.deleteBill(billId, userId);
  }

  /**
   * Retrieves notification settings for a user.
   */
  async getNotificationSettings(userId: string): Promise<BillNotificationSettings> {
    const settings = await this.db.getBillNotificationSettings(userId);
    if (settings) return settings;

    return {
      id: `default_notif_${userId}`,
      userId,
      enabled: true,
      leadDays: 3,
      notifyOnDueDate: true,
      pushSubscription: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Updates notification settings for a user.
   */
  async updateNotificationSettings(
    userId: string,
    settings: Omit<UpsertBillNotificationSettingsInput, "userId">
  ): Promise<BillNotificationSettings> {
    return this.db.upsertBillNotificationSettings({
      ...settings,
      userId,
    });
  }

  /**
   * Formats a sample/test push notification payload for the user's nearest upcoming bill.
   */
  async getTestNotificationPayload(userId: string): Promise<{
    title: string;
    body: string;
    url: string;
    data: any;
  }> {
    const calendar = await this.getBillsCalendar(userId);
    const nextBill = calendar.summary.nextBillDue || calendar.bills[0];

    if (nextBill) {
      const amountStr = `$${nextBill.statementAmount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
      return {
        title: `🔔 Bill Reminder: ${nextBill.name}`,
        body: `Payment of ${amountStr} is due on ${nextBill.dueDate}. Tap to view your bills calendar.`,
        url: "/bills",
        data: { billId: nextBill.id, dueDate: nextBill.dueDate, amount: nextBill.statementAmount },
      };
    }

    return {
      title: "🔔 Bill Reminder (Test)",
      body: "Chase Sapphire Preferred ($1,842.50) is due in 3 days. Push notifications are active!",
      url: "/bills",
      data: { test: true },
    };
  }
}

export const billsService = new BillsService();
