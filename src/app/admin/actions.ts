"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireRole, canDeleteUser, canEditUser } from "@/lib/auth";
import { assignableRoles, isLocationScoped, roleLabel } from "@/lib/roles";
import { createUser, deleteUser, setManagerLocations, updateUser, setUserPassword, listUsers, findById, type Role } from "@/lib/users";
import { sendEmail } from "@/lib/email";
import { setOpenLocations, setGrouping, setBudgetSlice, type BudgetColMap } from "@/lib/settings";
import { defaultForSection } from "@/lib/groupingDefaults";
import { LOCATIONS } from "@/lib/locations";

export type ActionState = { error?: string; ok?: string } | undefined;

export async function createUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireRole(["admin", "super_admin"]);

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  const password = String(formData.get("password") ?? "");
  const locations = formData.getAll("locations").map(String).filter((l) => (LOCATIONS as readonly string[]).includes(l));

  if (!assignableRoles(viewer.role).includes(role)) return { error: "You can't assign that role." };
  if (!email.includes("@")) return { error: "Enter a valid email." };
  if (password.length < 4) return { error: "Password must be at least 4 characters." };

  try {
    await createUser({ email, name, role, password, locations, createdBy: viewer.id });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not create the user." };
  }
  // Email the new user their login details (best-effort — never blocks creation).
  const sent = await emailNewUserCredentials({ email, name, role, password }).catch(() => false);
  revalidatePath("/admin");
  return { ok: `${email} added.${sent ? " Login details emailed." : ""}` };
}

// Welcome email with the user's login (email + the password just set). Returns whether it was sent.
async function emailNewUserCredentials(u: { email: string; name: string; role: Role; password: string }): Promise<boolean> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  const loginUrl = host ? `${proto}://${host}/login` : null;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
  const text = `Hi ${u.name || u.email},\n\nAn account has been created for you on the Gyro Republic Product Mix dashboard (${roleLabel(u.role)}).\n\n`
    + `Email: ${u.email}\nPassword: ${u.password}\n\n`
    + (loginUrl ? `Sign in: ${loginUrl}\n\n` : "")
    + `You can change your password anytime via "Forgot password?" on the sign-in page.`;
  const html = `<p>Hi ${esc(u.name || u.email)},</p>`
    + `<p>An account has been created for you on the Gyro Republic Product Mix dashboard (<b>${esc(roleLabel(u.role))}</b>).</p>`
    + `<p><b>Email:</b> ${esc(u.email)}<br/><b>Password:</b> ${esc(u.password)}</p>`
    + (loginUrl ? `<p><a href="${loginUrl}">Sign in</a></p>` : "")
    + `<p>You can change your password anytime via “Forgot password?” on the sign-in page.</p>`;
  const r = await sendEmail({ to: u.email, subject: "Your Gyro Republic dashboard account", text, html, idempotencyKey: `welcome:${u.email.toLowerCase()}:${Date.now()}` });
  return r.ok;
}

export async function deleteUserAction(formData: FormData): Promise<void> {
  const viewer = await requireRole(["admin", "super_admin"]);
  const id = String(formData.get("id") ?? "");
  const target = await findById(id);
  if (!target) return;
  if (!canDeleteUser(viewer, target)) return; // silently ignore disallowed (e.g. admin / self / super admin)
  await deleteUser(id);
  revalidatePath("/admin");
}

export async function setLocationsAction(formData: FormData): Promise<void> {
  const viewer = await requireRole(["admin", "super_admin"]);
  const id = String(formData.get("id") ?? "");
  const target = await findById(id);
  if (!target || !isLocationScoped(target.role) || !canEditUser(viewer, target)) return;
  const locations = formData.getAll("locations").map(String);
  await setManagerLocations(id, locations);
  revalidatePath("/admin");
}

export async function updateUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireRole(["admin", "super_admin"]);
  const id = String(formData.get("id") ?? "");
  const target = await findById(id);
  if (!target) return { error: "User not found." };
  if (!canEditUser(viewer, target)) return { error: "You can't edit this account." };

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  const password = String(formData.get("password") ?? "");
  const locations = formData.getAll("locations").map(String).filter((l) => (LOCATIONS as readonly string[]).includes(l));

  if (!assignableRoles(viewer.role).includes(role)) return { error: "You can't assign that role." };
  if (email && !email.includes("@")) return { error: "Enter a valid email." };
  if (password && password.length < 4) return { error: "Password must be at least 4 characters." };

  try {
    await updateUser(id, { name, email, role, password: password || undefined, locations });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not update the user." };
  }
  revalidatePath("/admin");
  return { ok: "Saved." };
}

// Admin-only password reset for any account (incl. the admin account, which the normal Edit form
// refuses). Only the password changes; it also stores the admin-viewable encrypted copy.
export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin"]);
  const id = String(formData.get("id") ?? "");
  const password = String(formData.get("password") ?? "");
  const target = await findById(id);
  if (!target) return { error: "User not found." };
  if (password.length < 4) return { error: "Password must be at least 4 characters." };
  try {
    await setUserPassword(id, password);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not update the password." };
  }
  revalidatePath("/admin");
  return { ok: "Password updated." };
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
