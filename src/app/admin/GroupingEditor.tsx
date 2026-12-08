"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "./actions";

type Entry = { a: string }; // a = channel / category
type Section = { key: string; label: string; values: string[] };
type Init = Record<string, Record<string, Entry>>; // sectionKey -> value -> entry

export default function GroupingEditor({
  title,
  note,
  sections,
  initial,
  aLabel,
  suggestions,
  action,
}: {
  title: string;
  note: string;
  sections: Section[];
  initial: Init;
  aLabel: string;
  suggestions: string[];
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const [state, setState] = useState<Init>(initial);
  const [custom, setCustom] = useState<Record<string, boolean>>({}); // rows switched to free-text entry
  const [res, formAction, pending] = useActionState(action, undefined);
  const aListId = `sug-a-${title.replace(/\s+/g, "")}`;

  const set = (sk: string, v: string, val: string) =>
    setState((s) => ({ ...s, [sk]: { ...s[sk], [v]: { a: val } } }));
  const ckey = (sk: string, v: string) => `${sk}||${v}`;

  // Unsaved-change tracking: compare the working state against a baseline that
  // resets to the saved values after each successful save.
  // Unsaved-change baseline. After a successful save the just-submitted state becomes the new
  // baseline, via adjust-state-during-render (React's supported pattern — no effect needed).
  const [baseline, setBaseline] = useState<Init>(initial);
  const [seenRes, setSeenRes] = useState(res);
  if (res !== seenRes) { setSeenRes(res); if (res?.ok) setBaseline(state); }
  const aOf = (b: Init, sk: string, v: string) => (b[sk]?.[v]?.a ?? "");
  const secChanged = (sec: Section) => sec.values.filter((v) => aOf(state, sec.key, v) !== aOf(baseline, sec.key, v)).length;
  const totalChanged = sections.reduce((n, sec) => n + secChanged(sec), 0);
  const dirty = totalChanged > 0;

  // Suggestions = the built-in presets + every custom name already entered anywhere
  // in this editor, so a value you invent on one row becomes reusable on every row.
  const aSuggest = (() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (x: string) => { const t = (x ?? "").trim(); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); } };
    suggestions.forEach(add);
    Object.values(state).forEach((rows) => Object.values(rows).forEach((e) => add(e.a)));
    return out;
  })();

  return (
    <form action={formAction} style={card}>
      <h3 style={h3}>{title}</h3>
      <p style={{ fontSize: 12, color: "var(--mu)", margin: "0 0 6px" }}>{note}</p>
      <p style={{ fontSize: 11.5, color: "var(--mu)", margin: "0 0 14px", fontStyle: "italic" }}>
        Pick a suggestion <b>or type your own</b> — any new name you create here becomes a reusable option on every row below.
      </p>
      <input type="hidden" name="data" value={JSON.stringify(state)} />
      <datalist id={aListId}>{aSuggest.map((s) => <option key={s} value={s} />)}</datalist>

      {sections.map((sec) => { const nch = secChanged(sec); return (
        <div key={sec.key} style={{ marginBottom: 18, ...(nch ? { borderLeft: "3px solid var(--ac)", paddingLeft: 11, marginLeft: -14 } : {}) }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: nch ? "var(--ac)" : "var(--mu)", margin: "0 0 8px", display: "flex", alignItems: "center", gap: 8 }}>
            {sec.label}{nch > 0 && <span style={unsavedChip}>● {nch} unsaved</span>}
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--mu)", fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".03em" }}>
                  <th style={th}>Toast value</th><th style={th}>{aLabel}</th>
                </tr>
              </thead>
              <tbody>
                {sec.values.map((v) => {
                  const e = state[sec.key]?.[v] ?? { a: "" };
                  const key = ckey(sec.key, v);
                  const isCustom = custom[key];
                  return (
                    <tr key={v} style={{ borderTop: "1px solid var(--ln)" }}>
                      <td style={{ ...td, maxWidth: 360, wordBreak: "break-word" }}>{v}</td>
                      <td style={td}>
                        {isCustom ? (
                          <div style={{ display: "flex", gap: 6 }}>
                            <input list={aListId} autoFocus value={e.a} onChange={(ev) => set(sec.key, v, ev.target.value)} placeholder="type a name…" style={inp} />
                            <button type="button" title="Back to the list" onClick={() => setCustom((c) => ({ ...c, [key]: false }))} style={miniBtn}>▾</button>
                          </div>
                        ) : (
                          <select value={e.a} onChange={(ev) => { const val = ev.target.value; if (val === "__custom__") setCustom((c) => ({ ...c, [key]: true })); else set(sec.key, v, val); }} style={inp}>
                            <option value="">— use default —</option>
                            {aSuggest.map((s) => <option key={s} value={s}>{s}</option>)}
                            <option value="__custom__">＋ Custom…</option>
                          </select>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {sec.values.length === 0 && <tr><td colSpan={2} style={{ ...td, color: "var(--mu)" }}>No values.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ); })}

      {res?.error && <p style={{ color: "#ef4444", fontSize: 12.5, margin: "0 0 10px" }}>{res.error}</p>}
      {res?.ok && <p style={{ color: "#10b981", fontSize: 12.5, margin: "0 0 10px" }}>{res.ok}</p>}
      <div style={{ position: "sticky", bottom: 0, zIndex: 2, display: "flex", alignItems: "center", gap: 12, marginTop: 10, padding: "12px 0 4px", background: "var(--sf)", borderTop: `1px solid ${dirty ? "var(--ac)" : "var(--ln)"}` }}>
        <button type="submit" disabled={pending || !dirty} style={{ ...saveBtn, opacity: pending || !dirty ? 0.5 : 1, cursor: pending || !dirty ? "default" : "pointer" }}>{pending ? "Saving…" : "Save changes"}</button>
        <span style={{ fontSize: 12, fontWeight: 600, color: dirty ? "var(--ac)" : "var(--mu)" }}>{dirty ? `${totalChanged} unsaved ${totalChanged === 1 ? "change" : "changes"}` : "No unsaved changes"}</span>
      </div>
    </form>
  );
}

const card: React.CSSProperties = { background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 20 };
const h3: React.CSSProperties = { fontSize: 14, fontWeight: 700, margin: "0 0 6px" };
const th: React.CSSProperties = { padding: "0 10px 8px" };
const td: React.CSSProperties = { padding: "7px 10px" };
const inp: React.CSSProperties = { width: "100%", minWidth: 120, boxSizing: "border-box", padding: "6px 9px", fontSize: 12.5, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 6, outline: "none", fontFamily: "var(--font-inter)" };
const saveBtn: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#fff", background: "var(--ac)", border: "none", borderRadius: 7, padding: "8px 16px", cursor: "pointer" };
const miniBtn: React.CSSProperties = { flex: "0 0 auto", width: 30, fontSize: 12, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 6, cursor: "pointer" };
const unsavedChip: React.CSSProperties = { fontSize: 10, fontWeight: 700, color: "var(--ac)", border: "1px solid var(--ac)", borderRadius: 999, padding: "1px 7px", textTransform: "none", letterSpacing: 0 };
