"use client";

import { Fragment, useActionState, useState } from "react";
import type { ActionState } from "./actions";
import type { BudgetConfig, BudgetLineDef } from "@/lib/settings";
import {
  FISCAL_YEARS, CALENDAR_YEARS,
  FISCAL_PERIODS, MONTHS, colLabel, LOCAL_LINE_CATEGORY,
} from "@/lib/budgetConfig";

type Mode = "fiscal" | "monthly";
type Cell = Record<string, Record<string, Record<string, string | number>>>; // col -> loc -> line -> amount
type Work = { fiscal: Record<string, Cell>; monthly: Record<string, Cell> }; // mode -> year -> cells

export default function BudgetEditor({
  budget, lines, locations, action,
}: {
  budget: BudgetConfig;
  lines: BudgetLineDef[];
  locations: string[];
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  // Each cell is keyed by line.id (the fixed slug); the owner sees line.name. Category is owned by
  // WBR: use the line's category if WBR supplied one, else a local display-only fallback. Lines
  // auto-added from a new/unmapped Toast dining option have neither, so they group at the bottom
  // under a clear header until WBR maps them.
  const catOf = (l: BudgetLineDef) => l.category ?? LOCAL_LINE_CATEGORY[l.id] ?? "New from Toast — map in WBR";
  const categories = [...new Set(lines.map(catOf))];
  const [res, formAction, pending] = useActionState(action, undefined);
  const [mode, setMode] = useState<Mode>("fiscal");
  const [year, setYear] = useState<string>("2026");
  const [col, setCol] = useState<string>("P01");
  const [work, setWork] = useState<Work>(() => JSON.parse(JSON.stringify({ fiscal: budget.fiscal ?? {}, monthly: budget.monthly ?? {} })));

  const years = mode === "fiscal" ? FISCAL_YEARS : CALENDAR_YEARS;
  const cols = mode === "fiscal" ? FISCAL_PERIODS : MONTHS;

  const switchMode = (m: Mode) => { setMode(m); setCol(m === "fiscal" ? "P01" : "01"); };

  const slice = (): Cell => work[mode]?.[year] ?? {};
  const amt = (c: string, loc: string, line: string): string => {
    const v = work[mode]?.[year]?.[c]?.[loc]?.[line];
    return v == null ? "" : String(v);
  };
  const setAmt = (loc: string, line: string, val: string) =>
    setWork((w) => {
      const n: Work = { ...w, [mode]: { ...(w[mode] ?? {}) } };
      const yr = { ...(n[mode][year] ?? {}) }; n[mode][year] = yr;
      const cc = { ...(yr[col] ?? {}) }; yr[col] = cc;
      const lc = { ...(cc[loc] ?? {}) }; cc[loc] = lc;
      if (val.trim() === "") delete lc[line]; else lc[line] = val;
      return n;
    });

  const colHasData = (c: string): boolean => {
    const cc = work[mode]?.[year]?.[c]; if (!cc) return false;
    return Object.values(cc).some((lm) => Object.values(lm).some((v) => Number(v) > 0));
  };
  const locColTotal = (loc: string): number =>
    lines.reduce((s, l) => s + (Number(work[mode]?.[year]?.[col]?.[loc]?.[l.id]) || 0), 0);
  const grandTotal = (): number => locations.reduce((s, l) => s + locColTotal(l), 0);

  const copyToAll = () => setWork((w) => {
    const cur = JSON.parse(JSON.stringify(w[mode]?.[year]?.[col] ?? {}));
    const n: Work = { ...w, [mode]: { ...(w[mode] ?? {}) } };
    const yr = { ...(n[mode][year] ?? {}) }; n[mode][year] = yr;
    for (const c of cols) yr[c] = JSON.parse(JSON.stringify(cur));
    return n;
  });

  const downloadTemplate = () => {
    const head = ["Location", "Category", "Line", ...cols.map((c) => colLabel(mode, c))];
    const rows = [head.join(",")];
    for (const loc of locations) for (const l of lines) {
      const cells = cols.map((c) => { const v = work[mode]?.[year]?.[c]?.[loc]?.[l.id]; return v == null ? "" : String(v); });
      rows.push([loc, catOf(l), l.name, ...cells].map((x) => /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x).join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `gyro_budget_${mode}_${year}.csv`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  };

  const money = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });

  return (
    <form action={formAction} style={card}>
      <h3 style={h3}>Budget</h3>
      <p style={{ fontSize: 12, color: "var(--mu)", margin: "0 0 12px" }}>
        Net sales budget per line. PMIX sums lines into channels; the weekly figure is derived automatically (a period is split across its 4 or 5 weeks). Fiscal and Monthly are separate.
      </p>

      {/* mode + year + period selectors */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 12 }}>
        <div style={seg}>
          {(["fiscal", "monthly"] as Mode[]).map((m) => (
            <button type="button" key={m} onClick={() => switchMode(m)} style={{ ...segBtn, ...(mode === m ? segOn : {}) }}>{m === "fiscal" ? "Fiscal periods" : "Calendar months"}</button>
          ))}
        </div>
        <select value={year} onChange={(e) => setYear(e.target.value)} style={sel}>
          {years.map((y) => <option key={y} value={y}>{mode === "fiscal" ? "FY " + y : y}</option>)}
        </select>
        <span style={{ fontSize: 11.5, color: "var(--mu)" }}>Editing <b>{colLabel(mode, col)}</b></span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
        {cols.map((c) => (
          <button type="button" key={c} onClick={() => setCol(c)} style={{ ...colBtn, ...(col === c ? colOn : {}), ...(colHasData(c) && col !== c ? { borderColor: "var(--ac)" } : {}) }}>
            {colLabel(mode, c).replace("Period ", "P")}{colHasData(c) ? " ✓" : ""}
          </button>
        ))}
      </div>

      {/* grid: lines (rows) x locations (cols) for the selected period */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ color: "var(--mu)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".03em" }}>
              <th style={{ ...tdh, textAlign: "left", minWidth: 200 }}>Line</th>
              {locations.map((l) => <th key={l} style={{ ...tdh, minWidth: 92 }}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => {
              const catLines = lines.filter((l) => catOf(l) === cat);
              if (!catLines.length) return null;
              return (
                <Fragment key={cat}>
                  <tr><td colSpan={1 + locations.length} style={catRow}>{cat}</td></tr>
                  {catLines.map((l) => (
                    <tr key={l.id} style={{ borderTop: "1px solid var(--ln)" }}>
                      <td style={{ ...td, textAlign: "left" }}>{l.name}</td>
                      {locations.map((loc) => (
                        <td key={loc} style={td}>
                          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                            <span style={dollarSign}>$</span>
                            <input className="budin" type="number" min={0} step="0.01" inputMode="decimal" value={amt(col, loc, l.id)} onChange={(e) => setAmt(loc, l.id, e.target.value)} placeholder="–" style={{ ...inp, paddingLeft: 16 }} />
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: "2px solid var(--ln)", fontWeight: 700 }}>
              <td style={{ ...td, textAlign: "left" }}>Total · {colLabel(mode, col)}</td>
              {locations.map((loc) => <td key={loc} style={{ ...td, color: "var(--ink)" }}>{money(locColTotal(loc))}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>

      <div style={{ fontSize: 11.5, color: "var(--mu)", margin: "8px 2px 0" }}>Grand total this period: <b style={{ color: "var(--ink)" }}>{money(grandTotal())}</b> · blank = no budget</div>

      {/* hidden payload: the whole mode+year slice */}
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="data" value={JSON.stringify(slice())} />

      {res?.error && <p style={{ color: "#ef4444", fontSize: 12.5, margin: "12px 0 0" }}>{res.error}</p>}
      {res?.ok && <p style={{ color: "#10b981", fontSize: 12.5, margin: "12px 0 0" }}>{res.ok}</p>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
        <button type="submit" disabled={pending} style={{ ...saveBtn, opacity: pending ? 0.7 : 1 }}>{pending ? "Confirming…" : `Confirm budget (${mode === "fiscal" ? "FY " : ""}${year})`}</button>
        <button type="button" onClick={copyToAll} style={ghostBtn}>Copy {colLabel(mode, col)} → all periods</button>
        <button type="button" onClick={downloadTemplate} style={ghostBtn}>Download template (CSV)</button>
      </div>
    </form>
  );
}

const card: React.CSSProperties = { background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 20 };
const h3: React.CSSProperties = { fontSize: 14, fontWeight: 700, margin: "0 0 6px" };
const seg: React.CSSProperties = { display: "inline-flex", border: "1px solid var(--ln)", borderRadius: 8, overflow: "hidden" };
const segBtn: React.CSSProperties = { fontSize: 12, fontWeight: 600, padding: "7px 12px", background: "var(--bg)", color: "var(--ink)", border: "none", cursor: "pointer" };
const segOn: React.CSSProperties = { background: "var(--ac)", color: "#fff" };
const sel: React.CSSProperties = { fontSize: 12.5, padding: "7px 9px", color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 8 };
const colBtn: React.CSSProperties = { fontSize: 11.5, fontWeight: 600, padding: "5px 9px", background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--ln)", borderRadius: 7, cursor: "pointer" };
const colOn: React.CSSProperties = { background: "var(--ac)", color: "#fff", borderColor: "var(--ac)" };
const tdh: React.CSSProperties = { padding: "6px 8px", textAlign: "center", fontWeight: 700 };
const td: React.CSSProperties = { padding: "4px 8px", textAlign: "center" };
const catRow: React.CSSProperties = { padding: "6px 8px", fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--mu)", background: "var(--bg)" };
const inp: React.CSSProperties = { width: "100%", minWidth: 72, boxSizing: "border-box", padding: "5px 7px", fontSize: 12, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 6, outline: "none", textAlign: "right", fontFamily: "var(--font-inter)" };
const dollarSign: React.CSSProperties = { position: "absolute", left: 7, fontSize: 11, color: "var(--mu)", pointerEvents: "none" };
const saveBtn: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#fff", background: "var(--ac)", border: "none", borderRadius: 7, padding: "9px 16px", cursor: "pointer" };
const ghostBtn: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: "var(--ink)", background: "transparent", border: "1px solid var(--ln)", borderRadius: 7, padding: "9px 14px", cursor: "pointer" };
