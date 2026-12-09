import { db } from "./db";
import { LOCATIONS } from "./locations";
import { BUDGET_LINES } from "./budgetConfig";

// App settings — Neon Postgres (schema "app", key/value). Admin/owner controlled.
// Lazily creates the table so it works on serverless hosts (Vercel).

export type ChannelEntry = { channel: string; sub: string };
export type CategoryEntry = { category: string; sub: string };

export type GroupingConfig = {
  channelByMenu: Record<string, ChannelEntry>;
  channelByDining: Record<string, ChannelEntry>;
  categoryByGroup: Record<string, CategoryEntry>;
};

export type AppSettings = {
  openLocations: string[];
  grouping: GroupingConfig;
};

const EMPTY_GROUPING: GroupingConfig = { channelByMenu: {}, channelByDining: {}, categoryByGroup: {} };

let initPromise: Promise<void> | null = null;
function ensureInit(): Promise<void> {
  if (!initPromise) initPromise = db()
    .query(`CREATE TABLE IF NOT EXISTS public.app_settings (key text PRIMARY KEY, value jsonb NOT NULL)`)
    .then(() => undefined)
    .catch((e) => { initPromise = null; throw e; });
  return initPromise;
}

async function getKey<T>(key: string, fallback: T): Promise<T> {
  await ensureInit();
  const r = await db().query<{ value: T }>(`SELECT value FROM public.app_settings WHERE key=$1`, [key]);
  return r.rows[0] ? r.rows[0].value : fallback;
}
async function setKey(key: string, value: unknown): Promise<void> {
  await ensureInit();
  await db().query(
    `INSERT INTO public.app_settings (key, value) VALUES ($1,$2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value=excluded.value`,
    [key, JSON.stringify(value)]
  );
}

export async function getOpenLocations(): Promise<string[]> {
  return getKey<string[]>("openLocations", [...LOCATIONS]);
}
export async function setOpenLocations(locations: string[]): Promise<void> {
  await setKey("openLocations", locations.filter((l) => (LOCATIONS as readonly string[]).includes(l)));
}

export async function getGrouping(): Promise<GroupingConfig> {
  const g = await getKey<Partial<GroupingConfig>>("grouping", {});
  return { ...EMPTY_GROUPING, ...g };
}
export async function setGrouping(patch: Partial<GroupingConfig>): Promise<void> {
  const cur = await getGrouping();
  await setKey("grouping", { ...cur, ...patch });
}

export async function getSettings(): Promise<AppSettings> {
  const [openLocations, grouping] = await Promise.all([getOpenLocations(), getGrouping()]);
  return { openLocations, grouping };
}

// ── Budget line list ──────────────────────────────────────────────────────────
// The single source of truth for budget lines, shared by PMIX and WBR (both read this same
// app_settings row). Each line has a FIXED id (lowercase slug, minted once, never changed or
// reused) and a display name. Budget amounts are stored under the id, so a rename (change `name`
// only) never loses amounts. Seeded once from BUDGET_LINES.
//
// `category` is OPTIONAL and OWNED BY WBR — PMIX does not write it (PMIX groups by channel via
// dnChan, not category). If WBR adds a category to a line, PMIX reads it for the editor grid;
// otherwise the editor falls back to LOCAL_LINE_CATEGORY (display-only).
export type BudgetLineDef = { id: string; name: string; category?: string };

const BUDGET_LINES_SEED: BudgetLineDef[] = BUDGET_LINES.map((l) => ({ id: l.id, name: l.line }));

// Read the live line list; falls back to the in-memory seed if the row hasn't been created yet
// (no DB write — safe for the dashboard/read paths).
export async function getBudgetLines(): Promise<BudgetLineDef[]> {
  const stored = await getKey<BudgetLineDef[]>("budget_lines", []);
  return Array.isArray(stored) && stored.length ? stored : BUDGET_LINES_SEED;
}

// Create the line-list row from the seed if it doesn't exist yet (idempotent upsert). Call this
// from write/admin paths so the DB holds the canonical list that WBR also reads.
export async function ensureBudgetLines(): Promise<BudgetLineDef[]> {
  const stored = await getKey<BudgetLineDef[]>("budget_lines", []);
  if (Array.isArray(stored) && stored.length) return stored;
  await setKey("budget_lines", BUDGET_LINES_SEED);
  return BUDGET_LINES_SEED;
}

// ── Budget ───────────────────────────────────────────────────────────────────
// One shared record. Typed per line (keyed by line id); PMIX sums lines → channel; weekly is
// derived on the dashboard. Fiscal and Monthly are independent; each has its own year set.
//   fiscal/monthly -> year -> colKey(P01..P12 | 01..12) -> location -> lineId -> amount
export type BudgetLineMap = Record<string, number>;
export type BudgetLocMap = Record<string, BudgetLineMap>;
export type BudgetColMap = Record<string, BudgetLocMap>;
export type BudgetYearMap = Record<string, BudgetColMap>;
export type BudgetConfig = { fiscal: BudgetYearMap; monthly: BudgetYearMap };

export async function getBudget(): Promise<BudgetConfig> {
  const b = await getKey<Partial<BudgetConfig>>("budget", {});
  return { fiscal: b.fiscal ?? {}, monthly: b.monthly ?? {} };
}

// Replace one (mode, year) slice with a validated copy. Other modes/years untouched.
// Only known locations/lines and positive amounts (rounded to cents) are kept.
export async function setBudgetSlice(mode: "fiscal" | "monthly", year: string, cols: BudgetColMap): Promise<void> {
  if (mode !== "fiscal" && mode !== "monthly") throw new Error("Bad budget mode.");
  if (!/^\d{4}$/.test(year)) throw new Error("Bad budget year.");
  // Validate line keys against the live line-list IDs (not names). ensureBudgetLines() also
  // creates the shared list row on first save if it doesn't exist yet.
  const idSet = new Set((await ensureBudgetLines()).map((l) => l.id));
  const clean: BudgetColMap = {};
  for (const [col, locs] of Object.entries(cols ?? {})) {
    const lc: BudgetLocMap = {};
    for (const [loc, lines] of Object.entries(locs ?? {})) {
      if (!(LOCATIONS as readonly string[]).includes(loc)) continue;
      const lm: BudgetLineMap = {};
      for (const [lineId, amt] of Object.entries(lines ?? {})) {
        if (!idSet.has(lineId)) continue;
        const n = Math.round(Number(amt) * 100) / 100;
        if (Number.isFinite(n) && n > 0) lm[lineId] = n;
      }
      if (Object.keys(lm).length) lc[loc] = lm;
    }
    if (Object.keys(lc).length) clean[col] = lc;
  }
  const cur = await getBudget();
  const nextMode: BudgetYearMap = { ...cur[mode], [year]: clean };
  await setKey("budget", { ...cur, [mode]: nextMode });
}
