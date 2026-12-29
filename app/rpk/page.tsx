import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import Ikon from "@/components/Ikon";
import { HttpError } from "@/lib/auth";
import { aksesRpk, muatLembar } from "@/lib/rpk-db";
import RpkClient from "./RpkClient";

export const metadata = { title: "Rencana Penanganan Kontrak" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ cabang?: string }> }) {
  const a = await aksesRpk().catch((e) => { if (e instanceof HttpError) return e; throw e; });
  if (a instanceof HttpError) {
    if (a.status === 401) redirect("/login");
    return <Pesan judul={a.message} />;
  }
  const { cabang: minta } = await searchParams;
  const cabang = a.bolehIsi ? a.cabang : a.pilihan.find((c) => c === minta) ?? a.pilihan[0];
  if (!cabang) return <Pesan judul="Cabang akun Anda belum diatur" isi="Hubungi admin untuk mengisinya di Pengguna & Akses." />;
  const lembar = await muatLembar(cabang);
  return (
    <AppShell>
      <main className="rpk-halaman">
        <RpkClient key={cabang} awal={lembar} bolehIsi={a.bolehIsi} pilihan={a.pilihan} />
      </main>
    </AppShell>
  );
}

function Pesan({ judul, isi }: { judul: string; isi?: string }) {
  return (
    <AppShell><main className="shell"><div className="sd-kosong"><Ikon nama="lock" ukuran={28} /><b>{judul}</b>{isi && <span className="muted">{isi}</span>}</div></main></AppShell>
  );
}
