import { redirect } from "next/navigation";

export default function BillsPage() {
  redirect("/?tab=overview#bills-calendar");
}
