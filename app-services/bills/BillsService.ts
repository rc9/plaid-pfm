import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
  BillingCycleItem,
  BillStatementSource,
} from "@/domains/bills/models/Bill";
import type { BillsCalendarData } from "@/services/bills.service";
import { isDownloadedOnPhone } from "@/lib/pwa";
import { pwaStorage } from "@/lib/pwa-storage";

export type { BillingCycleItem, BillStatementSource };

export class BillsClientService {
  async getBills(month?: string): Promise<BillsCalendarData> {
    const url = month ? `/api/bills?month=${encodeURIComponent(month)}` : "/api/bills";
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to fetch bills: ${res.statusText}`);
      }
      const data: BillsCalendarData = await res.json();
      if (typeof window !== "undefined" && isDownloadedOnPhone() && month) {
        await pwaStorage.saveBills(month, data);
      }
      return data;
    } catch (err) {
      if (typeof window !== "undefined" && isDownloadedOnPhone() && month) {
        const cached = await pwaStorage.getBills(month);
        if (cached) return cached;
      }
      throw err;
    }
  }

  async getBillingCycleItems(month?: string): Promise<BillingCycleItem[]> {
    const data = await this.getBills(month);
    return data.bills;
  }

  async markPaid(id: string, isPaid: boolean, paidDate?: string): Promise<Bill> {
    const res = await fetch(`/api/bills/${encodeURIComponent(id)}/paid`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPaid, paidDate }),
    });
    if (!res.ok) {
      throw new Error("Failed to update bill payment status");
    }
    const data = await res.json();
    if (typeof window !== "undefined" && isDownloadedOnPhone()) {
      const month = paidDate ? paidDate.slice(0, 7) : undefined;
      await pwaStorage.invalidateBill(id, month);
    }
    return data;
  }

  async updateDueDate(id: string, dueDate: string | null, previousDueDate?: string): Promise<Bill> {
    const res = await fetch(`/api/bills/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dueDate }),
    });
    if (!res.ok) {
      throw new Error("Failed to update bill due date");
    }
    const data = await res.json();
    if (typeof window !== "undefined" && isDownloadedOnPhone()) {
      if (dueDate) {
        await pwaStorage.invalidateBill(id, dueDate.slice(0, 7));
      }
      if (previousDueDate) {
        await pwaStorage.invalidateBill(id, previousDueDate.slice(0, 7));
      }
    }
    return data.bill || data;
  }

  async upsertBill(bill: UpsertBillInput): Promise<Bill> {
    const res = await fetch("/api/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bill),
    });
    if (!res.ok) {
      throw new Error("Failed to save bill");
    }
    const data = await res.json();
    if (typeof window !== "undefined" && isDownloadedOnPhone()) {
      const month = bill.dueDate ? bill.dueDate.slice(0, 7) : undefined;
      await pwaStorage.invalidateBill(bill.id || "new", month);
    }
    return data;
  }

  async deleteBill(id: string): Promise<void> {
    const res = await fetch(`/api/bills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error("Failed to delete bill");
    }
    if (typeof window !== "undefined" && isDownloadedOnPhone()) {
      await pwaStorage.invalidateBill(id);
    }
  }

  async getNotificationSettings(): Promise<BillNotificationSettings> {
    const res = await fetch("/api/bills/notifications");
    if (!res.ok) {
      throw new Error("Failed to fetch bill notification settings");
    }
    return res.json();
  }

  async saveNotificationSettings(settings: UpsertBillNotificationSettingsInput): Promise<BillNotificationSettings> {
    const res = await fetch("/api/bills/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (!res.ok) {
      throw new Error("Failed to update notification settings");
    }
    return res.json();
  }
}

export const billsClientService = new BillsClientService();

