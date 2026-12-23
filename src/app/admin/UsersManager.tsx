"use client";

import { Fragment, useState } from "react";
import {
  saveUserAction, saveUsersBatchAction, deleteUserResultAction, createUserResultAction, resetPasswordResultAction,
  type RowUser, type UserPatch, type SaveResult,
} from "./actions";
import { ROLE_LABELS, isLocationScoped, type Role } from "@/lib/roles";

// A row carries the viewer-specific permission flags plus (optionally) the admin-viewable password.
// undefined password = viewer can't see secrets; null = can, but no stored copy; string = the password.
type Row = RowUser & { password?: string | null };
type Draft = { name: string; email: string; role: Role; password: string; locations: string[] };

const ROLE_COLOR: Record<string, string> = {
  admin: "#9f7cef", super_admin: "#2563eb", corporate_admin: "#0891b2", franchise_manager: "#10b981", general_manager: "#f59e0b",
};
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export default function UsersManager({
  rows, roles, locations, canResetPw,
}: {
  rows: Row[];
  roles: Role[];
  locations: readonly string[];
  canResetPw: boolean;
}) {
  const [users, setUsers] = useState<Row[]>(rows);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [pwOpen, setPwOpen] = useState<Record<string, boolean>>({});
  const [pwVal, setPwVal] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<Record<string, { error?: string; ok?: string }>>({});
  const [savingAll, setSavingAll] = useState(false);

  const dirty = (u: Row): boolean => {
    const d = drafts[u.id];
    if (!d) return false;
    return d.name !== u.name || d.email !== u.email || d.role !== u.role || d.password.length > 0 || !sameSet(d.locations, u.locations);
  };
  const dirtyUsers = users.filter(dirty);

  function startEdit(u: Row) {
    setDrafts((d) => ({ ...d, [u.id]: { name: u.name, email: u.email, role: u.role, password: "", locations: [...u.locations] } }));
    setOpen((o) => ({ ...o, [u.id]: true }));
    setMsg((m) => ({ ...m, [u.id]: {} }));
  }
  function cancelEdit(id: string) {
    setDrafts((d) => { const n = { ...d }; delete n[id]; return n; });
    setOpen((o) => ({ ...o, [id]: false }));
    setMsg((m) => ({ ...m, [id]: {} }));
  }
  function patchDraft(id: string, patch: Partial<Draft>) {
    setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  }
  function toggleLoc(id: string, loc: string) {
    setDrafts((d) => {
      const cur = d[id];
      const has = cur.locations.includes(loc);
      return { ...d, [id]: { ...cur, locations: has ? cur.locations.filter((l) => l !== loc) : [...cur.locations, loc] } };
    });
  }

  function applyResult(r: SaveResult) {
    if (r.ok) {
      setUsers((list) => list.map((u) => (u.id === r.id ? { ...u, ...r.user, password: r.password !== undefined ? r.password : u.password } : u)));
      setDrafts((d) => { const n = { ...d }; delete n[r.id]; return n; });
      setOpen((o) => ({ ...o, [r.id]: false }));
      setMsg((m) => ({ ...m, [r.id]: { ok: "Saved." } }));
    } else {
      setMsg((m) => ({ ...m, [r.id]: { error: r.error } }));
    }
  }

  const draftToPatch = (id: string): UserPatch => {
    const d = drafts[id];
    return { id, name: d.name, email: d.email, role: d.role, password: d.password || undefined, locations: d.locations };
  };

  async function saveRow(id: string) {
    if (!drafts[id]) return;
    setBusy((b) => ({ ...b, [id]: true }));
    const r = await saveUserAction(draftToPatch(id));
    applyResult(r);
    setBusy((b) => ({ ...b, [id]: false }));
  }

  async function saveAll() {
    const patches = dirtyUsers.map((u) => draftToPatch(u.id));
    if (!patches.length) return;
    setSavingAll(true);
    const results = await saveUsersBatchAction(patches);
    results.forEach(applyResult);
    setSavingAll(false);
  }

  async function del(id: string) {
    if (typeof window !== "undefined" && !window.confirm("Delete this user? This can't be undone.")) return;
    setBusy((b) => ({ ...b, [id]: true }));
    const r = await deleteUserResultAction(id);
    if (r.ok) setUsers((list) => list.filter((u) => u.id !== id));
    else setMsg((m) => ({ ...m, [id]: { error: r.error ?? "Could not delete." } }));
    setBusy((b) => ({ ...b, [id]: false }));
  }

  async function resetPw(id: string) {
    const password = pwVal[id] ?? "";
    setBusy((b) => ({ ...b, [id]: true }));
    const r = await resetPasswordResultAction(id, password);
    if (r.ok) {
      setUsers((list) => list.map((u) => (u.id === id ? { ...u, password: r.password ?? u.password } : u)));
      setPwOpen((p) => ({ ...p, [id]: false }));
      setPwVal((v) => ({ ...v, [id]: "" }));
      setMsg((m) => ({ ...m, [id]: { ok: "Password updated." } }));
    } else setMsg((m) => ({ ...m, [id]: { error: r.error ?? "Could not update the password." } }));
    setBusy((b) => ({ ...b, [id]: false }));
  }

  // ── add user ──
  const defaultAddRole = (roles.find(isLocationScoped) ?? roles[0] ?? "franchise_manager") as Role;
  const [add, setAdd] = useState<Draft>({ name: "", email: "", role: defaultAddRole, password: "", locations: [] });
  const [addMsg, setAddMsg] = useState<{ error?: string; ok?: string }>({});
  const [adding, setAdding] = useState(false);
  async function addUser() {
    setAdding(true); setAddMsg({});
    const r = await createUserResultAction({ name: add.name, email: add.email, role: add.role, password: add.password, locations: add.locations });
    if (r.ok) {
      setUsers((list) => [{ ...r.user, password: r.password }, ...list]);
      setAddMsg({ ok: `${r.user.email} added.${r.emailed ? " Login details emailed." : ""}` });
      setAdd({ name: "", email: "", role: add.role, password: "", locations: [] });
    } else setAddMsg({ error: r.error });
    setAdding(false);
  }

  const roleOptions = (current: Role) => (roles.includes(current) ? roles : [current, ...roles]);

  return (
    <>
      {dirtyUsers.length > 0 && (
        <div style={bar}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {dirtyUsers.length} unsaved change{dirtyUsers.length > 1 ? "s" : ""}
          </span>
          <span style={{ fontSize: 12.5, color: "var(--mu)" }}>Save each row, or commit them all at once →</span>
          <button onClick={saveAll} disabled={savingAll} style={{ ...primaryBtn, marginLeft: "auto", opacity: savingAll ? 0.7 : 1 }}>
            {savingAll ? "Saving…" : `Save all changes (${dirtyUsers.length})`}
          </button>
        </div>
      )}

      <section style={card}>
        <h3 style={h3}>Users</h3>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--mu)", fontSize: 12, textTransform: "uppercase", letterSpacing: ".04em" }}>
                <th style={th}>Name</th><th style={th}>Email</th><th style={th}>Role</th><th style={th}>Locations</th><th style={{ ...th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const editing = open[u.id];
                const d = drafts[u.id];
                const m = msg[u.id];
                const isDirty = dirty(u);
                return (
                  <Fragment key={u.id}>
                    <tr style={{ borderTop: "1px solid var(--ln)", verticalAlign: "middle", background: isDirty ? "color-mix(in srgb, var(--ac) 6%, transparent)" : undefined }}>
                      <td style={td}>
                        <b>{u.name}</b>{u.you && <span style={{ color: "var(--mu)", fontWeight: 400 }}> · you</span>}
                        {isDirty && <span style={unsavedDot}>● unsaved</span>}
                      </td>
                      <td style={td}>{u.email}</td>
                      <td style={td}><span style={badge(u.role)}>{ROLE_LABELS[u.role] ?? u.role}</span></td>
                      <td style={td}>
                        {!isLocationScoped(u.role) ? <span style={{ color: "var(--mu)" }}>All locations</span>
                          : <span style={{ fontSize: 13 }}>{u.locations.length ? u.locations.join(", ") : <i style={{ color: "var(--mu)" }}>none</i>}</span>}
                      </td>
                      <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>
                        {u.password !== undefined && (revealed[u.id]
                          ? <>
                              <code style={pwChip}>{u.password ?? "— reset to capture"}</code>
                              <button onClick={() => setRevealed((r) => ({ ...r, [u.id]: false }))} style={editBtn}>Hide</button>
                            </>
                          : <button onClick={() => setRevealed((r) => ({ ...r, [u.id]: true }))} style={editBtn}>Show pw</button>
                        )}
                        {u.canEdit && !editing && <button onClick={() => startEdit(u)} style={editBtn}>Edit</button>}
                        {canResetPw && <button onClick={() => setPwOpen((p) => ({ ...p, [u.id]: !p[u.id] }))} style={editBtn}>Password</button>}
                        {u.canDelete ? (
                          <button onClick={() => del(u.id)} disabled={busy[u.id]} style={delBtn}>Delete</button>
                        ) : (!u.canEdit && !canResetPw && <span style={{ color: "var(--mu)", fontSize: 12 }}>—</span>)}
                      </td>
                    </tr>

                    {pwOpen[u.id] && (
                      <tr style={{ background: "var(--bg)" }}>
                        <td colSpan={5} style={{ padding: 13 }}>
                          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                            <Field label={`New password · ${u.email}`}>
                              <input value={pwVal[u.id] ?? ""} onChange={(e) => setPwVal((v) => ({ ...v, [u.id]: e.target.value }))}
                                type="text" placeholder="new password" autoComplete="new-password" style={{ ...inp, minWidth: 220 }} />
                            </Field>
                            <button onClick={() => resetPw(u.id)} disabled={busy[u.id]} style={{ ...primaryBtn, marginLeft: 0, opacity: busy[u.id] ? 0.7 : 1 }}>{busy[u.id] ? "Saving…" : "Set password"}</button>
                            <button onClick={() => setPwOpen((p) => ({ ...p, [u.id]: false }))} style={{ ...editBtn, marginLeft: 0 }}>Cancel</button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {editing && d && (
                      <tr style={{ background: "var(--bg)" }}>
                        <td colSpan={5} style={{ padding: 13 }}>
                          <div style={{ display: "grid", gap: 11 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 190px 1fr", gap: 10 }}>
                              <Field label="Name"><input value={d.name} onChange={(e) => patchDraft(u.id, { name: e.target.value })} style={inp} /></Field>
                              <Field label="Email"><input value={d.email} onChange={(e) => patchDraft(u.id, { email: e.target.value })} type="email" style={inp} /></Field>
                              <Field label="Role">
                                <select value={d.role} onChange={(e) => patchDraft(u.id, { role: e.target.value as Role })} style={inp}>
                                  {roleOptions(u.role).map((r) => <option key={r} value={r}>{ROLE_LABELS[r] ?? r}</option>)}
                                </select>
                              </Field>
                              <Field label="New password (blank = keep)"><input value={d.password} onChange={(e) => patchDraft(u.id, { password: e.target.value })} type="text" placeholder="unchanged" style={inp} /></Field>
                            </div>
                            {isLocationScoped(d.role) && (
                              <Field label="Locations this manager can view">
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                  {locations.map((l) => (
                                    <label key={l} style={chk}>
                                      <input type="checkbox" checked={d.locations.includes(l)} onChange={() => toggleLoc(u.id, l)} /> {l}
                                    </label>
                                  ))}
                                </div>
                              </Field>
                            )}
                            {m?.error && <p style={{ color: "#ef4444", fontSize: 13, margin: 0 }}>{m.error}</p>}
                            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                              <button onClick={() => saveRow(u.id)} disabled={busy[u.id] || savingAll} style={{ ...primaryBtn, opacity: busy[u.id] ? 0.7 : 1 }}>{busy[u.id] ? "Saving…" : "Save changes"}</button>
                              <button onClick={() => cancelEdit(u.id)} style={editBtn}>Cancel</button>
                              {isDirty && <span style={{ fontSize: 12, color: "var(--mu)" }}>— or use “Save all” above to commit this with others</span>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}

                    {!editing && m?.ok && (
                      <tr><td colSpan={5} style={{ padding: "0 10px 8px" }}><span style={{ color: "#10b981", fontSize: 12.5 }}>{m.ok}</span></td></tr>
                    )}
                    {!editing && m?.error && (
                      <tr><td colSpan={5} style={{ padding: "0 10px 8px" }}><span style={{ color: "#ef4444", fontSize: 12.5 }}>{m.error}</span></td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {roles.length > 0 && (
        <section style={{ ...card, marginTop: 14 }}>
          <h3 style={h3}>Add a user</h3>
          <div style={{ display: "grid", gap: 11 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 190px 1fr", gap: 10 }}>
              <Field label="Name"><input value={add.name} onChange={(e) => setAdd((a) => ({ ...a, name: e.target.value }))} placeholder="Jane Doe" style={inp} /></Field>
              <Field label="Email"><input value={add.email} onChange={(e) => setAdd((a) => ({ ...a, email: e.target.value }))} type="email" placeholder="jane@example.com" style={inp} /></Field>
              <Field label="Role">
                <select value={add.role} onChange={(e) => setAdd((a) => ({ ...a, role: e.target.value as Role }))} style={inp}>
                  {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r] ?? r}</option>)}
                </select>
              </Field>
              <Field label="Password"><input value={add.password} onChange={(e) => setAdd((a) => ({ ...a, password: e.target.value }))} type="text" placeholder="min 4 characters" style={inp} /></Field>
            </div>
            {isLocationScoped(add.role) && (
              <Field label="Locations this manager can view">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {locations.map((l) => (
                    <label key={l} style={chk}>
                      <input type="checkbox" checked={add.locations.includes(l)}
                        onChange={() => setAdd((a) => ({ ...a, locations: a.locations.includes(l) ? a.locations.filter((x) => x !== l) : [...a.locations, l] }))} /> {l}
                    </label>
                  ))}
                </div>
              </Field>
            )}
            {addMsg.error && <p style={{ color: "#ef4444", fontSize: 13, margin: 0 }}>{addMsg.error}</p>}
            {addMsg.ok && <p style={{ color: "#10b981", fontSize: 13, margin: 0 }}>{addMsg.ok}</p>}
            <div><button onClick={addUser} disabled={adding} style={{ ...primaryBtn, opacity: adding ? 0.7 : 1 }}>{adding ? "Adding…" : "Add user"}</button></div>
          </div>
        </section>
      )}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label style={lbl}>{label}</label>{children}</div>;
}

const card: React.CSSProperties = { background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 10, padding: 15 };
const h3: React.CSSProperties = { fontSize: 15.5, fontWeight: 700, margin: "0 0 10px" };
const bar: React.CSSProperties = { position: "sticky", top: 0, zIndex: 5, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "var(--sf)", border: "1px solid var(--ac)", borderRadius: 10, padding: "10px 14px", marginBottom: 12, boxShadow: "0 2px 10px rgba(0,0,0,.06)" };
const badge = (r: string): React.CSSProperties => ({ fontSize: 11.5, fontWeight: 700, color: ROLE_COLOR[r], background: (ROLE_COLOR[r] ?? "#888") + "22", padding: "3px 9px", borderRadius: 999, whiteSpace: "nowrap" });
const unsavedDot: React.CSSProperties = { marginLeft: 8, fontSize: 11, fontWeight: 700, color: "var(--ac)" };
const td: React.CSSProperties = { padding: "9px 10px" };
const th: React.CSSProperties = { padding: "0 10px 7px" };
const lbl: React.CSSProperties = { display: "block", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--mu)", marginBottom: 5 };
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 14, color: "var(--ink)", background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 7, outline: "none", fontFamily: "var(--font-inter)" };
const chk: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--ink)", background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 6, padding: "5px 9px", cursor: "pointer" };
const editBtn: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "var(--ink)", background: "transparent", border: "1px solid var(--ln)", borderRadius: 6, padding: "5px 11px", cursor: "pointer", marginLeft: 6 };
const primaryBtn: React.CSSProperties = { fontSize: 12.5, fontWeight: 700, color: "#fff", background: "var(--ac)", border: "none", borderRadius: 6, padding: "7px 14px", cursor: "pointer" };
const delBtn: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "#ef4444", background: "transparent", border: "1px solid #ef444455", borderRadius: 6, padding: "5px 11px", cursor: "pointer", marginLeft: 6 };
const pwChip: React.CSSProperties = { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 6, padding: "3px 8px", marginRight: 6, userSelect: "all" };
