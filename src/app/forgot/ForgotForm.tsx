"use client";

import { useActionState, useState } from "react";
import { requestPasswordReset, resetPasswordWithOtp, type ResetState } from "@/app/actions/auth";

export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [reqState, reqAction, reqPending] = useActionState<ResetState, FormData>(requestPasswordReset, undefined);
  const [resState, resAction, resPending] = useActionState<ResetState, FormData>(resetPasswordWithOtp, undefined);

  const done = resState?.done === true;
  const stage: "request" | "verify" = reqState?.sent || resState?.sent ? "verify" : "request";

  return (
    <div style={wrap}>
      <div style={card}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/gyro-logo.webp" alt="Gyro Republic" style={{ height: 64, width: "auto" }} />
          <p style={{ fontSize: 12.5, color: "var(--mu)", margin: "14px 0 0", textAlign: "center" }}>Reset your password</p>
        </div>

        {done ? (
          <>
            <p style={{ fontSize: 13.5, color: "#10b981", margin: 0, textAlign: "center" }}>{resState?.ok}</p>
            <a href="/login" style={{ ...btn, display: "block", textAlign: "center", textDecoration: "none", marginTop: 20 }}>Back to sign in</a>
          </>
        ) : stage === "request" ? (
          <form action={reqAction}>
            <label style={lbl}>Email</label>
            <input name="email" type="email" autoComplete="username" placeholder="you@gyrorepublic.com" required
              value={email} onChange={(e) => setEmail(e.target.value)} style={inp} />
            {reqState?.error && <p style={errTxt}>{reqState.error}</p>}
            <button type="submit" disabled={reqPending} style={{ ...btn, opacity: reqPending ? 0.7 : 1 }}>
              {reqPending ? "Sending…" : "Send code"}
            </button>
            <a href="/login" style={link}>← Back to sign in</a>
          </form>
        ) : (
          <form action={resAction}>
            {reqState?.ok && <p style={{ fontSize: 12.5, color: "var(--mu)", margin: "0 0 14px" }}>{reqState.ok}</p>}
            <input type="hidden" name="email" value={email} />
            <label style={lbl}>6-digit code</label>
            <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" required style={inp} />
            <label style={{ ...lbl, marginTop: 14 }}>New password</label>
            <input name="password" type="password" autoComplete="new-password" placeholder="••••••••" required style={inp} />
            <label style={{ ...lbl, marginTop: 14 }}>Confirm new password</label>
            <input name="confirm" type="password" autoComplete="new-password" placeholder="••••••••" required style={inp} />
            {resState?.error && <p style={errTxt}>{resState.error}</p>}
            <button type="submit" disabled={resPending} style={{ ...btn, opacity: resPending ? 0.7 : 1 }}>
              {resPending ? "Updating…" : "Reset password"}
            </button>
            <a href="/forgot" style={link}>Use a different email / resend</a>
          </form>
        )}
      </div>
    </div>
  );
}

const wrap: React.CSSProperties = { minHeight: "100dvh", display: "grid", placeItems: "center", background: "var(--bg)", padding: 24 };
const card: React.CSSProperties = { width: "100%", maxWidth: 360, background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 28, boxShadow: "0 10px 40px rgba(0,0,0,.25)", fontFamily: "var(--font-inter)" };
const lbl: React.CSSProperties = { display: "block", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--mu)", marginBottom: 6 };
const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 14, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 8, outline: "none", fontFamily: "var(--font-inter)" };
const btn: React.CSSProperties = { width: "100%", marginTop: 20, padding: "11px 12px", fontSize: 14, fontWeight: 700, color: "#fff", background: "var(--ac)", border: "none", borderRadius: 8, cursor: "pointer" };
const link: React.CSSProperties = { display: "block", textAlign: "center", fontSize: 12, color: "var(--mu)", textDecoration: "none", marginTop: 16 };
const errTxt: React.CSSProperties = { color: "#ef4444", fontSize: 12.5, margin: "14px 0 0" };
