"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { canDeleteUser } from "@/lib/auth";
import { createUser, deleteUser, setManagerLocations, updateUser, setUserPassword, listUsers, findById, type Role } from "@/lib/users";
import { setOpenLocations, setGrouping, setBudgetSlice, type BudgetColMap } from "@/lib/settings";
import { defaultForSection } from "@/lib/groupingDefaults";
import { LOCATIONS } from "@/lib/locations";

export type ActionState = { error?: string; ok?: string } | undefined;

export async function createUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireRole(["admin", "owner"]);

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  const password = String(formData.get("password") ?? "");
  const locations = formData.getAll("locations").map(String).filter((l) => (LOCATIONS as readonly string[]).includes(l));

  if (role !== "owner" && role !== "manager") return { error: "Choose a role (Owner or Manager)." };
  if (!email.includes("@")) return { error: "Enter a valid email." };
  if (password.length < 4) return { error: "Password must be at least 4 characters." };

  try {
    await createUser({ email, name, role, password, locations, createdBy: viewer.id });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not create the user." };
  }
  revalidatePath("/admin");
  return { ok: `${role === "owner" ? "Owner" : "Manager"} ${email} added.` };
}

export async function deleteUserAction(formData: FormData): Promise<void> {
  const viewer = await requireRole(["admin", "owner"]);
  const id = String(formData.get("id") ?? "");
  const target = await findById(id);
  if (!target) return;
  if (!canDeleteUser(viewer, target)) return; // silently ignore disallowed (e.g. admin / self)
  await deleteUser(id);
  revalidatePath("/admin");
}

export async function setLocationsAction(formData: FormData): Promise<void> {
  await requireRole(["admin", "owner"]);
  const id = String(formData.get("id") ?? "");
  const target = await findById(id);
  if (!target || target.role !== "manager") return;
  const locations = formData.getAll("locations").map(String);
  await setManagerLocations(id, locations);
  revalidatePath("/admin");
}

export async function updateUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin", "owner"]);
  const id = String(formData.get("id") ?? "");
  const target = await findById(id);
  if (!target) return { error: "User not found." };
  if (target.role === "admin") return { error: "The admin account cannot be edited." };

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "") as Role;
  const password = String(formData.get("password") ?? "");
  const locations = formData.getAll("locations").map(String).filter((l) => (LOCATIONS as readonly string[]).includes(l));

  if (role !== "owner" && role !== "manager") return { error: "Role must be Owner or Manager." };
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
  await requireRole(["admin", "owner"]);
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
  await requireRole(["admin", "owner"]);
  const rows = parseRows(formData);
  await setGrouping({ modifierTypeByGroup: buildMap("modifierTypeByGroup", rows.modifierTypeByGroup, "type") as never });
  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: "Modifier type mapping saved." };
}

export async function saveCategoriesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin", "owner"]);
  const rows = parseRows(formData);
  await setGrouping({ categoryByGroup: buildMap("categoryByGroup", rows.categoryByGroup, "category") as never });
  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: "Category mapping saved." };
}

export async function saveBudgetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(["admin", "owner"]);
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
  await requireRole(["admin", "owner"]);
  const locations = formData.getAll("open").map(String);
  await setOpenLocations(locations);
  revalidatePath("/admin");
  revalidatePath("/");
}

// Helper for the page (keeps admin invisible to non-admins is handled in the page via visibleUsers).
export async function allUsers() {
  return listUsers();
}
