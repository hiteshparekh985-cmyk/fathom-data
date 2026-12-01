import { redirect } from "next/navigation";

// The proxy sends logged-out visitors to /login before this runs.
export default function Home() {
  redirect("/dashboard");
}
