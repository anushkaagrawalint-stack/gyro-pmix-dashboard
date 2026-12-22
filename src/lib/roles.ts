// Central, client-safe role model (no server-only imports, so client components can use it too).
//
// Hierarchy:
//   Kutlerri Admin   (admin)            – internal; everything incl. the grouping "mappings", password view, @kutlerri.ai visibility
//   Super Admin      (super_admin)      – users + budget + store-locations config; all 7 locations; NOT mappings
//   Corporate Admin  (corporate_admin)  – budget only; all 7 locations; no users, no mappings
//   Franchise Manager(franchise_manager)– no admin settings; dashboard scoped to assigned locations
//   General Manager  (general_manager)  – same access as Franchise Manager (differs only in title)

export type Role = "admin" | "super_admin" | "corporate_admin" | "franchise_manager" | "general_manager";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Kutlerri Admin",
  super_admin: "Super Admin",
  corporate_admin: "Corporate Admin",
  franchise_manager: "Franchise Manager",
  general_manager: "General Manager",
};

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}

// Franchise/General managers see only a chosen subset of locations; everyone else sees all 7.
export function isLocationScoped(role: Role): boolean {
  return role === "franchise_manager" || role === "general_manager";
}

// Who may open the admin panel at all (Corporate Admin gets budget only; franchise/general: none).
export function canAccessAdminPanel(role: Role): boolean {
  return role === "admin" || role === "super_admin" || role === "corporate_admin";
}

// Manage users: add / edit / delete / view the user list.
export function canManageUsers(role: Role): boolean {
  return role === "admin" || role === "super_admin";
}

// Edit the grouping "mappings" (Channels / Categories / Modifier types) — Kutlerri Admin only.
export function canEditMappings(role: Role): boolean {
  return role === "admin";
}

// Edit budget.
export function canEditBudget(role: Role): boolean {
  return role === "admin" || role === "super_admin" || role === "corporate_admin";
}

// Edit the open/closed store-locations config.
export function canEditStoreLocations(role: Role): boolean {
  return role === "admin" || role === "super_admin";
}

// View stored passwords and see @kutlerri.ai accounts — Kutlerri Admin only.
export function canViewSecrets(role: Role): boolean {
  return role === "admin";
}

// Roles a viewer may assign when creating or editing a user.
// Only Kutlerri Admin can mint Super Admins; nobody creates a Kutlerri Admin through the panel.
export function assignableRoles(role: Role): Role[] {
  if (role === "admin") return ["super_admin", "corporate_admin", "franchise_manager", "general_manager"];
  if (role === "super_admin") return ["corporate_admin", "franchise_manager", "general_manager"];
  return [];
}
