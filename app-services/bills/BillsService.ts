import type {
  Bill,
  UpsertBillInput,
  BillNotificationSettings,
  UpsertBillNotificationSettingsInput,
  BillsCalendarData,
} from "@/domains/bills/models/Bill";

export class BillsClientService {
  async getBills(month?: string): Promise<BillsCalendarData> {
    const url = month ? `/api/bills?month=${encodeURIComponent(month)}` : "/api/bills";
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch bills: ${res.statusText}`);
    }
    return res.json();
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
    return res.json();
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
    return res.json();
  }

  async deleteBill(id: string): Promise<void> {
    const res = await fetch(`/api/bills/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error("Failed to delete bill");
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
