import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import JudulHalaman from "@/components/JudulHalaman";
import PilihPeriode from "@/components/PilihPeriode";
import { readSession } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { periodeTersedia } from "@/lib/kpi";
import { toISODate } from "@/lib/format";
import { performanceReview, collectionChampion, otongToChampion, halfMonth, regularity, cakupanArea, areaPerNik } from "@/lib/performance";
import { insentifBtc } from "@/lib/insentif-btc";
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
  const [lingkup, areaMap] = await Promise.all([cakupanArea(s.nik, s.peran), areaPerNik()]);
  const [review0, champion0, otong0, hm0, progresif0, reg0] = await Promise.all([
    performanceReview(periode), collectionChampion(periode), otongToChampion(periode),
    halfMonth(periode), berjalan ? insentifBtc() : Promise.resolve(null),
    berjalan ? regularity(periode) : Promise.resolve(null),
  ]);

  // Pengguna Area hanya melihat PIC di areanya; Head Office/admin nasional.
  const boleh = (nik: string) => lingkup.nasional || (!!lingkup.area && areaMap[nik] === lingkup.area);
  const review = { ...review0, baris: review0.baris.filter((b) => boleh(b.nik)) };
  const champion = champion0.filter((c) => lingkup.nasional || c.level === "Nasional" || boleh(c.nik));
  const otong = otong0.filter((o) => boleh(o.nik));
  const hm = { ...hm0, baris: hm0.baris.filter((b) => boleh(b.nik)) };
  const progresif = progresif0?.filter((b) => boleh(b.nik)) ?? null;
  const reg = reg0 ? { ...reg0, baris: reg0.baris.filter((b) => boleh(b.nik)) } : null;
  const areaTampil = Object.fromEntries(Object.entries(areaMap).filter(([n]) => boleh(n)));

  return (
    <AppShell>
      <main className="shell">
        <JudulHalaman judul="Performance Review"
                      aksi={<PilihPeriode daftar={daftar} aktif={periode} />} />
        <Client periode={periode} nasional={lingkup.nasional} areaUser={lingkup.area} areaMap={areaTampil} review={review} champion={champion} otong={otong} hm={hm} progresif={progresif} reg={reg} />
      </main>
    </AppShell>
  );
}
