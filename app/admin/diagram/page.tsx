import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { muatKonfigDiagram } from "@/lib/diagram-db";
import Client from "./Client";

export const metadata = { title: "Pengaturan Diagram" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await readSession();
  if (!s) redirect("/login");
  if (s.peran !== "admin" && !menuSesi(s.peran, s.menu).includes("admin_diagram")) redirect("/dashboard");
  const konfig = await muatKonfigDiagram();
  return (<AppShell><main className="shell"><Client awal={konfig} /></main></AppShell>);
}
