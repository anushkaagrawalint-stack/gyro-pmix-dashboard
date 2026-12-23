import crypto from "node:crypto";
import { db } from "./db";
import { setUserPassword } from "./users";
import { sendEmail } from "./email";
import { brandEmail, escHtml, BRAND } from "./emailTemplate";

// ─────────────────────────────────────────────────────────────────────────────
// Forgot-password email OTP. A 6-digit code is emailed, stored only as a hash,
// valid 10 minutes, single-use, max 5 attempts, with resend throttling. Requests
// for unknown emails look identical to real ones (no account enumeration).
// Resetting reuses setUserPassword, so the Kutlerri-Admin-viewable copy stays in sync.
// ─────────────────────────────────────────────────────────────────────────────

const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SEC = 180;   // 3 min between two consecutive forgot-password requests
const MAX_PER_DAY = 3;             // max forgot-password emails per user per rolling 24h

function pepper(): string {
  return process.env.PASSWORD_VAULT_KEY || process.env.SESSION_SECRET || "dev-insecure-reset-pepper";
}
function hashCode(code: string): string {
  return crypto.createHash("sha256").update(`${code}|${pepper()}`).digest("hex");
}

let initPromise: Promise<void> | null = null;
function ensureInit(): Promise<void> {
  if (!initPromise) initPromise = doInit().catch((e) => { initPromise = null; throw e; });
  return initPromise;
}
async function doInit(): Promise<void> {
  const pool = db();
  await pool.query(`CREATE TABLE IF NOT EXISTS public.password_resets (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL,
    email text NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts int NOT NULL DEFAULT 0,
    used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS password_resets_email_idx ON public.password_resets (lower(email), created_at DESC)`).catch(() => {});
}

// Always resolves to a generic result — callers must not reveal whether the email exists.
export async function requestReset(email: string): Promise<void> {
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return;
  await ensureInit();
  const pool = db();

  const u = (await pool.query<{ u_id: string; user_name: string; user_email: string }>(
    `SELECT u_id, user_name, user_email FROM public.users WHERE lower(user_email)=$1`, [e]
  )).rows[0];
  if (!u) return; // unknown email → silently stop (no enumeration)

  // resend throttle: at most one request every RESEND_COOLDOWN_SEC (counts any recent
  // request, used or not, so spamming "forgot password" can't bypass the cooldown)
  const recent = (await pool.query<{ created_at: string }>(
    `SELECT created_at FROM public.password_resets WHERE lower(email)=$1 AND created_at > now() - ($2 || ' seconds')::interval ORDER BY created_at DESC LIMIT 1`,
    [e, String(RESEND_COOLDOWN_SEC)]
  )).rows[0];
  if (recent) return;

  // daily cap: at most MAX_PER_DAY requests per user in any rolling 24h window
  const dayCount = Number((await pool.query<{ n: string }>(
    `SELECT count(*) AS n FROM public.password_resets WHERE lower(email)=$1 AND created_at > now() - interval '24 hours'`,
    [e]
  )).rows[0]?.n ?? 0);
  if (dayCount >= MAX_PER_DAY) return;

  // one active code per email: retire any outstanding unused codes
  await pool.query(`UPDATE public.password_resets SET used_at=now() WHERE lower(email)=$1 AND used_at IS NULL`, [e]).catch(() => {});

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const resetId = crypto.randomUUID();
  await pool.query(
    `INSERT INTO public.password_resets (id, user_id, email, code_hash, expires_at) VALUES ($1,$2,$3,$4, now() + ($5 || ' minutes')::interval)`,
    [resetId, u.u_id, u.user_email, hashCode(code), String(CODE_TTL_MIN)]
  );

  const subject = "Your Gyro Republic password reset code";
  const text = `Hi ${u.user_name || ""},\n\nYour password reset code is: ${code}\n\nIt expires in ${CODE_TTL_MIN} minutes. If you didn't request this, you can ignore this email.`;
  const bodyHtml =
    `<p style="margin:0 0 14px">Hi ${escHtml(u.user_name || "")},</p>`
    + `<p style="margin:0 0 16px">Use this code to reset your Product Mix dashboard password:</p>`
    + `<div style="display:inline-block;background:${BRAND.bg};border:1px solid ${BRAND.line};border-radius:12px;padding:14px 26px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:30px;font-weight:800;letter-spacing:8px;color:${BRAND.ink};margin:0 0 18px">${code}</div>`
    + `<p style="margin:0;color:${BRAND.muted};font-size:14px">It expires in ${CODE_TTL_MIN} minutes.</p>`;
  const html = brandEmail({ bodyHtml, footerHtml: "If you didn’t request this, you can safely ignore this email — your password won’t change." });
  // idempotency key = this reset row's id, so a retried send can't duplicate the email
  await sendEmail({ to: u.user_email, subject, text, html, idempotencyKey: resetId });
}

export type ResetResult = { ok: true } | { ok: false; error: string };

export async function verifyReset(email: string, code: string, newPassword: string): Promise<ResetResult> {
  const e = email.trim().toLowerCase();
  const c = code.trim();
  if (!/^\d{6}$/.test(c)) return { ok: false, error: "Enter the 6-digit code." };
  if (newPassword.length < 4) return { ok: false, error: "Password must be at least 4 characters." };
  await ensureInit();
  const pool = db();

  const row = (await pool.query<{ id: string; user_id: string; code_hash: string; attempts: number }>(
    `SELECT id, user_id, code_hash, attempts FROM public.password_resets
     WHERE lower(email)=$1 AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`, [e]
  )).rows[0];
  if (!row) return { ok: false, error: "That code has expired or isn't valid. Request a new one." };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, error: "Too many attempts. Request a new code." };

  if (hashCode(c) !== row.code_hash) {
    await pool.query(`UPDATE public.password_resets SET attempts=attempts+1 WHERE id=$1`, [row.id]).catch(() => {});
    return { ok: false, error: "Incorrect code." };
  }

  await setUserPassword(row.user_id, newPassword);
  await pool.query(`UPDATE public.password_resets SET used_at=now() WHERE id=$1`, [row.id]).catch(() => {});
  return { ok: true };
}
