"use client";

import { useEffect, useRef, useState } from "react";
import Pilih from "@/components/Pilih";
import Ikon from "@/components/Ikon";
import { OPERATOR_RPK, type AturanRpk, type KolomLoc, type SyaratRpk } from "@/lib/rpk";

export type Hitung = { kontrak: number; cabang: number; terbanyak: number; semua: number };
const nf = (n: number) => n.toLocaleString("id-ID");

/** Aturan kontrak yang masuk RPK, disusun dari kolom hasil tarikan LOC. */
export default function AturanKontrak({ awal, hitungAwal, loc, onTersimpan }: {
  awal: AturanRpk; hitungAwal: Hitung; loc: KolomLoc[]; onTersimpan: (a: AturanRpk, h: Hitung) => void;
}) {
  const [a, setA] = useState(awal);
  const [hitung, setHitung] = useState(hitungAwal);
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ok, setOk] = useState(false);
  const [pilihan, setPilihan] = useState<Record<string, string[]>>({});
  const diminta = useRef(new Set<string>());
  const berubah = JSON.stringify(a) !== JSON.stringify(awal);
  const jenis = (kolom: string) => loc.find((k) => k.kolom === kolom)?.jenis ?? "teks";

  useEffect(() => {
    for (const s of a.syarat) {
      if (!s.kolom || jenis(s.kolom) !== "teks" || diminta.current.has(s.kolom)) continue;
      diminta.current.add(s.kolom);
      fetch(`/api/admin/rpk-kolom?nilai=${s.kolom}`).then((r) => r.json()).then((j) => setPilihan((p) => ({ ...p, [s.kolom]: j.nilai ?? [] }))).catch(() => diminta.current.delete(s.kolom));
    }
  });

  const kirim = async (uji: boolean, aturan: AturanRpk) => {
    const r = await fetch("/api/admin/rpk-kolom", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ aturan, uji }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    return r?.ok ? { j } : { galat: (j?.error ?? "Koneksi terputus. Coba lagi.") as string };
  };

  // Jumlah kontrak ikut berubah selama aturan disusun, sebelum disimpan.
  useEffect(() => {
    if (!berubah) { setHitung(hitungAwal); setGalat(null); return; }
    let hidup = true;
    const t = setTimeout(async () => {
      const x = await kirim(true, a);
      if (!hidup) return;
      if (x.galat) setGalat(x.galat); else { setGalat(null); setHitung(x.j.hitung); }
    }, 500);
    return () => { hidup = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a]);

  const ganti = (i: number, x: Partial<SyaratRpk>) => { setOk(false); setA((s) => ({ ...s, syarat: s.syarat.map((y, n) => n === i ? { ...y, ...x } : y) })); };
  async function simpan() {
    setSibuk(true);
    const x = await kirim(false, a);
    setSibuk(false);
    if (x.galat) { setGalat(x.galat); return; }
    setOk(true); setA(x.j.aturan); setHitung(x.j.hitung); onTersimpan(x.j.aturan, x.j.hitung);
  }

  return (
    <section className="card rpk-aturan">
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
        <span>{ok && !berubah && "Tersimpan"}</span>
        {berubah && <button type="button" className="btn ghost" onClick={() => setA(awal)}>Batal</button>}
        <button type="button" className="btn" disabled={!berubah || sibuk || !!galat} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan aturan"}</button>
      </div>
    </section>
  );
}

/** Beberapa nilai sebagai chip; pilihannya dari isi kolom yang sebenarnya. */
function NilaiBanyak({ nilai, pilihan, onUbah }: { nilai: string[]; pilihan: string[]; onUbah: (n: string[]) => void }) {
  const sisa = pilihan.filter((p) => !nilai.includes(p));
  return (
    <>
      {nilai.map((n) => <span className="rpk-chip" key={n}><span>{n}</span><button type="button" aria-label={`Hapus ${n}`} onClick={() => onUbah(nilai.filter((x) => x !== n))}>×</button></span>)}
      <Pilih opsi={sisa.map((p) => ({ nilai: p, label: p }))} nilai="" placeholder={nilai.length ? "Tambah" : "Pilih nilai"} bebas={!pilihan.length} cari onPilih={(v) => v && !nilai.includes(v) && onUbah([...nilai, v])} />
    </>
  );
}
