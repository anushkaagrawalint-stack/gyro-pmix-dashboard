// Minimal transactional-email sender. Uses Resend's REST API (no SDK dependency) when
// RESEND_API_KEY is set; otherwise it logs the message to the server console so the flow is
// fully testable before email delivery is wired up. Never throws into the caller's happy path.
//
// Env:
//   RESEND_API_KEY   – Resend API key. Unset → dev stub (logs to console, returns ok:false, stub:true).
//   EMAIL_FROM       – From address, e.g. "Gyro Republic <noreply@gyrorepublic.com>". Falls back to Resend's sandbox.

// idempotencyKey: pass a stable value per logical send (e.g. a reset-row id) so a retry can't
// produce a duplicate email. Resend honours the Idempotency-Key header.
type SendArgs = { to: string; subject: string; text: string; html?: string; idempotencyKey?: string };
export type SendResult = { ok: boolean; stub?: boolean; error?: string };

const MAX_TRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendEmail({ to, subject, text, html, idempotencyKey }: SendArgs): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "Gyro Republic <onboarding@resend.dev>";

  if (!key) {
    // Dev stub — no provider configured yet. Surface the content so resets are testable.
    console.log(`\n[email stub] no RESEND_API_KEY set — would send:\n  to: ${to}\n  from: ${from}\n  subject: ${subject}\n  ${text}\n`);
    return { ok: false, stub: true };
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const body = JSON.stringify({ from, to, subject, text, ...(html ? { html } : {}) });

  // Per the Resend guide: retry login-code sends on network errors, 5xx and 429 with backoff
  // (respecting retry-after); never retry other 4xx.
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch("https://api.resend.com/emails", { method: "POST", headers, body });
      if (res.ok) return { ok: true };
      const retriable = res.status === 429 || res.status >= 500;
      if (!retriable || attempt >= MAX_TRIES) {
        const detail = await res.text().catch(() => "");
        console.error(`[email] Resend returned ${res.status}: ${detail}`);
        return { ok: false, error: `mail provider error (${res.status})` };
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * attempt);
    } catch (e) {
      if (attempt >= MAX_TRIES) {
        console.error("[email] send failed:", e instanceof Error ? e.message : e);
        return { ok: false, error: "mail send failed" };
      }
      await sleep(500 * attempt);
    }
  }
}
