import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import JudulHalaman from "@/components/JudulHalaman";
import PilihPeriode from "@/components/PilihPeriode";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { periodeTersedia } from "@/lib/kpi";
import { toISODate } from "@/lib/format";
import { performanceReview, collectionChampion, otongToChampion, halfMonth, progresifBtc, regularity } from "@/lib/performance";
import Client from "./Client";

export const metadata = { title: "Performance Review" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  const s = await readSession();
  if (!s) redirect("/login");
  if (s.peran !== "admin" && !menuSesi(s.peran, s.menu).includes("admin_performance")) redirect("/dashboard");

  const daftar = (await periodeTersedia()).map((p) => toISODate(p.periode));
  const sp = await searchParams;
  const periode = daftar.find((p) => p === sp.periode) ?? daftar[0];

  if (!periode) {
    return (<AppShell><main className="shell"><div className="card card-pad narrow mt"><h2>Belum ada data KPI</h2></div></main></AppShell>);
  }

  const berjalan = periode === daftar[0];
  const [review, champion, otong, hm, progresif, reg] = await Promise.all([
    performanceReview(periode), collectionChampion(periode), otongToChampion(periode),
    halfMonth(periode), berjalan ? progresifBtc() : Promise.resolve(null),
    berjalan ? regularity(periode) : Promise.resolve(null),
  ]);

  return (
    <AppShell>
      <main className="shell">
        <JudulHalaman eyebrow="Pemantauan · SE KPI Rev 26" judul="Performance Review"
                      aksi={<PilihPeriode daftar={daftar} aktif={periode} />} />
        <Client review={review} champion={champion} otong={otong} hm={hm} progresif={progresif} reg={reg} />
      </main>
    </AppShell>
  );
}
