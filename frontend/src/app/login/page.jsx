import { login } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }) {
  const { changed } = await searchParams;
  return <AuthForm action={login} notice={changed && "Password changed. Log in with your new password."} />;
}
