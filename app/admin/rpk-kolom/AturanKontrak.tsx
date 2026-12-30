"use client";

import { useEffect, useRef, useState } from "react";
import Pilih from "@/components/Pilih";
import Ikon from "@/components/Ikon";
import { OPERATOR_RPK, type KelompokRpk, type KolomLoc, type SyaratRpk } from "@/lib/rpk";

export type Hitung = { kontrak: number; cabang: number; terbanyak: number; semua: number };
// Urutan kunci dari database berbeda dari yang disusun di sini, jadi isinya yang dibandingkan.
const inti = (a: KelompokRpk["aturan"]) => JSON.stringify([a.gabung, a.syarat.map((s) => [s.kolom, s.operator, s.nilai])]);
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
  const [pilihan, setPilihan] = useState<Record<string, string[]>>({});
  const diminta = useRef(new Set<string>());
  const aturanBerubah = inti(a) !== inti(awal.aturan);
  const berubah = baru || aturanBerubah || nama.trim() !== awal.nama || JSON.stringify(jab) !== JSON.stringify(awal.jabatan);
  const jenis = (kolom: string) => loc.find((k) => k.kolom === kolom)?.jenis ?? "teks";

  useEffect(() => {
    for (const s of a.syarat) {
      if (!s.kolom || jenis(s.kolom) !== "teks" || diminta.current.has(s.kolom)) continue;
      diminta.current.add(s.kolom);
      fetch(`/api/admin/rpk-kolom?nilai=${s.kolom}`).then((r) => r.json()).then((j) => setPilihan((p) => ({ ...p, [s.kolom]: j.nilai ?? [] }))).catch(() => diminta.current.delete(s.kolom));
    }
  });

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

  const ganti = (i: number, x: Partial<SyaratRpk>) => { setOk(false); setA((s) => ({ ...s, syarat: s.syarat.map((y, n) => n === i ? { ...y, ...x } : y) })); };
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
      <div className="rpk-syarat">
        {a.syarat.map((s, i) => {
          const j = jenis(s.kolom), op = OPERATOR_RPK.filter((o) => o.jenis.includes(j)), o = op.find((x) => x.nilai === s.operator);
          return (
            <div className="rpk-s-baris" key={i}>
              {i === 0 ? <span className="rpk-s-awal">Jika</span> : (
                <button type="button" className="rpk-s-gabung" title="Ganti dan/atau" onClick={() => { setOk(false); setA({ ...a, gabung: a.gabung === "dan" ? "atau" : "dan" }); }}>{a.gabung}</button>
              )}
              <Pilih opsi={loc.map((k) => ({ nilai: k.kolom, label: k.label, ket: k.kolom }))} nilai={s.kolom} placeholder="Pilih kolom LOC" cari
                     onPilih={(v) => ganti(i, { kolom: v, operator: OPERATOR_RPK.find((x) => x.jenis.includes(jenis(v)))!.nilai, nilai: [] })} />
              <Pilih opsi={op.map((x) => ({ nilai: x.nilai, label: x.label }))} nilai={s.operator} cari={false} onPilih={(v) => ganti(i, { operator: v, nilai: [] })} />
              <div className="rpk-s-nilai">
                {o?.isi === "banyak" ? <NilaiBanyak nilai={s.nilai} pilihan={pilihan[s.kolom] ?? []} onUbah={(nilai) => ganti(i, { nilai })} />
                  : Array.from({ length: Number(o?.isi ?? 0) }, (_, n) => (
                    <input key={n} type={j === "tanggal" ? "date" : "text"} inputMode={j === "angka" ? "decimal" : undefined} aria-label={`Nilai ${n + 1}`} value={s.nilai[n] ?? ""}
                           onChange={(e) => { const v = [s.nilai[0] ?? "", s.nilai[1] ?? ""].slice(0, Number(o!.isi)); v[n] = j === "angka" ? e.target.value.replace(",", ".") : e.target.value; ganti(i, { nilai: v }); }} />
                  ))}
              </div>
              <button type="button" className="icobtn-t" aria-label="Hapus syarat" onClick={() => { setOk(false); setA({ ...a, syarat: a.syarat.filter((_, n) => n !== i) }); }}><Ikon nama="trash" ukuran={16} /></button>
            </div>
          );
        })}
        {!a.syarat.length && <p className="muted">Tanpa syarat, semua kontrak LOC muncul.</p>}
      </div>
      {galat && <div className="alert-box warn"><span className="alert-ikon">!</span><span>{galat}</span></div>}
      <div className="rpk-aksi">
        <button type="button" className="btn ghost" disabled={a.syarat.length >= 20} onClick={() => { setOk(false); setA({ ...a, syarat: [...a.syarat, { kolom: "", operator: "termasuk", nilai: [] }] }); }}><Ikon nama="plus" ukuran={16} /> Tambah syarat</button>
        {onHapus && <button type="button" className={"btn " + (yakin ? "danger" : "ghost")} disabled={sibuk} onClick={hapus} onBlur={() => setYakin(false)}>{yakin ? `Ya, hapus RPK ${awal.nama}` : baru ? "Batalkan" : "Hapus RPK"}</button>}
        <span role="status">{ok && !berubah && "Tersimpan"}</span>
        {berubah && !baru && <button type="button" className="btn ghost" onClick={() => { setNama(awal.nama); setJab(awal.jabatan); setA(awal.aturan); setGalat(null); }}>Batal</button>}
        <button type="button" className="btn" disabled={!berubah || sibuk || !nama.trim() || !jab.length || !!galat} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
      </div>
    </section>
  );
}

/** Beberapa nilai sebagai chip; pilihannya dari isi kolom yang sebenarnya. */
function NilaiBanyak({ nilai, pilihan, kosong = "Pilih nilai", onUbah }: { nilai: string[]; pilihan: string[]; kosong?: string; onUbah: (n: string[]) => void }) {
  const sisa = pilihan.filter((p) => !nilai.includes(p));
  return (
    <>
      {nilai.map((n) => <span className="rpk-chip" key={n}><span>{n}</span><button type="button" aria-label={`Hapus ${n}`} onClick={() => onUbah(nilai.filter((x) => x !== n))}>×</button></span>)}
      <Pilih opsi={sisa.map((p) => ({ nilai: p, label: p }))} nilai="" placeholder={nilai.length ? "Tambah" : kosong} bebas={!pilihan.length} cari onPilih={(v) => v && !nilai.includes(v) && onUbah([...nilai, v])} />
    </>
  );
}
