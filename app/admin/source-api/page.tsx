import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import Client from "./Client";

export const metadata = { title: "Source API" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ kode?: string }> }) {
  const s = await readSession();
  if (!s) redirect("/login");
  if (s.peran !== "admin" && !menuSesi(s.peran, s.menu).includes("admin_source_api")) redirect("/dashboard");
  const { kode } = await searchParams;
  return (<AppShell><main className="shell"><Client kodeAwal={kode ?? null} /></main></AppShell>);
}
