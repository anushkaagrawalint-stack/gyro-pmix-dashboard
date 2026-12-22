import crypto from "node:crypto";
import { db } from "./db";
import { LOCATIONS } from "./locations";
import { type Role, isLocationScoped } from "./roles";
export type { Role };

// ─────────────────────────────────────────────────────────────────────────────
// User store — the existing public.users table in Neon:
//   u_id uuid, user_name, user_email, password_salt, password_hash,
//   location text[], access (= role), last_update, user_created, last_login
// Seeds the 3 dummy users on first use if the table is empty. Works on Vercel
// (no file writes). Function signatures match the previous store.
// ─────────────────────────────────────────────────────────────────────────────

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  locations: string[];
  createdAt: string;
  createdBy: string | null;
};
export type PublicUser = User;

// App role == DB access value 1:1 now. Legacy rows (pre-Dec-2026) used "owner"/"store_manager";
// doInit() migrates them, and toAppRole maps any that slip through until it runs.
function toDbAccess(role: Role): string {
  return role;
}
function toAppRole(access: string): Role {
  if (access === "owner") return "super_admin";
  if (access === "store_manager") return "franchise_manager";
  return access as Role;
}

// ── password hashing (scrypt; salt + hash stored in separate columns) ──
function makeHash(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString("hex") };
}
function verifyHash(password: string, salt: string, hash: string): boolean {
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

// ── reversible password-at-rest (admin-view feature) ──────────────────────────
// The hash above is still the source of truth for LOGIN. Separately, we keep an
// AES-256-GCM encrypted copy so a Kutlerri Admin can view the password in the panel.
// The vault key is PASSWORD_VAULT_KEY (PMIX-local; independent of WBR's own vault) — it
// falls back to SESSION_SECRET, then a dev default, so existing copies stay readable if
// PASSWORD_VAULT_KEY is unset. The copy IS recoverable by the app holding the key — a
// deliberate trade-off the owner chose (matches WBR's approach). NOTE: setting
// PASSWORD_VAULT_KEY to a NEW value makes copies written under the old key unreadable
// (they show "reset to capture" until the password is next set/reset); set it to the
// current SESSION_SECRET value for zero disruption, or rotate intentionally.
let encKeyCache: Buffer | null = null;
function encKey(): Buffer {
  if (!encKeyCache) {
    const v = process.env.PASSWORD_VAULT_KEY;
    const s = process.env.SESSION_SECRET;
    const secret = v && v.length >= 16 ? v : (s && s.length >= 16 ? s : "dev-insecure-session-secret-change-me");
    encKeyCache = crypto.scryptSync(secret, "gyro-pw-enc-v1", 32);
  }
  return encKeyCache;
}
function encPw(password: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const ct = Buffer.concat([c.update(password, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}
function decPw(enc: string | null | undefined): string | null {
  if (!enc) return null;
  try {
    const b = Buffer.from(enc, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", encKey(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null; // unreadable (e.g. SESSION_SECRET changed since it was stored)
  }
}

// ── one-time create-if-missing + seed (idempotent) ──
let initPromise: Promise<void> | null = null;
function ensureInit(): Promise<void> {
  if (!initPromise) initPromise = doInit().catch((e) => { initPromise = null; throw e; });
  return initPromise;
}
async function doInit(): Promise<void> {
  const pool = db();
  // fallback for a fresh database; the existing public.users is left untouched
  await pool.query(`CREATE TABLE IF NOT EXISTS public.users (
    u_id uuid PRIMARY KEY,
    user_name text NOT NULL,
    user_email text NOT NULL,
    password_salt text NOT NULL,
    password_hash text NOT NULL,
    location text[] NOT NULL DEFAULT '{}',
    access text NOT NULL,
    last_update timestamptz NOT NULL DEFAULT now(),
    user_created timestamptz NOT NULL DEFAULT now(),
    last_login timestamptz
  )`);
  // one account per email (prevents duplicate seeds under concurrency)
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uidx ON public.users (lower(user_email))`).catch(() => {});
  // encrypted-at-rest password copy for the admin-view feature (nullable; old rows stay null)
  await pool.query(`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password_enc text`).catch(() => {});
  // ── role-model migration (Dec 2026): owner -> super_admin, store_manager -> franchise_manager;
  //    plus the new corporate_admin / general_manager roles. Drop whatever CHECK constraint restricts
  //    "access" (it forbids the new values), migrate existing rows, then add the updated constraint.
  const cons = await pool.query<{ conname: string }>(
    `SELECT conname FROM pg_constraint WHERE conrelid='public.users'::regclass AND contype='c' AND pg_get_constraintdef(oid) ILIKE '%access%'`
  ).then((r) => r.rows).catch(() => []);
  for (const c of cons) await pool.query(`ALTER TABLE public.users DROP CONSTRAINT IF EXISTS "${c.conname}"`).catch(() => {});
  await pool.query(`UPDATE public.users SET access='super_admin' WHERE access='owner'`).catch(() => {});
  await pool.query(`UPDATE public.users SET access='franchise_manager' WHERE access='store_manager'`).catch(() => {});
  await pool.query(`ALTER TABLE public.users ADD CONSTRAINT users_access_chk CHECK (access IN ('admin','super_admin','corporate_admin','franchise_manager','general_manager'))`).catch(() => {});
  const seed = [
    { email: "admin@kutlerri.ai", name: "Kutlerri Admin", role: "admin", pw: "admin@123", locs: [...LOCATIONS] },
    { email: "owner@kutlerri.ai", name: "Super Admin", role: "super_admin", pw: "owner@123", locs: [...LOCATIONS] },
    { email: "manager@kutlerri.ai", name: "Franchise Manager", role: "franchise_manager", pw: "manager@123", locs: ["Fondren", "Richmond", "Katy"] },
  ];
  // idempotent: add only the seed users that aren't present yet
  for (const s of seed) {
    const { salt, hash } = makeHash(s.pw);
    await pool.query(
      `INSERT INTO public.users (u_id, user_name, user_email, password_salt, password_hash, password_enc, location, access, last_update, user_created)
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,now(),now()
       WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE lower(user_email)=lower($3))`,
      [crypto.randomUUID(), s.name, s.email, salt, hash, encPw(s.pw), s.locs, toDbAccess(s.role as Role)]
    ).catch(() => {});
    // Backfill the viewable copy for an existing seed account ONLY if its password is still the
    // default (hash matches) and no copy is stored yet — never overwrites a changed password.
    const ex = await pool.query<{ password_salt: string; password_hash: string; password_enc: string | null }>(
      `SELECT password_salt, password_hash, password_enc FROM public.users WHERE lower(user_email)=lower($1)`, [s.email]
    ).then((r) => r.rows[0]).catch(() => undefined);
    if (ex && !ex.password_enc && verifyHash(s.pw, ex.password_salt, ex.password_hash)) {
      await pool.query(`UPDATE public.users SET password_enc=$2 WHERE lower(user_email)=lower($1)`, [s.email, encPw(s.pw)]).catch(() => {});
    }
  }
}

type Row = { u_id: string; user_name: string; user_email: string; password_salt: string; password_hash: string; location: string[]; access: string; user_created: string };
const toPublic = (r: Row): PublicUser => ({
  id: r.u_id, email: r.user_email, name: r.user_name, role: toAppRole(r.access),
  locations: r.location ?? [], createdAt: new Date(r.user_created).toISOString(), createdBy: null,
});

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ensureInit();
  const r = await db().query(sql, params);
  return r.rows as T[];
}

// ── reads ──
export async function listUsers(): Promise<PublicUser[]> {
  return (await query<Row>(`SELECT * FROM public.users ORDER BY user_created`)).map(toPublic);
}
export async function findById(id: string): Promise<PublicUser | null> {
  const r = await query<Row>(`SELECT * FROM public.users WHERE u_id=$1`, [id]);
  return r[0] ? toPublic(r[0]) : null;
}
export async function verifyCredentials(email: string, password: string): Promise<PublicUser | null> {
  const r = await query<Row & { password_enc: string | null }>(`SELECT * FROM public.users WHERE lower(user_email)=lower($1)`, [email.trim()]);
  const row = r[0];
  if (!row || !verifyHash(password, row.password_salt, row.password_hash)) return null;
  // Capture-on-login (WBR-style): we hold the real password here only to verify it. If the
  // admin-viewable copy is missing or no longer decrypts to this password, (re)seal it now — so a
  // Kutlerri Admin ends up able to see EVERY active user, not only ones created/reset in-app.
  if (decPw(row.password_enc) !== password) {
    await db().query(`UPDATE public.users SET password_enc=$2 WHERE u_id=$1`, [row.u_id, encPw(password)]).catch(() => {});
  }
  await db().query(`UPDATE public.users SET last_login=now() WHERE u_id=$1`, [row.u_id]).catch(() => {});
  return toPublic(row);
}

// ── writes ──
export async function createUser(input: {
  // The action layer restricts which roles a viewer may actually assign (assignableRoles).
  email: string; name: string; role: Role; password: string; locations?: string[]; createdBy: string;
}): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  const dup = await query<{ u_id: string }>(`SELECT u_id FROM public.users WHERE lower(user_email)=$1`, [email]);
  if (dup[0]) throw new Error("A user with that email already exists.");
  const locs = isLocationScoped(input.role) ? (input.locations ?? []).filter((l) => (LOCATIONS as readonly string[]).includes(l)) : [...LOCATIONS];
  if (isLocationScoped(input.role) && locs.length === 0) throw new Error("This manager must have at least one location.");
  const { salt, hash } = makeHash(input.password);
  const r = await query<Row>(
    `INSERT INTO public.users (u_id, user_name, user_email, password_salt, password_hash, password_enc, location, access, last_update, user_created)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),now()) RETURNING *`,
    [crypto.randomUUID(), input.name.trim() || email, email, salt, hash, encPw(input.password), locs, toDbAccess(input.role)]
  );
  return toPublic(r[0]);
}

// id -> plaintext password (decrypted), for the admin-only view. null where no copy exists
// (old accounts whose password was never set/reset since this feature was added).
export async function listUserPasswords(): Promise<Record<string, string | null>> {
  const rows = await query<{ u_id: string; password_enc: string | null }>(`SELECT u_id, password_enc FROM public.users`);
  const out: Record<string, string | null> = {};
  for (const r of rows) out[r.u_id] = decPw(r.password_enc);
  return out;
}

export async function deleteUser(id: string): Promise<void> {
  const r = await query<Row>(`SELECT access FROM public.users WHERE u_id=$1`, [id]);
  if (!r[0]) throw new Error("User not found.");
  if (toAppRole(r[0].access) === "admin") throw new Error("The admin account cannot be deleted.");
  await query(`DELETE FROM public.users WHERE u_id=$1`, [id]);
}

// Password-only reset. Unlike updateUser, this is allowed for the admin account too — the admin
// panel gates it to admin viewers + internal accounts. Touches only salt/hash.
export async function setUserPassword(id: string, password: string): Promise<void> {
  const r = await query<Row>(`SELECT u_id FROM public.users WHERE u_id=$1`, [id]);
  if (!r[0]) throw new Error("User not found.");
  const { salt, hash } = makeHash(password);
  await query(`UPDATE public.users SET password_salt=$2, password_hash=$3, password_enc=$4, last_update=now() WHERE u_id=$1`, [id, salt, hash, encPw(password)]);
}

export async function setManagerLocations(id: string, locations: string[]): Promise<void> {
  const r = await query<Row>(`SELECT access FROM public.users WHERE u_id=$1`, [id]);
  if (!r[0]) throw new Error("User not found.");
  if (!isLocationScoped(toAppRole(r[0].access))) throw new Error("Only Franchise/General Managers have per-location access.");
  const locs = locations.filter((l) => (LOCATIONS as readonly string[]).includes(l));
  if (locs.length === 0) throw new Error("This manager must have at least one location.");
  await query(`UPDATE public.users SET location=$2, last_update=now() WHERE u_id=$1`, [id, locs]);
}

export async function updateUser(
  id: string,
  patch: { name?: string; email?: string; role?: Role; password?: string; locations?: string[] }
): Promise<PublicUser> {
  const cur = (await query<Row>(`SELECT * FROM public.users WHERE u_id=$1`, [id]))[0];
  if (!cur) throw new Error("User not found.");
  if (toAppRole(cur.access) === "admin") throw new Error("The admin account cannot be edited here.");

  const name = patch.name?.trim() || cur.user_name;
  let email = cur.user_email;
  if (patch.email !== undefined && patch.email.trim()) {
    email = patch.email.trim().toLowerCase();
    if (email !== cur.user_email) {
      const dup = await query<{ u_id: string }>(`SELECT u_id FROM public.users WHERE lower(user_email)=$1 AND u_id<>$2`, [email, id]);
      if (dup[0]) throw new Error("A user with that email already exists.");
    }
  }
  const role: Role = patch.role ?? toAppRole(cur.access);
  const locations = !isLocationScoped(role) ? [...LOCATIONS] : (patch.locations ? patch.locations.filter((l) => (LOCATIONS as readonly string[]).includes(l)) : cur.location);
  if (isLocationScoped(role) && locations.length === 0) throw new Error("This manager must have at least one location.");

  if (patch.password) {
    const { salt, hash } = makeHash(patch.password);
    const r = await query<Row>(
      `UPDATE public.users SET user_name=$2, user_email=$3, access=$4, password_salt=$5, password_hash=$6, password_enc=$8, location=$7, last_update=now() WHERE u_id=$1 RETURNING *`,
      [id, name, email, toDbAccess(role), salt, hash, locations, encPw(patch.password)]
    );
    return toPublic(r[0]);
  }
  const r = await query<Row>(
    `UPDATE public.users SET user_name=$2, user_email=$3, access=$4, location=$5, last_update=now() WHERE u_id=$1 RETURNING *`,
    [id, name, email, toDbAccess(role), locations]
  );
  return toPublic(r[0]);
}
