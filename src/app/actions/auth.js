"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { logAuthEvent, logFailedLogin } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";

// Every action returns { error?, message?, email } so the form can show the
// result and keep the email filled in.

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(72),
});

const signupSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(72, "Password must be at most 72 characters."),
});

function credentials(formData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

export async function login(_prev, formData) {
  const input = credentials(formData);
  const parsed = loginSchema.safeParse(input);
  // Same message for every failure, so nobody can test which emails exist.
  if (!parsed.success) return { error: "Invalid email or password.", email: input.email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await logFailedLogin(parsed.data.email);
    if (error.code === "email_not_confirmed") {
      return { error: "Please confirm your email first. Check your inbox.", email: input.email };
    }
    return { error: "Invalid email or password.", email: input.email };
  }
  await logAuthEvent("login", data.session?.access_token);
  redirect("/dashboard");
}

export async function signup(_prev, formData) {
  const input = credentials(formData);
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: input.email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp(parsed.data);
  if (error) {
    let message = "Could not create the account. Please try again.";
    if (error.code === "weak_password") message = "Please choose a stronger password.";
    if (error.code === "over_email_send_rate_limit") message = "Too many attempts. Please try again later.";
    return { error: message, email: input.email };
  }

  // Email confirmation is off in Supabase: the user is logged in right away.
  // (With it on there is no session yet; Supabase's own logs have the signup.)
  if (data.session) {
    await logAuthEvent("signup", data.session.access_token);
    redirect("/dashboard");
  }
  return { message: "Check your email to confirm your account, then log in.", email: "" };
}

export async function logout() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  await logAuthEvent("logout", data.session?.access_token);
  // "local": log out this browser only. The default would also end the
  // sessions of every other browser and device using the same account.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

const passwordSchema = z.object({
  current: z.string().min(1).max(72),
  password: signupSchema.shape.password,
  confirm: z.string(),
});

// Changes the logged-in user's password. The current password is asked for
// again, so an unattended, logged-in browser is not enough to take over the
// account. Returns { error? , message? }.
export async function changePassword(_prev, formData) {
  const parsed = passwordSchema.safeParse({
    current: String(formData.get("current") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirm: String(formData.get("confirm") ?? ""),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue.path[0] === "password" ? issue.message : "Fill in all three fields." };
  }
  const { current, password, confirm } = parsed.data;
  if (password !== confirm) return { error: "The new passwords do not match." };
  if (password === current) return { error: "The new password must be different from the current one." };

  const user = await getCurrentUser();
  const supabase = await createClient();

  const check = await supabase.auth.signInWithPassword({ email: user.email, password: current });
  if (check.error) {
    if (check.error.status === 429) return { error: "Too many attempts. Please try again later." };
    return { error: "The current password is not correct." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "weak_password") return { error: "Please choose a stronger password." };
    if (error.code === "same_password") return { error: "The new password must be different from the current one." };
    return { error: "Could not change the password. Please try again." };
  }

  // Whoever was logged in elsewhere with the old password has to log in again.
  await supabase.auth.signOut({ scope: "others" });
  const { data: now } = await supabase.auth.getSession();
  await logAuthEvent("password_changed", now.session?.access_token);
  return { message: "Your password has been changed. Other devices have been logged out." };
}
