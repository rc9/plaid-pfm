import type { BenefitsDashboardData } from "@/domains/benefits/models/Benefit";

export class BenefitsClientService {
  async getBenefits(): Promise<BenefitsDashboardData> {
    const res = await fetch("/api/benefits");
    if (!res.ok) {
      throw new Error(`Failed to fetch benefits: ${res.statusText}`);
    }
    return res.json();
  }

  async reloadBenefits(): Promise<BenefitsDashboardData> {
    const res = await fetch("/api/benefits", { method: "POST" });
    if (!res.ok) {
      throw new Error(`Failed to reload benefits: ${res.statusText}`);
    }
    return res.json();
  }
}

export const benefitsClientService = new BenefitsClientService();
