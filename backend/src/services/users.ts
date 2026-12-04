import { randomInt } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase.js";

// App users, managed by admins on the Users page. They live only in Supabase
// auth: the role is app_metadata.role (only the server can set it) and the
// display name is user_metadata.full_name. No role stored = developer.

export const ROLES = ["admin", "manager", "developer"] as const;
export type Role = (typeof ROLES)[number];

export type AppUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
  lastSignInAt: string | null;
};

export class UserNotFoundError extends Error {}
export class EmailTakenError extends Error {}
// Would leave the app without an admin, or an admin locking themselves out.
export class AdminRuleError extends Error {}

const roleOf = (user: User): Role => {
  const role = user.app_metadata?.role;
  return role === "admin" || role === "manager" ? role : "developer";
};

const toAppUser = (user: User): AppUser => ({
  id: user.id,
  email: (user.email ?? "").toLowerCase(),
  name: typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "",
  role: roleOf(user),
  createdAt: user.created_at,
  lastSignInAt: user.last_sign_in_at ?? null,
});

async function allUsers(): Promise<User[]> {
  const PER_PAGE = 1000; // the most Supabase returns at once
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw new Error(`Listing users failed: ${error.message}`);
    users.push(...data.users);
    if (data.users.length < PER_PAGE) break;
  }
  return users;
}

export async function listAppUsers(): Promise<AppUser[]> {
  return (await allUsers()).map(toAppUser).sort((a, b) => a.email.localeCompare(b.email));
}

async function findUser(id: string): Promise<User> {
  const { data, error } = await supabase.auth.admin.getUserById(id);
  if (error || !data.user) {
    if (!error || error.status === 404) throw new UserNotFoundError();
    throw new Error(`Loading the user failed: ${error.message}`);
  }
  return data.user;
}

// 16 letters and digits, no look-alikes (0/O, 1/l/I). Shown to the admin once.
export function generatePassword(): string {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 16 }, () => chars[randomInt(chars.length)]).join("");
}

// Creates a confirmed user (no email is sent). Returns the user and the
// generated password.
export async function createAppUser(input: { email: string; name: string; role: Role }) {
  const password = generatePassword();
  const { data, error } = await supabase.auth.admin.createUser({
    email: input.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: input.name },
    app_metadata: { role: input.role },
  });
  if (error || !data.user) {
    if (error?.code === "email_exists" || error?.status === 422) throw new EmailTakenError();
    throw new Error(`Creating the user failed: ${error?.message}`);
  }
  return { user: toAppUser(data.user), password };
}

async function otherAdminExists(exceptId: string): Promise<boolean> {
  return (await allUsers()).some((user) => user.id !== exceptId && roleOf(user) === "admin");
}

// Changes the name and/or role. Returns the user before and after.
export async function updateAppUser(
  id: string,
  actorId: string,
  changes: { name?: string; role?: Role },
): Promise<{ before: AppUser; after: AppUser }> {
  const current = await findUser(id);
  const before = toAppUser(current);
  if (changes.role && changes.role !== before.role && before.role === "admin") {
    if (id === actorId) throw new AdminRuleError("self");
    if (!(await otherAdminExists(id))) throw new AdminRuleError("last_admin");
  }
  const { data, error } = await supabase.auth.admin.updateUserById(id, {
    ...(changes.name !== undefined ? { user_metadata: { ...current.user_metadata, full_name: changes.name } } : {}),
    ...(changes.role ? { app_metadata: { ...current.app_metadata, role: changes.role } } : {}),
  });
  if (error || !data.user) throw new Error(`Updating the user failed: ${error?.message}`);
  return { before, after: toAppUser(data.user) };
}

// Sets a new random password and returns it. Sessions already open keep
// working until they expire; the user logs in with the new one next time.
export async function resetPassword(id: string): Promise<{ user: AppUser; password: string }> {
  const user = await findUser(id);
  const password = generatePassword();
  const { error } = await supabase.auth.admin.updateUserById(id, { password });
  if (error) throw new Error(`Resetting the password failed: ${error.message}`);
  return { user: toAppUser(user), password };
}

export async function deleteAppUser(id: string, actorId: string): Promise<AppUser> {
  if (id === actorId) throw new AdminRuleError("self");
  const user = await findUser(id);
  if (roleOf(user) === "admin" && !(await otherAdminExists(id))) throw new AdminRuleError("last_admin");
  // Their project memberships go with them.
  const members = await supabase.from("project_members").delete().eq("user_id", id);
  if (members.error) throw new Error(`Removing project memberships failed: ${members.error.message}`);
  const { error } = await supabase.auth.admin.deleteUser(id);
  if (error) throw new Error(`Deleting the user failed: ${error.message}`);
  return toAppUser(user);
}
