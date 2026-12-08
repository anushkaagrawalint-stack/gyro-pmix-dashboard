// Shared budget line model. Budget is typed per line (finest grain) so it serves WBR (by line/
// category) and PMIX. Keep line names EXACT — they are the stored keys.
//
// Lines are NOT mapped to a fixed channel here. Channel grouping is dashboard-specific: each
// dashboard rolls its budget lines up to its OWN channels using its OWN grouping config
// (PMIX: dnChan in src/dashboard/engine.js, which also honours the admin Grouping-tab overrides;
// WBR groups by its own categories). So one budget serves both reports without a hardcoded split,
// and whatever regrouping an owner does on a dashboard flows through to its budget automatically.

export type BudgetLine = { line: string; category: string };

export const BUDGET_LINES: BudgetLine[] = [
  { line: "Takeout and Instore", category: "Takeout and Instore" },
  { line: "Phone Order", category: "Takeout and Instore" },
  { line: "App Pickup", category: "Takeout and Instore" },
  { line: "Curbside", category: "Takeout and Instore" },
  { line: "Google Ordering", category: "Takeout and Instore" },
  { line: "Doordash Takeout", category: "Takeout and Instore" },
  { line: "Uber Eats - Takeout", category: "Takeout and Instore" },
  { line: "Grubhub Takeout", category: "Takeout and Instore" },
  { line: "Postmates Takeout", category: "Takeout and Instore" },
  { line: "Delivery", category: "Delivery" },
  { line: "App Delivery", category: "Delivery" },
  { line: "DoorDash Delivery", category: "Delivery" },
  { line: "Uber Eats - Delivery", category: "Delivery" },
  { line: "Grubhub - Delivery", category: "Delivery" },
  { line: "Google Delivery", category: "Delivery" },
  { line: "App Catering", category: "Catering" },
  { line: "Catering (Phone/In store)", category: "Catering" },
  { line: "Ez Cater", category: "Catering" },
  { line: "DeliverThat", category: "Catering" },
  { line: "No Dining Option", category: "Others" },
];

export const BUDGET_LINE_SET = new Set(BUDGET_LINES.map((l) => l.line));
export const BUDGET_CATEGORIES = ["Takeout and Instore", "Delivery", "Catering", "Others"];

export const FISCAL_YEARS = ["2026", "2025"];
export const CALENDAR_YEARS = ["2026", "2025"];

// Column keys per mode: fiscal = P01..P12, monthly = 01..12 (Jan..Dec)
export const FISCAL_PERIODS = Array.from({ length: 12 }, (_, i) => "P" + String(i + 1).padStart(2, "0"));
export const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function colLabel(mode: "fiscal" | "monthly", col: string): string {
  if (mode === "monthly") return MONTH_LABELS[Number(col) - 1] ?? col;
  return "Period " + col.replace(/^P/, "");
}
