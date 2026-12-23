"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireRole, canDeleteUser, canEditUser } from "@/lib/auth";
import { assignableRoles, isLocationScoped, roleLabel } from "@/lib/roles";
import { createUser, deleteUser, updateUser, setUserPassword, listUsers, findById, type Role, type PublicUser } from "@/lib/users";
import { sendEmail } from "@/lib/email";
import { brandEmail, emailButton, escHtml, BRAND } from "@/lib/emailTemplate";
import { setOpenLocations, setGrouping, setBudgetSlice, type BudgetColMap } from "@/lib/settings";
import { defaultForSection } from "@/lib/groupingDefaults";
import { LOCATIONS } from "@/lib/locations";

export type ActionState = { error?: string; ok?: string } | undefined;

// Welcome email with the user's login (email + the password just set). Returns whether it was sent.
async function emailNewUserCredentials(u: { email: string; name: string; role: Role; password: string }): Promise<boolean> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  const loginUrl = host ? `${proto}://${host}/login` : null;
  const text = `Hi ${u.name || u.email},\n\nAn account was created for you on the Product Mix dashboard (${roleLabel(u.role)}). Here are your sign-in details:\n\n`
    + `Email: ${u.email}\nPassword: ${u.password}\n\n`
    + (loginUrl ? `Sign in: ${loginUrl}\n\n` : "")
    + `Please keep these details private. You can change your password anytime via "Forgot password?" on the sign-in page.`;
  const html = welcomeEmailHtml({ name: u.name || u.email, email: u.email, password: u.password, role: roleLabel(u.role), loginUrl });
  const r = await sendEmail({ to: u.email, subject: "Your Gyro Republic Product Mix account", text, html, idempotencyKey: `welcome:${u.email.toLowerCase()}:${Date.now()}` });
  return r.ok;
}

// Branded welcome template — mirrors the WBR layout via the shared email shell.
function welcomeEmailHtml(d: { name: string; email: string; password: string; role: string; loginUrl: string | null }): string {
  const bodyHtml =
    `<p style="margin:0 0 14px">Hi ${escHtml(d.name)},</p>`
    + `<p style="margin:0 0 20px">An account was created for you on the Product Mix dashboard (<b>${escHtml(d.role)}</b>). Here are your sign-in details:</p>`
    + `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px">`
    + `<tr><td style="color:${BRAND.muted};font-size:15px;padding:0 24px 10px 0">Email</td>`
    + `<td style="padding:0 0 10px"><a href="mailto:${escHtml(d.email)}" style="color:${BRAND.button};font-weight:700;text-decoration:underline">${escHtml(d.email)}</a></td></tr>`
    + `<tr><td style="color:${BRAND.muted};font-size:15px;padding:0 24px 0 0">Password</td>`
    + `<td style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:15px;font-weight:700;color:${BRAND.ink}">${escHtml(d.password)}</td></tr>`
    + `</table>`
    + `<div style="padding:4px 0 2px">${emailButton("Sign in", d.loginUrl)}</div>`;
  return brandEmail({ bodyHtml, footerHtml: "Please keep these details private. You can change your password anytime via “Forgot password?” on the sign-in page." });
}

// ─────────────────────────────────────────────────────────────────────────────
// Batch + inline user editing — NO full-page reload. These return the updated row
// so the client patches its list in place (they deliberately skip revalidatePath).
// Every permission guard is still enforced server-side on every single call.
// ─────────────────────────────────────────────────────────────────────────────

export type RowUser = {
  id: string; name: string; email: string; role: Role; locations: string[];
  you: boolean; canEdit: boolean; canDelete: boolean;
};
export type UserPatch = { id: string; name: string; email: string; role: Role; password?: string; locations: string[] };
export type SaveResult =
  | { id: string; ok: true; user: RowUser; password?: string }
  | { id: string; ok: false; error: string };

function rowOf(viewer: PublicUser, u: PublicUser): RowUser {
  return {
    id: u.id, name: u.name, email: u.email, role: u.role, locations: u.locations,
    you: u.id === viewer.id, canEdit: canEditUser(viewer, u), canDelete: canDeleteUser(viewer, u),
  };
}

async function applyPatch(viewer: PublicUser, p: UserPatch): Promise<SaveResult> {
  const target = await findById(p.id);
  if (!target) return { id: p.id, ok: false, error: "User not found." };
  if (!canEditUser(viewer, target)) return { id: p.id, ok: false, error: "You can't edit this account." };
  const name = (p.name ?? "").trim();
  const email = (p.email ?? "").trim();
  const role = p.role;
  const password = p.password ?? "";
  // Non-scoped roles (Super/Corporate Admin) implicitly see all stores — never persist a location list for them.
  const locations = isLocationScoped(role) ? (p.locations ?? []).filter((l) => (LOCATIONS as readonly string[]).includes(l)) : [];
  if (!assignableRoles(viewer.role).includes(role)) return { id: p.id, ok: false, error: "You can't assign that role." };
  if (email && !email.includes("@")) return { id: p.id, ok: false, error: "Enter a valid email." };
  if (password && password.length < 4) return { id: p.id, ok: false, error: "Password must be at least 4 characters." };
  try {
    const updated = await updateUser(p.id, { name, email, role, password: password || undefined, locations });
    return { id: p.id, ok: true, user: rowOf(viewer, updated), password: password || undefined };
  } catch (e) {
    return { id: p.id, ok: false, error: e instanceof Error ? e.message : "Could not update the user." };
  }
}

// Commit one row's edits (the inline Save button — the fallback when Save-all isn't used).
export async function saveUserAction(patch: UserPatch): Promise<SaveResult> {
  const viewer = await requireRole(["admin", "super_admin"]);
  return applyPatch(viewer, patch);
}

// Commit several rows at once (the "Save all" button); each is validated independently.
export async function saveUsersBatchAction(patches: UserPatch[]): Promise<SaveResult[]> {
  const viewer = await requireRole(["admin", "super_admin"]);
  const out: SaveResult[] = [];
  for (const p of patches) out.push(await applyPatch(viewer, p));
  return out;
}

export async function deleteUserResultAction(id: string): Promise<{ ok: boolean; error?: string }> {
  const viewer = await requireRole(["admin", "super_admin"]);
  const target = await findById(id);
  if (!target) return { ok: false, error: "User not found." };
  if (!canDeleteUser(viewer, target)) return { ok: false, error: "You can't delete this account." };
  try { await deleteUser(id); return { ok: true }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not delete the user." }; }
}

export async function createUserResultAction(
  input: { name: string; email: string; role: Role; password: string; locations: string[] }
): Promise<{ ok: true; user: RowUser; password: string; emailed: boolean } | { ok: false; error: string }> {
  const viewer = await requireRole(["admin", "super_admin"]);
  const name = (input.name ?? "").trim();
  const email = (input.email ?? "").trim();
  const role = input.role;
  const password = input.password ?? "";
  const locations = isLocationScoped(role) ? (input.locations ?? []).filter((l) => (LOCATIONS as readonly string[]).includes(l)) : [];
  if (!assignableRoles(viewer.role).includes(role)) return { ok: false, error: "You can't assign that role." };
  if (!email.includes("@")) return { ok: false, error: "Enter a valid email." };
  if (password.length < 4) return { ok: false, error: "Password must be at least 4 characters." };
  let created: PublicUser;
  try { created = await createUser({ email, name, role, password, locations, createdBy: viewer.id }); }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not create the user." }; }
  const emailed = await emailNewUserCredentials({ email, name, role, password }).catch(() => false);
  return { ok: true, user: rowOf(viewer, created), password, emailed };
}

export async function resetPasswordResultAction(id: string, password: string): Promise<{ ok: boolean; error?: string; password?: string }> {
  await requireRole(["admin"]);
  const target = await findById(id);
  if (!target) return { ok: false, error: "User not found." };
  if ((password ?? "").length < 4) return { ok: false, error: "Password must be at least 4 characters." };
  try { await setUserPassword(id, password); return { ok: true, password }; }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not update the password." }; }
}

type EditRows = Record<string, Record<string, { a: string; b: string }>>;
function parseRows(formData: FormData): EditRows {
  try { return JSON.parse(String(formData.get("data") ?? "{}")) as EditRows; } catch { return {}; }
}
// Store only real deviations from the built-in default. Inputs are pre-filled with the current
// effective mapping (default where not customised), so without this a save would freeze every
// default as an explicit override; skipping default-equal rows keeps the config lean and lets
// future default changes still apply where the owner hasn't customised.
function buildMap(sectionKey: string, rows: Record<string, { a: string; b: string }> | undefined, aKey: "channel" | "category" | "type") {
  const out: Record<string, { sub: string } & Record<string, string>> = {};
  for (const [value, e] of Object.entries(rows ?? {})) {
    const a = (e.a ?? "").trim();
    const sub = (e.b ?? "").trim();
    if (!a) continue; // cleared → fall back to the built-in default
    if (a === defaultForSection(sectionKey, value) && !sub) continue; // unchanged from default → don't store
    out[value] = { [aKey]: a, sub } as never;
  }
  return out;
}

export async function saveChannelsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin"]);
  const rows = parseRows(formData);
  await setGrouping({
    channelByMenu: buildMap("channelByMenu", rows.channelByMenu, "channel") as never,
    channelByDining: buildMap("channelByDining", rows.channelByDining, "channel") as never,
  });
  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: "Channel mapping saved." };
}

export async function saveModTypesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin"]);
  const rows = parseRows(formData);
  await setGrouping({ modifierTypeByGroup: buildMap("modifierTypeByGroup", rows.modifierTypeByGroup, "type") as never });
  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: "Modifier type mapping saved." };
}

export async function saveCategoriesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin"]);
  const rows = parseRows(formData);
  await setGrouping({ categoryByGroup: buildMap("categoryByGroup", rows.categoryByGroup, "category") as never });
  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: "Category mapping saved." };
}

export async function saveBudgetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin", "super_admin", "corporate_admin"]);
  const mode = String(formData.get("mode") ?? "") as "fiscal" | "monthly";
  const year = String(formData.get("year") ?? "");
  if (mode !== "fiscal" && mode !== "monthly") return { error: "Pick Fiscal or Monthly." };
  if (!/^\d{4}$/.test(year)) return { error: "Pick a year." };
  let cols: BudgetColMap = {};
  try { cols = JSON.parse(String(formData.get("data") ?? "{}")) as BudgetColMap; } catch { return { error: "Could not read the budget grid." }; }
  try {
    await setBudgetSlice(mode, year, cols);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save the budget." };
  }
  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: `Budget confirmed — ${mode === "fiscal" ? "Fiscal FY" : "Monthly "}${year}.` };
}

export async function setOpenLocationsAction(formData: FormData): Promise<void> {
  await requireRole(["admin", "super_admin"]);
  const locations = formData.getAll("open").map(String);
  await setOpenLocations(locations);
  revalidatePath("/admin");
  revalidatePath("/");
}

// Helper for the page (keeps admin invisible to non-admins is handled in the page via visibleUsers).
export async function allUsers() {
  return listUsers();
}
