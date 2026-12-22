"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { rp, namaPeriode, namaTahap, rentangTgl } from "@/lib/format";
import type { KontrakPic, PenyelesaianPic as Data, TahapPic } from "@/lib/penyelesaian-pic";
import { Kontrak, STATUS_PERIODE, jam, n } from "./PenyelesaianRincian";

type Isi = { t: TahapPic; baris: { k: KontrakPic; nominal: number; ket?: string }[]; kurang: number };
const total = (x: Isi) => x.baris.reduce((a, b) => a + (b.k.validasi === "ditolak" ? 0 : b.nominal), 0);
const urut = (a: { k: KontrakPic }, b: { k: KontrakPic }) => (a.k.tanggal ?? "").localeCompare(b.k.tanggal ?? "") || a.k.agreement_no.localeCompare(b.k.agreement_no);

/**
 * Isi tiap tahap. Satu kontrak hanya muncul di satu tahap: di tahap yang range-nya
 * memuat tanggalnya, selebihnya di akhir bulan. Setelah EOM, akhir bulan juga
 * memuat kekurangan progresif kontrak yang sudah disetujui di tahap sebelumnya.
 */
function susun(data: Data): Isi[] {
  const tengah = data.tahapan.filter((t) => t.status !== "estimasi" || !data.eom).map((t): Isi => ({
    t, kurang: 0, baris: t.kontrak.filter((k) => k.berhak && n(k.insentif_akhir) > 0 && (t.status === "estimasi" || k.dipilih)).map((k) => ({ k, nominal: n(k.insentif_akhir) })).sort(urut),
  })).filter((x) => x.baris.length || x.t.status === "estimasi");
  const nominalTengah = new Map(tengah.flatMap((x) => x.baris.filter((b) => b.k.validasi !== "ditolak").map((b) => [b.k.agreement_no, b.nominal] as const)));
  const final = data.eom || data.status !== "estimasi";
  const sisa = data.kontrak.filter((k) => (final ? n(k.bayar) > 0 || (k.dipilih && k.validasi === "ditolak" && data.status !== "estimasi" && !nominalTengah.has(k.agreement_no)) : n(k.bayar) > 0 && !nominalTengah.has(k.agreement_no)));
  const kurang = final ? 0 : data.kontrak.reduce((a, k) => a + (k.berhak && nominalTengah.has(k.agreement_no) ? Math.max(0, n(k.insentif_akhir) - nominalTengah.get(k.agreement_no)!) : 0), 0);
  return [...tengah, { t: data, kurang, baris: sisa.map((k) => ({ k, nominal: k.validasi === "ditolak" ? n(k.insentif_akhir) : n(k.bayar), ket: n(k.dibayar_awal) > 0 ? "kekurangan progresif" : undefined })).sort(urut) }];
}

/** PIC memilih kontrak per tahap, lalu mengajukannya ke Head Office. */
export default function PengajuanPic({ data }: { data: Data }) {
  const router = useRouter();
  const isi = susun(data);
  const awal = isi.find((x) => x.t.status === "estimasi" && x.t.siap && x.baris.length) ?? isi.find((x) => x.t.status !== "dibayar" && x.baris.length) ?? isi[isi.length - 1];
  const [tab, setTab] = useState(awal.t.tahap);
  const [lepas, setLepas] = useState<Set<string>>(new Set());
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  const x = isi.find((y) => y.t.tahap === tab) ?? awal;
  const { t } = x;
  const kunci = (k: KontrakPic) => `${t.tahap}|${k.agreement_no}`;
  const nama = (y: TahapPic) => (y.dari && y.sampai ? `${namaTahap(y.tahap)} · ${rentangTgl(y.dari, y.sampai)}` : namaTahap(y.tahap));
  const bisa = t.status === "estimasi" && t.siap && !t.tutup && x.baris.length > 0;
  const pilih = x.baris.filter((b) => !lepas.has(kunci(b.k)));
  const nominal = pilih.reduce((a, b) => a + b.nominal, 0);
  const sisa = x.baris.length - pilih.length;
  const atur = (daftar: KontrakPic[], ambil: boolean) => setLepas((s) => { const b = new Set(s); for (const k of daftar) { if (ambil) b.delete(kunci(k)); else b.add(kunci(k)); } return b; });
  const akibat = !sisa ? "" : t.tahap ? `${sisa} kontrak yang tidak dipilih ikut pengajuan akhir bulan.` : `${sisa} kontrak yang tidak dipilih tidak akan dibayarkan untuk periode ini.`;

  async function kirim() {
    if (!confirm(`Ajukan ${pilih.length} kontrak (${isi.length > 1 ? nama(t) : namaPeriode(data.periode)}) sebesar ${rp(nominal)} ke Head Office?${akibat ? `\n\n${akibat}` : ""}`)) return;
    setSibuk(true); setGalat(null);
    try {
      const r = await fetch("/api/penyelesaian/ajukan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode: data.periode, tahap: t.tahap, kontrak: pilih.map((b) => b.k.agreement_no), total: nominal }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setGalat(j.error ?? "Gagal mengajukan."); else router.refresh();
    } catch { setGalat("Gagal terhubung ke server."); } finally { setSibuk(false); }
  }

  const st = STATUS_PERIODE[t.status];
  const jejak = [
    t.status !== "estimasi" && t.diajukanPada && `Diajukan ${jam(t.diajukanPada)}`,
    t.disetujuiPada && `disetujui ${t.disetujuiNama ?? ""} ${jam(t.disetujuiPada)}`, t.dibayarPada && `dibayar ${jam(t.dibayarPada)}`,
  ].filter(Boolean).join(" · ");

  return (
    <div className="pp">
      {isi.length > 1 && (
        <div className="pp-tab" role="tablist" aria-label="Tahap pembayaran">
          {isi.map((y) => (
            <button key={y.t.tahap} type="button" role="tab" aria-selected={y.t.tahap === t.tahap} onClick={() => { setTab(y.t.tahap); setGalat(null); }}>
              <span>{nama(y.t)}</span><b className="num">{rp(total(y) + y.kurang)}</b>
              <small>{y.baris.length} kontrak · {y.t.status !== "estimasi" ? { diajukan: "menunggu HO", disetujui: "disetujui", dibayar: "dibayar" }[y.t.status] : y.t.siap ? "siap diajukan" : "belum dibuka"}</small>
            </button>
          ))}
        </div>
      )}
      <div role={isi.length > 1 ? "tabpanel" : undefined} aria-label={isi.length > 1 ? nama(t) : undefined}>
        {t.alasanKembali && <div className="alert-box warn ps-kabar"><span className="alert-ikon">!</span><span><b>Dikembalikan HO:</b> {t.alasanKembali}</span></div>}
        {x.baris.length > 0 && (
          <div className="pp-kepala">
            {bisa ? (
              <label><input type="checkbox" checked={sisa === 0} ref={(el) => { if (el) el.indeterminate = sisa > 0 && pilih.length > 0; }} onChange={(e) => atur(x.baris.map((b) => b.k), e.target.checked)} /> Pilih semua</label>
            ) : <span>{x.baris.length} kontrak</span>}
            {t.status !== "estimasi" && <span className={"pa-status " + st.nada}>{st.label}</span>}
          </div>
        )}
        {x.baris.map((b) => {
          const aktif = !lepas.has(kunci(b.k));
          return (
            <div key={kunci(b.k)} className={"pp-baris" + (bisa ? aktif ? "" : " lepas" : " polos")}>
              {bisa && <label className="pp-centang"><input type="checkbox" aria-label={`Ajukan kontrak ${b.k.agreement_no}`} checked={aktif} disabled={sibuk} onChange={(e) => atur([b.k], e.target.checked)} /></label>}
              <Kontrak k={b.k} nominal={b.nominal} ket={b.ket} />
            </div>
          );
        })}
        {!x.baris.length && <p className="ps-kosong muted">{t.tahap ? `Tidak ada kontrak bertanggal ${rentangTgl(t.dari!, t.sampai!)}.` : "Tidak ada kontrak di luar tahap sebelumnya."}</p>}
        {x.kurang > 0 && <div className="pp-kurang"><span>Perkiraan kekurangan progresif dari tahap sebelumnya</span><b className="num">{rp(x.kurang)}</b></div>}
        {(x.baris.length > 0 || x.kurang > 0) && (
          <div className="pp-kaki">
            {bisa ? (
              <>
                <span aria-live="polite"><strong className="num">{rp(nominal)}</strong>{pilih.length} dari {x.baris.length} kontrak dipilih{akibat && <><br />{akibat}</>}</span>
                <button type="button" className="btn primary" disabled={sibuk || !pilih.length} onClick={kirim}>{sibuk ? "Mengajukan…" : pilih.length ? `Ajukan ${pilih.length} kontrak ke HO` : "Ajukan ke HO"}</button>
                {galat && <span className="ps-galat" role="alert">{galat}</span>}
              </>
            ) : <span><strong className="num">{rp(total(x) + x.kurang)}</strong>{t.status !== "estimasi" ? jejak
                : t.sampai ? `Bisa diajukan setelah ${rentangTgl(t.sampai, t.sampai)} lewat dan insentif dihitung ulang` : data.eom ? "Bisa diajukan setelah insentif dihitung ulang dan tahap sebelumnya diputuskan HO" : "Bisa diajukan setelah data akhir bulan final"}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
