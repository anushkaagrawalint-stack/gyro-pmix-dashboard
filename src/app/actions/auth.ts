"use server";

import { redirect } from "next/navigation";
import { verifyCredentials } from "@/lib/users";
import { setSessionCookie, clearSessionCookie } from "@/lib/auth";
import { requestReset, verifyReset } from "@/lib/passwordReset";

export type LoginState = { error?: string } | undefined;
export type ResetState = { error?: string; ok?: string; sent?: boolean; done?: boolean } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "") || "/";

  if (!email || !password) return { error: "Enter your email and password." };

  const user = await verifyCredentials(email, password);
  if (!user) return { error: "Incorrect email or password." };

  await setSessionCookie(user);
  // Only allow same-site relative redirects.
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}

// Step 1: request an OTP. Always reports the same thing, whether or not the email exists.
export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email.includes("@")) return { error: "Enter a valid email." };
  try {
    await requestReset(email);
  } catch {
    // swallow — never reveal whether the email exists / what failed
  }
  return { sent: true, ok: "If that email has an account, a 6-digit code is on its way. Enter it below." };
}

// Step 2: verify the OTP and set the new password.
export async function resetPasswordWithOtp(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password !== confirm) return { sent: true, error: "Passwords don't match." };
  const res = await verifyReset(email, code, password);
  if (!res.ok) return { sent: true, error: res.error };
  return { done: true, ok: "Password updated. You can sign in now." };
}
