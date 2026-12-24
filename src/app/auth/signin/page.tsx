import { configured, signIn, auth } from "@/auth";
import { redirect } from "next/navigation";
import Login from "./login";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (configured && (await auth())?.user) redirect("/app");
  async function login() {
    "use server";
    if (configured) await signIn("google", { redirectTo: "/app" });
  }
  return <Login enabled={configured} login={login} />;
}
