import { Suspense } from "react";
import {
  requireRole, visibleUsers, canDeleteUser, canEditUser,
  canManageUsers, canEditMappings, canEditBudget, canEditStoreLocations, canViewSecrets,
  assignableRoles, roleLabel,
} from "@/lib/auth";
import { listUsers, listUserPasswords } from "@/lib/users";
import { getOpenLocations, getGrouping, getBudget, syncBudgetLinesWithToast } from "@/lib/settings";
import { getToastDimensions } from "@/lib/toastDims";
import { defaultChannelOfMenu, defaultChannelOfDining, defaultCategoryOfGroup, defaultModTypeOfGroup } from "@/lib/groupingDefaults";
import { LOCATIONS } from "@/lib/locations";
import { logout } from "@/app/actions/auth";
import { setOpenLocationsAction, saveChannelsAction, saveCategoriesAction, saveModTypesAction, saveBudgetAction } from "./actions";
import AddUserForm from "./AddUserForm";
import UserRow from "./UserRow";
import GroupingEditor from "./GroupingEditor";
import AdminTabs from "./AdminTabs";
import BudgetEditor from "./BudgetEditor";

const CHAN_SUGGEST = ["In-store", "App & Website", "Delivery", "Catering", "3PD Catering", "No channel"];
const CAT_SUGGEST = ["Bowls", "Pita & Gyrito", "Sides", "Drinks", "Desserts", "Deals", "Catering", "Other"];
const MODTYPE_SUGGEST = ["Protein", "Sauce", "Rice", "Toppings", "Hummus & pita", "Beverage", "Dessert & sides", "Add-ons", "Size & catering trays", "Other"];

export const metadata = { title: "Admin · Gyro Republic" };

export default function AdminPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, fontFamily: "var(--font-inter)", color: "var(--mu)" }}>Loading…</div>}>
      <AdminBody />
    </Suspense>
  );
}

async function AdminBody() {
  const viewer = await requireRole(["admin", "super_admin", "corporate_admin"]);
  const roleCan = {
    users: canManageUsers(viewer.role),
    mappings: canEditMappings(viewer.role),
    budget: canEditBudget(viewer.role),
    locations: canEditStoreLocations(viewer.role),
    secrets: canViewSecrets(viewer.role),
  };
  const assignable = assignableRoles(viewer.role);

  // Only fetch what this role's visible tabs need.
  const open = await getOpenLocations();
  const users = roleCan.users ? visibleUsers(viewer, await listUsers()) : [];
  const pwView = roleCan.secrets ? await listUserPasswords() : null;

  const tabs: { id: string; label: string; panel: React.ReactNode }[] = [];

  if (roleCan.locations) {
    tabs.push({ id: "locations", label: "Locations", panel: (
      <section style={card}>
        <h3 style={h3}>Store locations</h3>
        <p style={note}>Checked = open. Unchecked stores are treated as closed and excluded from all dashboard data for everyone.</p>
        <form action={setOpenLocationsAction} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {LOCATIONS.map((l) => (
            <label key={l} style={chk}>
              <input type="checkbox" name="open" value={l} defaultChecked={open.includes(l)} /> {l}
            </label>
          ))}
          <button style={{ ...saveBtn, marginLeft: 6 }}>Save locations</button>
        </form>
      </section>
    ) });
  }

  if (roleCan.users) {
    tabs.push({ id: "users", label: "Users", panel: (
      <>
        <section style={card}>
          <h3 style={h3}>Users</h3>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--mu)", fontSize: 12, textTransform: "uppercase", letterSpacing: ".04em" }}>
                  <th style={th}>Name</th><th style={th}>Email</th><th style={th}>Role</th><th style={th}>Locations</th><th style={{ ...th, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <UserRow key={u.id} user={u} you={u.id === viewer.id}
                    canEdit={canEditUser(viewer, u)} canDelete={canDeleteUser(viewer, u)} canResetPw={roleCan.secrets}
                    password={pwView ? (pwView[u.id] ?? null) : undefined} roles={assignable} locations={LOCATIONS} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <AddUserForm roles={assignable} locations={LOCATIONS} />
      </>
    ) });
  }

  if (roleCan.mappings) {
    const [dims, g] = await Promise.all([getToastDimensions(), getGrouping()]);
    const chInit = {
      channelByMenu: Object.fromEntries(dims.menus.map((m) => [m, { a: g.channelByMenu[m]?.channel ?? defaultChannelOfMenu(m) }])),
      channelByDining: Object.fromEntries(dims.dining.map((d) => [d, { a: g.channelByDining[d]?.channel ?? defaultChannelOfDining(d) }])),
    };
    const catInit = { categoryByGroup: Object.fromEntries(dims.groups.map((gr) => [gr, { a: g.categoryByGroup[gr]?.category ?? defaultCategoryOfGroup(gr) }])) };
    const modTypeInit = { modifierTypeByGroup: Object.fromEntries(dims.modGroups.map((mg) => [mg, { a: g.modifierTypeByGroup[mg]?.type ?? defaultModTypeOfGroup(mg) }])) };
    tabs.push({ id: "grouping", label: "Grouping", panel: (
      <>
        {/* Channel is now classified by dining option, so the menu→channel editor is hidden.
            To restore it, add back `{ key: "channelByMenu", label: "Menus", values: dims.menus }`
            as the first section below. The engine still reads channelByMenu via chanOf for the
            Menu dropdown grouping + Entree Mix, falling back to built-in defaults meanwhile. */}
        <GroupingEditor
          title="Channels"
          note="Each row shows the channel it currently maps to — your saved mapping, or the built-in default the dashboard is built with. Edit any value and Save to update; clear a field to fall back to the built-in default. The same channel on multiple rows merges them (e.g. App Pickup + Curbside → In-store)."
          sections={[{ key: "channelByDining", label: "Dining options", values: dims.dining }]}
          initial={chInit} aLabel="Channel" suggestions={CHAN_SUGGEST} action={saveChannelsAction}
        />
        <GroupingEditor
          title="Categories"
          note="Each row shows the category it currently maps to — your saved mapping, or the built-in default. Edit any value and Save to update; clear a field to fall back to the built-in default."
          sections={[{ key: "categoryByGroup", label: "Menu groups", values: dims.groups }]}
          initial={catInit} aLabel="Category" suggestions={CAT_SUGGEST} action={saveCategoriesAction}
        />
        <GroupingEditor
          title="Modifier types"
          note="Groups the ~98 Toast modifier groups into high-level types (used by the Modifiers views' “By type” grouping). Each row shows the type it currently maps to — your saved mapping, or the built-in default. Edit and Save to update; clear a field to fall back to the default; type a new value to create a new type."
          sections={[{ key: "modifierTypeByGroup", label: "Modifier groups", values: dims.modGroups }]}
          initial={modTypeInit} aLabel="Type" suggestions={MODTYPE_SUGGEST} action={saveModTypesAction}
        />
      </>
    ) });
  }

  if (roleCan.budget) {
    const [budget, budgetLines] = await Promise.all([getBudget(), syncBudgetLinesWithToast()]);
    const budgetLocations = (open.length ? open : [...LOCATIONS]).filter((l) => (LOCATIONS as readonly string[]).includes(l));
    tabs.push({ id: "budget", label: "Budget", panel: (
      <BudgetEditor budget={budget} lines={budgetLines} locations={budgetLocations} action={saveBudgetAction} />
    ) });
  }

  return (
    <div style={{ minHeight: "100dvh", background: "var(--bg)", fontFamily: "var(--font-inter)", color: "var(--ink)" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 13, padding: "11px 20px", borderBottom: "1px solid var(--ln)", background: "var(--sf)" }}>
        <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--ac)" }} />
        <h1 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Admin settings</h1>
        <span style={{ fontSize: 12.5, color: "var(--mu)" }}>signed in as {viewer.name} · {roleLabel(viewer.role)}</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <a href="/" style={navLink}>← Dashboard</a>
          <form action={logout}><button style={navLink as React.CSSProperties}>Sign out</button></form>
        </div>
      </header>

      <main style={{ maxWidth: 1260, margin: "0 auto", padding: "16px 20px 40px" }}>
        <AdminTabs tabs={tabs} />
      </main>
    </div>
  );
}

const card: React.CSSProperties = { background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 10, padding: 15 };
const h3: React.CSSProperties = { fontSize: 15.5, fontWeight: 700, margin: "0 0 4px" };
const note: React.CSSProperties = { fontSize: 12.5, color: "var(--mu)", margin: "0 0 12px" };
const th: React.CSSProperties = { padding: "0 10px 7px" };
const navLink: React.CSSProperties = { fontSize: 12.5, fontWeight: 600, color: "var(--ink)", textDecoration: "none", background: "transparent", border: "1px solid var(--ln)", borderRadius: 7, padding: "5px 11px", cursor: "pointer" };
const chk: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, color: "var(--ink)", background: "var(--bg)", border: "1px solid var(--ln)", borderRadius: 7, padding: "6px 11px", cursor: "pointer" };
const saveBtn: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: "#fff", background: "var(--ac)", border: "none", borderRadius: 7, padding: "8px 15px", cursor: "pointer" };
