import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { labelBulan } from "@/lib/laporan-indikator";
import Client from "./Client";

export const metadata = { title: "Data Penyelesaian" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await readSession();
  if (!s) redirect("/login");
  if (s.peran !== "admin" && !menuSesi(s.peran, s.menu).includes("admin_penyelesaian")) redirect("/dashboard");
  const berjalan = periodeBerjalan();
  // Periode berjalan, satu bulan ke depan, dan 11 bulan ke belakang.
  const [y, m] = berjalan.split("-").map(Number);
  const opsi = Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + 1 - i, 1));
    const p = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
    return { nilai: p, label: `${labelBulan(p)}${p === berjalan ? " · berjalan" : ""}` };
  });
  return (<AppShell><main className="shell"><Client periodeAwal={berjalan} periodeOpsi={opsi} /></main></AppShell>);
}
