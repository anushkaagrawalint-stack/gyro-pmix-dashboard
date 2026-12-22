import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signToken, verifyToken, type SessionPayload } from "./session";
import { findById, type PublicUser } from "./users";
import { canManageUsers, canViewSecrets, type Role } from "./roles";

// Re-export the pure capability helpers so server modules can keep importing them from "@/lib/auth".
export {
  canAccessAdminPanel, canManageUsers, canEditMappings, canEditBudget,
  canEditStoreLocations, canViewSecrets, isLocationScoped, assignableRoles, roleLabel, ROLE_LABELS,
} from "./roles";

// ── cookie management ──
export async function setSessionCookie(user: PublicUser): Promise<void> {
  const token = signToken({ sub: user.id, email: user.email, name: user.name, role: user.role });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSessionPayload(): Promise<SessionPayload | null> {
  // Verifying the token compares its expiry against Date.now(); mark this as
  // request-time so Cache Components doesn't try to prerender it.
  await connection();
  return verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
}

// Fresh user from the store (role/locations reflect the latest admin changes).
// Returns null if the session is gone or the user was deleted.
export async function getCurrentUser(): Promise<PublicUser | null> {
  const payload = await getSessionPayload();
  if (!payload) return null;
  return findById(payload.sub);
}

export async function requireUser(): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(roles: Role[]): Promise<PublicUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/");
  return user;
}

// ── authorization rules ──

// Internal Kutlerri accounts (@kutlerri.ai) are staff/vendor logins — only the Kutlerri Admin may see them.
export function isInternalEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith("@kutlerri.ai");
}

// The Kutlerri Admin account, and every @kutlerri.ai account, are visible only to a Kutlerri Admin viewer.
export function visibleUsers(viewer: PublicUser, all: PublicUser[]): PublicUser[] {
  if (canViewSecrets(viewer.role)) return all; // Kutlerri Admin
  return all.filter((u) => u.role !== "admin" && !isInternalEmail(u.email));
}

// May this viewer edit this target in the panel? The Kutlerri Admin account is never editable here,
// and only a Kutlerri Admin may edit a Super Admin.
export function canEditUser(viewer: PublicUser, target: PublicUser): boolean {
  if (!canManageUsers(viewer.role)) return false;
  if (target.role === "admin") return false;
  if (target.role === "super_admin" && viewer.role !== "admin") return false;
  return true;
}

// Delete rules: never the Kutlerri Admin, never yourself; only a Kutlerri Admin may delete a Super Admin.
export function canDeleteUser(viewer: PublicUser, target: PublicUser): boolean {
  if (target.role === "admin") return false;
  if (viewer.id === target.id) return false;
  if (!canManageUsers(viewer.role)) return false;
  if (target.role === "super_admin" && viewer.role !== "admin") return false;
  return true;
}
