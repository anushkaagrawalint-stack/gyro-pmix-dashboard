// Shared, email-client-safe branded shell for all Gyro Republic Product Mix emails.
// Table + inline-style layout (renders in Gmail / Outlook / Apple Mail). A purple
// header, a white rounded card for the body, and a muted footer line.

export const BRAND = {
  header: "#3a1d78",
  button: "#7c3aed",
  ink: "#1f2937",
  muted: "#6b7280",
  line: "#e5e7eb",
  bg: "#f3f4f6",
  title: "Gyro Republic — Product Mix Dashboard",
};

export function escHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// A purple "Sign in"-style call-to-action button (returns "" when there's no URL).
export function emailButton(label: string, url: string | null): string {
  if (!url) return "";
  return `<a href="${escHtml(url)}" style="display:inline-block;background:${BRAND.button};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 26px;border-radius:10px">${escHtml(label)}</a>`;
}

// Wrap body HTML (already escaped by the caller) in the branded shell.
export function brandEmail({ bodyHtml, footerHtml }: { bodyHtml: string; footerHtml?: string }): string {
  const footer = footerHtml
    ? `<tr><td style="padding:18px 32px 30px;color:${BRAND.muted};font-size:13.5px;line-height:1.5">${footerHtml}</td></tr>`
    : "";
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:${BRAND.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:28px 12px">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid ${BRAND.line};border-radius:16px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
      <tr><td style="background:${BRAND.header};padding:26px 32px">
        <div style="color:#ffffff;font-size:21px;font-weight:800;letter-spacing:-.2px">${escHtml(BRAND.title)}</div>
      </td></tr>
      <tr><td style="padding:28px 32px 10px;color:${BRAND.ink};font-size:15px;line-height:1.55">${bodyHtml}</td></tr>
      ${footer}
    </table>
  </td></tr>
</table></body></html>`;
}
