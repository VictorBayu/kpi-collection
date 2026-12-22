import Link from "next/link";
import { siapDiajukan } from "@/lib/penyelesaian-validasi";
import { namaPeriode, namaTahap, rentangTgl, rp, toISODate } from "@/lib/format";

/** Pengingat tahap yang sudah siap diajukan PIC, selain yang sedang dibuka. */
export default async function SiapDiajukan({ nik, kecuali }: { nik: string; kecuali?: string }) {
  const daftar = (await siapDiajukan(nik)).map((r) => ({ ...r, periode: toISODate(r.periode), total: Number(r.total) })).filter((r) => r.periode !== kecuali);
  return daftar.map((r) => (
    <div className="alert-box info mb" key={`${r.periode}-${r.tahap}`}>
      <span className="alert-ikon">i</span>
      <span>Insentif penyelesaian {namaPeriode(r.periode)}{r.dari && r.sampai ? ` ${namaTahap(r.tahap)} (${rentangTgl(r.dari, r.sampai)})` : ""} sebesar <b>{rp(r.total)}</b> siap diajukan. <Link className="lnk" href={`/dashboard?periode=${r.periode}`}>Periksa dan ajukan</Link></span>
    </div>
  ));
}
