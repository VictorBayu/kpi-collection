import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { susunanTerkini } from "@/lib/menu-db";
import Client from "./Client";

export const metadata = { title: "Master Menu" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await readSession();
  if (!s) redirect("/login");
  if (s.peran !== "admin" && !menuSesi(s.peran, s.menu).includes("admin_master_menu")) redirect("/dashboard");
  return (<AppShell><main className="shell"><Client awal={await susunanTerkini()} /></main></AppShell>);
}
