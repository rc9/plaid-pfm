export interface PlaidLink {
  id: string;
  access_token: string;
  item_id: string;
  institution_id: string | null;
  institution_name: string | null;
  sync_cursor: string | null;
  status: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface PlaidSyncResult {
  added: number;
  modified: number;
  removed: number;
}
