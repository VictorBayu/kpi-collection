import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { daftarPeriodeIndikator } from "@/lib/periode-indikator";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { muatTarget } from "@/lib/target-indikator-db";
import { labelBulan } from "@/lib/laporan-indikator";
import Client from "./Client";

export const metadata = { title: "Target Indicator" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await readSession();
  if (!s) redirect("/login");
  if (s.peran !== "admin" && !menuSesi(s.peran, s.menu).includes("admin_target_indikator")) redirect("/dashboard");
  const daftar = await daftarPeriodeIndikator();
  const berjalan = periodeBerjalan();
  const periode = daftar.some((p) => p.periode === berjalan) ? berjalan : (daftar[0]?.periode ?? berjalan);
  const target = await muatTarget(periode);
  const opsi = daftar.map((p) => ({ nilai: p.periode, label: `${labelBulan(p.periode)}${p.periode === berjalan ? " · berjalan" : ""}` }));
  return (<AppShell><main className="shell"><Client awal={target} periodeAwal={periode} berjalan={berjalan} periodeOpsi={opsi} /></main></AppShell>);
}
