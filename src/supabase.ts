// Launch Bangladesh accounts — Supabase Auth (email + password), direct.
//
// The standalone site talks to Supabase directly from the browser using the
// publishable (anon) key from the environment. Row Level Security in
// supabase/setup.sql is the protection; no service-role/secret key exists
// anywhere in this project.
//
// Roles: the Super Admin is exactly one email (ADMIN_EMAIL). Everyone else
// registers as a passenger or a launch company; a company stays "pending"
// until the Super Admin approves it (profile row in Supabase, created by the
// signup trigger in setup.sql).
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
  | string
  | undefined;

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** The one Super Admin account. Nobody can self-select this role. */
export const ADMIN_EMAIL = "sajid242-15-137@diu.edu.bd";

let client: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (!supabaseConfigured) {
    throw new Error(
      "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see .env.example).",
    );
  }
  client ??= createClient(SUPABASE_URL as string, SUPABASE_KEY as string);
  return client;
}

export type AccountRole = "passenger" | "company" | "admin";
export type CompanyStatus = "pending" | "approved" | "rejected" | "";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: AccountRole;
  companyName: string;
  companyStatus: CompanyStatus;
  /** True when the Supabase profile row was read (approval source). */
  profileReady: boolean;
  accessToken: string;
}

export class AuthError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

let cachedToken = "";
/** Current access token (empty when signed out); kept for API compatibility. */
export function currentAccessToken(): string {
  return cachedToken;
}

async function toAuthUser(user: User): Promise<AuthUser> {
  const email = (user.email ?? "").trim().toLowerCase();
  const meta = user.user_metadata ?? {};
  const metaName = typeof meta.full_name === "string" ? meta.full_name : "";
  const { data: sessionData } = await db().auth.getSession();
  cachedToken = sessionData.session?.access_token ?? "";
  if (email === ADMIN_EMAIL) {
    return {
      id: user.id, email, name: metaName || "Super Admin", role: "admin",
      companyName: "", companyStatus: "", profileReady: true,
      accessToken: cachedToken,
    };
  }
  try {
    const { data: row } = await db()
      .from("profiles")
      .select("full_name, role, company_name, company_status")
      .eq("id", user.id)
      .maybeSingle();
    if (row) {
      const role: AccountRole = row.role === "company" ? "company" : "passenger";
      return {
        id: user.id, email,
        name: (row.full_name as string) || metaName,
        role,
        companyName: (row.company_name as string) ?? "",
        companyStatus: role === "company"
          ? (row.company_status === "approved" ? "approved"
            : row.company_status === "rejected" ? "rejected" : "pending")
          : "",
        profileReady: true,
        accessToken: cachedToken,
      };
    }
  } catch { /* profile table not ready yet — metadata fallback below */ }
  const role: AccountRole = meta.role === "company" ? "company" : "passenger";
  return {
    id: user.id, email, name: metaName, role,
    companyName: typeof meta.company_name === "string" ? meta.company_name : "",
    companyStatus: role === "company" ? "pending" : "",
    profileReady: false,
    accessToken: cachedToken,
  };
}

/** Restore the signed-in user on load (Supabase refreshes the token). */
export async function restoreUser(): Promise<AuthUser | null> {
  if (!supabaseConfigured) return null;
  try {
    const { data, error } = await db().auth.getUser();
    if (error || !data.user) {
      cachedToken = "";
      return null;
    }
    return await toAuthUser(data.user);
  } catch {
    return null;
  }
}

export async function signIn(email: string, password: string): Promise<AuthUser> {
  const { data, error } = await db().auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.user) {
    throw new AuthError(
      error?.code ?? "network",
      error?.message ?? "Network problem — check your connection and try again.",
    );
  }
  return toAuthUser(data.user);
}

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
  role: "passenger" | "company";
  companyName: string;
}): Promise<{ user: AuthUser | null; needsEmailConfirm: boolean }> {
  const { data, error } = await db().auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: {
        full_name: input.name.trim(),
        role: input.role,
        company_name: input.role === "company" ? input.companyName.trim() : "",
      },
    },
  });
  if (error) {
    throw new AuthError(error.code ?? "network", error.message);
  }
  if (!data.session || !data.user) {
    // Email confirmation is on: account created, login after confirming.
    return { user: null, needsEmailConfirm: true };
  }
  return { user: await toAuthUser(data.user), needsEmailConfirm: false };
}

export async function signOut(): Promise<void> {
  cachedToken = "";
  try {
    await db().auth.signOut();
  } catch { /* already signed out locally */ }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await db().auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
  );
  if (error) throw new AuthError(error.code ?? "network", error.message);
}

/** Re-read role/approval status (e.g. after the Super Admin decides). */
export async function refreshUser(): Promise<AuthUser | null> {
  return restoreUser();
}

export interface CompanyProfile {
  id: string;
  email: string;
  fullName: string;
  companyName: string;
  companyStatus: string;
  createdAt: string;
}

/** Super Admin: every registered company account (RLS allows admin only). */
export async function listCompanyProfiles(_token: string): Promise<CompanyProfile[]> {
  try {
    const { data, error } = await db()
      .from("profiles")
      .select("id, email, full_name, company_name, company_status, created_at")
      .eq("role", "company")
      .order("created_at", { ascending: false });
    if (error || !data) return [];
    return data.map((r) => ({
      id: r.id as string,
      email: (r.email as string) ?? "",
      fullName: (r.full_name as string) ?? "",
      companyName: (r.company_name as string) ?? "",
      companyStatus: (r.company_status as string) ?? "pending",
      createdAt: (r.created_at as string) ?? "",
    }));
  } catch {
    return [];
  }
}

/** Super Admin decision on a company account (RLS allows admin only). */
export async function decideCompanyProfile(
  _token: string,
  profileId: string,
  status: "approved" | "rejected",
): Promise<boolean> {
  try {
    const { data, error } = await db()
      .from("profiles")
      .update({ company_status: status })
      .eq("id", profileId)
      .select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}
