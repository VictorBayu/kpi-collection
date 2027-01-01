import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import Ikon from "@/components/Ikon";
import { HttpError } from "@/lib/auth";
import { aksesRpk, daftarKelompok, kelompokAkses, muatLembar, pilihKelompok, settingRpk } from "@/lib/rpk-db";
import RpkClient from "./RpkClient";
import NasionalClient from "./NasionalClient";

export const metadata = { title: "Rencana Penanganan Kontrak" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ cabang?: string; tampil?: string; rpk?: string }> }) {
  const a = await aksesRpk().catch((e) => { if (e instanceof HttpError) return e; throw e; });
  if (a instanceof HttpError) {
    if (a.status === 401) redirect("/login");
    return <Pesan judul={a.message} />;
  }
  const { cabang: minta, tampil, rpk } = await searchParams;
  const semua = await daftarKelompok();
  const ringkas = (k: typeof semua) => k.map(({ id, nama }) => ({ id: String(id), nama }));
  // BCH mendarat di lembarnya sendiri, pemantau di gabungan nasional.
  if (a.nasional && (tampil === "nasional" || (!a.bolehIsi && !minta && tampil !== "cabang"))) {
    return <AppShell><main className="rpk-halaman"><NasionalClient warnaRumus={(await settingRpk()).tampilan.warnaRumus} kelompok={ringkas(semua)} labelCabang={a.bolehIsi ? a.cabang ?? "Cabang saya" : "Per cabang"} /></main></AppShell>;
  }
  const cabang = a.bolehIsi ? a.cabang : a.pilihan.find((c) => c === minta) ?? a.pilihan[0];
  if (!cabang) return <Pesan judul="Cabang akun Anda belum diatur" isi="Hubungi admin untuk mengisinya di Pengguna & Akses." />;
  const boleh = kelompokAkses(a, semua);
  if (!boleh.length) return <Pesan judul={`Jabatan ${a.jabatan} belum masuk RPK mana pun`} isi="Hubungi admin untuk mengaturnya di CRUD Kolom RPK." />;
  const dipilih = pilihKelompok(boleh, rpk);
  const lembar = await muatLembar(cabang, dipilih);
  return (
    <AppShell>
      <main className="rpk-halaman">
        <RpkClient key={cabang + dipilih.map((k) => "|" + k.id).join("")} awal={lembar} kelompok={ringkas(boleh)} rpk={dipilih.length === 1 && boleh.length > 1 ? String(dipilih[0].id) : ""} saya={a.nama} bolehIsi={a.bolehIsi} pilihan={a.pilihan} nasional={a.nasional} />
      </main>
    </AppShell>
  );
}

function Pesan({ judul, isi }: { judul: string; isi?: string }) {
  return (
    <AppShell><main className="shell"><div className="sd-kosong"><Ikon nama="lock" ukuran={28} /><b>{judul}</b>{isi && <span className="muted">{isi}</span>}</div></main></AppShell>
  );
}
