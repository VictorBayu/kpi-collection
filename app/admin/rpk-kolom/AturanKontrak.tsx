"use client";

import { useEffect, useState } from "react";
import type { KelompokRpk, KolomLoc } from "@/lib/rpk";
import Syarat, { inti, NilaiBanyak, TambahSyarat } from "./Syarat";

export type Hitung = { kontrak: number; cabang: number; terbanyak: number; semua: number };
const nf = (n: number) => n.toLocaleString("id-ID");

/** Satu RPK: namanya, jabatan yang mengerjakan, dan aturan kontraknya dari kolom LOC. */
export default function AturanKontrak({ awal, hitungAwal, loc, jabatan, onTersimpan, onHapus }: {
  awal: KelompokRpk; hitungAwal: Hitung; loc: KolomLoc[]; jabatan: string[];
  onTersimpan: (k: KelompokRpk, h: Hitung) => void; onHapus?: () => Promise<string | null>;
}) {
  const baru = awal.id <= 0;
  const [nama, setNama] = useState(awal.nama);
  const [jab, setJab] = useState(awal.jabatan);
  const [yakin, setYakin] = useState(false);
  const [a, setA] = useState(awal.aturan);
  const [hitung, setHitung] = useState(hitungAwal);
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ok, setOk] = useState(false);
  const aturanBerubah = inti(a) !== inti(awal.aturan);
  const berubah = baru || aturanBerubah || nama.trim() !== awal.nama || JSON.stringify(jab) !== JSON.stringify(awal.jabatan);

  const kirim = async (uji: boolean) => {
    const r = await fetch("/api/admin/rpk-kolom", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ kelompok: { id: Math.max(0, awal.id), nama, jabatan: jab, aturan: a }, uji }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    return r?.ok ? { j } : { galat: (j?.error ?? "Koneksi terputus. Coba lagi.") as string };
  };

  // Jumlah kontrak ikut berubah selama aturan disusun, sebelum disimpan.
  useEffect(() => {
    if (!aturanBerubah) { setHitung(hitungAwal); setGalat(null); return; }
    let hidup = true;
    const t = setTimeout(async () => {
      const x = await kirim(true);
      if (!hidup) return;
      if (x.galat) setGalat(x.galat); else { setGalat(null); setHitung(x.j.hitung); }
    }, 500);
    return () => { hidup = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a]);

  async function simpan() {
    setSibuk(true);
    const x = await kirim(false);
    setSibuk(false);
    if (x.galat) { setGalat(x.galat); return; }
    const k = x.j.kelompok as KelompokRpk;
    setGalat(null); setOk(true); setNama(k.nama); setJab(k.jabatan); setA(k.aturan); setHitung(x.j.hitung); onTersimpan(k, x.j.hitung);
  }

  async function hapus() {
    if (!yakin && !baru) { setYakin(true); return; }
    setSibuk(true);
    const g = await onHapus!();
    if (g) { setSibuk(false); setYakin(false); setGalat(g); }
  }

  return (
    <section className="card rpk-aturan">
      <div className="rpk-identitas">
        <label><span>Nama RPK</span><input value={nama} maxLength={30} placeholder="Contoh: Front" onChange={(e) => { setOk(false); setGalat(null); setNama(e.target.value); }} /></label>
        <div role="group" aria-label="Jabatan"><span>Jabatan</span>
          <div className="rpk-s-nilai"><NilaiBanyak nilai={jab} pilihan={jabatan} kosong="Pilih jabatan" onUbah={(j) => { setOk(false); setGalat(null); setJab(j); }} /></div></div>
      </div>
      <div className="rpk-angka" role="status">
        <div><b className="num">{nf(hitung.kontrak)}</b><span>kontrak dari {nf(hitung.semua)}</span></div>
        <div><b className="num">{nf(hitung.cabang ? Math.round(hitung.kontrak / hitung.cabang) : 0)}</b><span>rata-rata per cabang</span></div>
        <div><b className="num">{nf(hitung.terbanyak)}</b><span>terbanyak di satu cabang</span></div>
      </div>
      <Syarat aturan={a} kolom={loc} kosong="Tanpa syarat, semua kontrak LOC muncul." onUbah={(x) => { setOk(false); setA(x); }} />
      {galat && <div className="alert-box warn"><span className="alert-ikon">!</span><span>{galat}</span></div>}
      <div className="rpk-aksi">
        <TambahSyarat aturan={a} onUbah={(x) => { setOk(false); setA(x); }} />
        {onHapus && <button type="button" className={"btn " + (yakin ? "danger" : "ghost")} disabled={sibuk} onClick={hapus} onBlur={() => setYakin(false)}>{yakin ? `Ya, hapus RPK ${awal.nama}` : baru ? "Batalkan" : "Hapus RPK"}</button>}
        <span role="status">{ok && !berubah && "Tersimpan"}</span>
        {berubah && !baru && <button type="button" className="btn ghost" onClick={() => { setNama(awal.nama); setJab(awal.jabatan); setA(awal.aturan); setGalat(null); }}>Batal</button>}
        <button type="button" className="btn" disabled={!berubah || sibuk || !nama.trim() || !jab.length || !!galat} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
      </div>
    </section>
  );
}
