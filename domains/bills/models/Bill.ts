import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
} from "@/lib/db/types";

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
  isGuessedPaid?: boolean;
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
  allowedMonths?: string[];
  minMonth?: string;
  maxMonth?: string;
}

export type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
};
