// Shared budget line model. Budget is typed per line (finest grain) so it serves WBR (by line/
// category) and PMIX.
//
// STORED KEY = `id` (a fixed lowercase slug), NOT the name. The id is minted once from the
// original name and then NEVER changes and is NEVER reused — renaming a line keeps its id, so
// stored budget amounts survive a rename. This array is only the SEED: the live line list lives
// in the database (app_settings key `budget_lines`, {id,name,category}) so PMIX and WBR share one
// list. Both apps must agree on these exact ids — see getBudgetLines() in settings.ts.
//
// Lines are NOT mapped to a fixed channel here. Channel grouping is dashboard-specific: each
// dashboard rolls its budget lines up to its OWN channels using its OWN grouping config
// (PMIX: dnChan in src/dashboard/engine.js, which also honours the admin Grouping-tab overrides;
// WBR groups by its own categories). So one budget serves both reports without a hardcoded split,
// and whatever regrouping an owner does on a dashboard flows through to its budget automatically.

export type BudgetLine = { id: string; line: string; category: string };

export const BUDGET_LINES: BudgetLine[] = [
  { id: "takeout-and-instore", line: "Takeout and Instore", category: "Takeout and Instore" },
  { id: "phone-order", line: "Phone Order", category: "Takeout and Instore" },
  { id: "app-pickup", line: "App Pickup", category: "Takeout and Instore" },
  { id: "curbside", line: "Curbside", category: "Takeout and Instore" },
  { id: "google-ordering", line: "Google Ordering", category: "Takeout and Instore" },
  { id: "doordash-takeout", line: "Doordash Takeout", category: "Takeout and Instore" },
  { id: "uber-eats-takeout", line: "Uber Eats - Takeout", category: "Takeout and Instore" },
  { id: "grubhub-takeout", line: "Grubhub Takeout", category: "Takeout and Instore" },
  { id: "postmates-takeout", line: "Postmates Takeout", category: "Takeout and Instore" },
  { id: "delivery", line: "Delivery", category: "Delivery" },
  { id: "app-delivery", line: "App Delivery", category: "Delivery" },
  { id: "doordash-delivery", line: "DoorDash Delivery", category: "Delivery" },
  { id: "uber-eats-delivery", line: "Uber Eats - Delivery", category: "Delivery" },
  { id: "grubhub-delivery", line: "Grubhub - Delivery", category: "Delivery" },
  { id: "google-delivery", line: "Google Delivery", category: "Delivery" },
  { id: "app-catering", line: "App Catering", category: "Catering" },
  { id: "catering-phone-in-store", line: "Catering (Phone/In store)", category: "Catering" },
  { id: "ez-cater", line: "Ez Cater", category: "Catering" },
  { id: "deliverthat", line: "DeliverThat", category: "Catering" },
  { id: "no-dining-option", line: "No Dining Option", category: "Others" },
];

// Legacy name-keyed set (kept for any name-based callers). New code validates against the live
// line-list ids from settings.getBudgetLines(), not names.
export const BUDGET_LINE_SET = new Set(BUDGET_LINES.map((l) => l.line));
export const BUDGET_LINE_ID_SET = new Set(BUDGET_LINES.map((l) => l.id));

// The `category` above is LOCAL DISPLAY ONLY — it groups the PMIX budget-editor grid. The
// AUTHORITATIVE category per line is owned by WBR, so category is NOT written to the shared
// budget_lines row and has no effect on PMIX numbers (PMIX rolls lines → channels via dnChan).
// Used only as a fallback for grid grouping until/unless WBR supplies a category on a line.
export const LOCAL_LINE_CATEGORY: Record<string, string> = Object.fromEntries(BUDGET_LINES.map((l) => [l.id, l.category]));
export const BUDGET_CATEGORIES = ["Takeout and Instore", "Delivery", "Catering", "Others"];

export const FISCAL_YEARS = ["2027", "2026", "2025"];
export const CALENDAR_YEARS = ["2027", "2026", "2025"];

// Column keys per mode: fiscal = P01..P12, monthly = 01..12 (Jan..Dec)
export const FISCAL_PERIODS = Array.from({ length: 12 }, (_, i) => "P" + String(i + 1).padStart(2, "0"));
export const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
export const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function colLabel(mode: "fiscal" | "monthly", col: string): string {
  if (mode === "monthly") return MONTH_LABELS[Number(col) - 1] ?? col;
  return "Period " + col.replace(/^P/, "");
}
