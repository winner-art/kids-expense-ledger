export type BillStatus = "PENDING" | "CONFIRMED";

export type User = {
  id: number;
  username: string;
  display_name: string;
};

export type Bill = {
  id: number;
  bill_no: string;
  period: string;
  category: string;
  amount_cents: number;
  remark: string | null;
  status: BillStatus;
  submitted_at: string;
  created_at: string;
  updated_at: string | null;
  created_by_id: number;
  confirmed_by_id: number | null;
  confirmed_at: string | null;
  viewed_by_id: number | null;
  viewed_at: string | null;
  creator_name?: string;
  confirmer_name?: string;
};

export type BillsTab = "mine" | "others" | "family";

export type BillFilters = {
  tab: BillsTab;
  status: "" | BillStatus;
  period: string;
  keyword: string;
};

export type Stats = {
  totalCount: number;
  totalCents: number;
  pendingCount: number;
  confirmedCount: number;
};

export type BillsPageData = {
  myBills: Bill[];
  otherBills: Bill[];
  familyBills: Bill[];
  otherUser: User | null;
  myStats: Stats;
  otherStats: Stats;
  familyStats: Stats;
  periods: string[];
};

export type SummaryMode = "month" | "year";
export type SummaryScope = "mine" | "other" | "all";

export type CategoryRow = {
  category: string;
  billCount: number;
  totalCents: number;
  share: number;
};

export type Summary = {
  mode: SummaryMode;
  value: string;
  options: string[];
  monthly: { period: string; billCount: number; totalCents: number }[];
  totalBills: number;
  totalCents: number;
  breakdown: {
    PENDING: { count: number; totalCents: number };
    CONFIRMED: { count: number; totalCents: number };
  };
  byCategory: CategoryRow[];
  bills: Bill[];
};

export type BillFormState = { error: string | null };

export type AuthState = { error: string | null };
