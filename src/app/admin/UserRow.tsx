"use client";

import { useActionState, useState } from "react";
import { updateUserAction, deleteUserAction, resetPasswordAction, type ActionState } from "./actions";
import { ROLE_LABELS, isLocationScoped, type Role } from "@/lib/roles";

type U = { id: string; name: string; email: string; role: Role; locations: string[] };
const ROLE_COLOR: Record<string, string> = {
  admin: "#9f7cef", super_admin: "#2563eb", corporate_admin: "#0891b2", franchise_manager: "#10b981", general_manager: "#f59e0b",
};

export default function UserRow({
  user,
  you,
  canEdit,
  canDelete,
  canResetPw,
  password,
  roles,
  locations,
}: {
  user: U;
  you: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canResetPw: boolean;
  // undefined = viewer can't see secrets (never shown); null = can, but no stored copy yet; string = the password
  password?: string | null;
  roles: Role[];
  locations: readonly string[];
}) {
  const [editing, setEditing] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const options = roles.includes(user.role) ? roles : [user.role, ...roles];
  const [role, setRole] = useState<Role>(user.role);

  const [state, action, pending] = useActionState<ActionState, FormData>(updateUserAction, undefined);
  const [pwState, pwAction, pwPending] = useActionState<ActionState, FormData>(resetPasswordAction, undefined);

  if (pwOpen) {
    return (
      <tr style={{ borderTop: "1px solid var(--ln)", background: "var(--bg)" }}>
        <td colSpan={5} style={{ padding: 13 }}>
          <form action={pwAction} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <input type="hidden" name="id" value={user.id} />
            <Field label={`New password · ${user.email}`}>
              <input name="password" type="text" placeholder="new password" autoComplete="new-password" style={{ ...inp, minWidth: 220 }} />
            </Field>
            <button type="submit" disabled={pwPending} style={{ ...editBtn, marginLeft: 0, background: "var(--ac)", color: "#fff", border: "none", opacity: pwPending ? 0.7 : 1 }}>{pwPending ? "Saving…" : "Set password"}</button>
            <button type="button" onClick={() => setPwOpen(false)} style={{ ...editBtn, marginLeft: 0 }}>Cancel</button>
            {pwState?.error && <span style={{ color: "#ef4444", fontSize: 13 }}>{pwState.error}</span>}
            {pwState?.ok && <span style={{ color: "#10b981", fontSize: 13 }}>{pwState.ok}</span>}
          </form>
        </td>
      </tr>
    );
  }

  if (!editing) {
    return (
      <tr style={{ borderTop: "1px solid var(--ln)", verticalAlign: "middle" }}>
        <td style={td}><b>{user.name}</b>{you && <span style={{ color: "var(--mu)", fontWeight: 400 }}> · you</span>}</td>
        <td style={td}>{user.email}</td>
        <td style={td}><span style={badge(user.role)}>{ROLE_LABELS[user.role] ?? user.role}</span></td>
        <td style={td}>
          {!isLocationScoped(user.role) ? <span style={{ color: "var(--mu)" }}>All locations</span>
            : <span style={{ fontSize: 13 }}>{user.locations.length ? user.locations.join(", ") : <i style={{ color: "var(--mu)" }}>none</i>}</span>}
        </td>
        <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>
          {password !== undefined && (revealed
            ? <>
                <code style={pwChip}>{password ?? "— reset to capture"}</code>
                <button onClick={() => setRevealed(false)} style={editBtn}>Hide</button>
              </>
            : <button onClick={() => setRevealed(true)} style={editBtn}>Show pw</button>
          )}
          {canEdit && <button onClick={() => setEditing(true)} style={editBtn}>Edit</button>}
          {canResetPw && <button onClick={() => setPwOpen(true)} style={editBtn}>Password</button>}
          {canDelete ? (
            <form action={deleteUserAction} style={{ display: "inline" }}>
              <input type="hidden" name="id" value={user.id} />
              <button style={delBtn}>Delete</button>
            </form>
          ) : (!canEdit && !canResetPw && <span style={{ color: "var(--mu)", fontSize: 12 }}>—</span>)}
        </td>
      </tr>
    );
  }

  return (
    <tr style={{ borderTop: "1px solid var(--ln)", background: "var(--bg)" }}>
      <td colSpan={5} style={{ padding: 13 }}>
        <form action={action} style={{ display: "grid", gap: 11 }}>
          <input type="hidden" name="id" value={user.id} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 190px 1fr", gap: 10 }}>
            <Field label="Name"><input name="name" defaultValue={user.name} style={inp} /></Field>
            <Field label="Email"><input name="email" type="email" defaultValue={user.email} style={inp} /></Field>
            <Field label="Role">
              <select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} style={inp}>
                {options.map((r) => <option key={r} value={r}>{ROLE_LABELS[r] ?? r}</option>)}
              </select>
            </Field>
            <Field label="New password (blank = keep)"><input name="password" type="text" placeholder="unchanged" style={inp} /></Field>
          </div>
          {isLocationScoped(role) && (
            <Field label="Locations this manager can view">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {locations.map((l) => (
                  <label key={l} style={chk}>
                    <input type="checkbox" name="locations" value={l} defaultChecked={user.locations.includes(l)} /> {l}
                  </label>
                ))}
              </div>
            </Field>
          )}
          {state?.error && <p style={{ color: "#ef4444", fontSize: 13, margin: 0 }}>{state.error}</p>}
          {state?.ok && <p style={{ color: "#10b981", fontSize: 13, margin: 0 }}>{state.ok}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={pending} style={{ ...editBtn, background: "var(--ac)", color: "#fff", border: "none", opacity: pending ? 0.7 : 1 }}>{pending ? "Saving…" : "Save changes"}</button>
            <button type="button" onClick={() => setEditing(false)} style={editBtn}>Cancel</button>
          </div>
        </form>
      </td>
    </tr>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label style={lbl}>{label}</label>{children}</div>;
}
const badge = (r: string): React.CSSProperties => ({ fontSize: 11.5, fontWeight: 700, color: ROLE_COLOR[r], background: (ROLE_COLOR[r] ?? "#888") + "22", padding: "3px 9px", borderRadius: 999, whiteSpace: "nowrap" });
const td: React.CSSProperties = { padding: "9px 10px" };
const lbl: React.CSSProperties = { display: "block", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--mu)", marginBottom: 5 };
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 14, color: "var(--ink)", background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 7, outline: "none", fontFamily: "var(--font-inter)" };
const chk: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--ink)", background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 6, padding: "5px 9px", cursor: "pointer" };
const editBtn: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "var(--ink)", background: "transparent", border: "1px solid var(--ln)", borderRadius: 6, padding: "5px 11px", cursor: "pointer", marginLeft: 6 };
const delBtn: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "#ef4444", background: "transparent", border: "1px solid #ef444455", borderRadius: 6, padding: "5px 11px", cursor: "pointer", marginLeft: 6 };
const pwChip: React.CSSProperties = { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 6, padding: "3px 8px", marginRight: 6, userSelect: "all" };
