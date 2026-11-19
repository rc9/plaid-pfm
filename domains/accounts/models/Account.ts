export interface Account {
  id: string;
  stable_id?: string | null;
  plaid_account_id?: string | null;
  user_id: string;
  item_id: string | null;
  name: string;
  official_name: string | null;
  mask: string | null;
  type: string; // 'credit', 'depository', 'loan', 'investment', etc.
  subtype: string | null; // 'credit card', 'checking', 'savings', 'mortgage', 'student', '401k', 'brokerage', etc.
  current_balance: number;
  available_balance: number | null;
  limit_amount: number | null;
  iso_currency_code: string | null;
  color_gradient: string | null; // gradient preset for UI card
  next_payment_due_date?: string | null;
  created_at: string;
  updated_at: string;
}
