"use client";

import { useEffect, useRef, useState } from "react";
import Pilih from "@/components/Pilih";
import Ikon from "@/components/Ikon";
import { OPERATOR_RPK, type AturanRpk, type KolomLoc, type SyaratRpk } from "@/lib/rpk";

// Urutan kunci dari database berbeda dari yang disusun di layar, jadi isinya yang dibandingkan.
export const inti = (a: AturanRpk) => JSON.stringify([a.gabung, a.syarat.map((s) => [s.kolom, s.operator, s.nilai])]);

/** Penyusun syarat, dipakai aturan kontrak dan aturan potensi. */
export default function Syarat({ aturan: a, kolom, kosong, onUbah }: { aturan: AturanRpk; kolom: (KolomLoc & { daftar?: string[]; asal?: string })[]; kosong: string; onUbah: (a: AturanRpk) => void }) {
  const [pilihan, setPilihan] = useState<Record<string, string[]>>({});
  const diminta = useRef(new Set<string>());
  const cari = (k: string) => kolom.find((x) => x.kolom === k);
  const jenis = (k: string) => cari(k)?.jenis ?? "teks";

  useEffect(() => {
    for (const s of a.syarat) {
      if (!s.kolom || jenis(s.kolom) !== "teks" || (cari(s.kolom)?.asal ?? "loc") !== "loc" || diminta.current.has(s.kolom)) continue;
      diminta.current.add(s.kolom);
      fetch(`/api/admin/rpk-kolom?nilai=${s.kolom}`).then((r) => r.json()).then((j) => setPilihan((p) => ({ ...p, [s.kolom]: j.nilai ?? [] }))).catch(() => diminta.current.delete(s.kolom));
    }
  });
  const ganti = (i: number, x: Partial<SyaratRpk>) => onUbah({ ...a, syarat: a.syarat.map((y, n) => n === i ? { ...y, ...x } : y) });

  return (
    <div className="rpk-syarat">
      {a.syarat.map((s, i) => {
        const j = jenis(s.kolom), op = OPERATOR_RPK.filter((o) => o.jenis.includes(j)), o = op.find((x) => x.nilai === s.operator);
        return (
          <div className="rpk-s-baris" key={i}>
            {i === 0 ? <span className="rpk-s-awal">Jika</span> : (
              <button type="button" className="rpk-s-gabung" title="Ganti dan/atau" onClick={() => onUbah({ ...a, gabung: a.gabung === "dan" ? "atau" : "dan" })}>{a.gabung}</button>
            )}
            <Pilih opsi={kolom.map((k) => ({ nilai: k.kolom, label: k.label, ket: k.asal === "isian" ? "Isian cabang" : k.kolom }))} nilai={s.kolom} placeholder="Pilih kolom" cari
                   onPilih={(v) => ganti(i, { kolom: v, operator: OPERATOR_RPK.find((x) => x.jenis.includes(jenis(v)))!.nilai, nilai: [] })} />
            <Pilih opsi={op.map((x) => ({ nilai: x.nilai, label: x.label }))} nilai={s.operator} cari={false} onPilih={(v) => ganti(i, { operator: v, nilai: [] })} />
            <div className="rpk-s-nilai">
              {o?.isi === "banyak" ? <NilaiBanyak nilai={s.nilai} pilihan={cari(s.kolom)?.daftar ?? pilihan[s.kolom] ?? []} onUbah={(nilai) => ganti(i, { nilai })} />
                : Array.from({ length: Number(o?.isi ?? 0) }, (_, n) => (
                  <input key={n} type={j === "tanggal" ? "date" : "text"} inputMode={j === "angka" ? "decimal" : undefined} aria-label={`Nilai ${n + 1}`} value={s.nilai[n] ?? ""}
                         onChange={(e) => { const v = [s.nilai[0] ?? "", s.nilai[1] ?? ""].slice(0, Number(o!.isi)); v[n] = j === "angka" ? e.target.value.replace(",", ".") : e.target.value; ganti(i, { nilai: v }); }} />
                ))}
            </div>
            <button type="button" className="icobtn-t" aria-label="Hapus syarat" onClick={() => onUbah({ ...a, syarat: a.syarat.filter((_, n) => n !== i) })}><Ikon nama="trash" ukuran={16} /></button>
          </div>
        );
      })}
      {!a.syarat.length && <p className="muted">{kosong}</p>}
    </div>
  );
}

export function TambahSyarat({ aturan: a, onUbah }: { aturan: AturanRpk; onUbah: (a: AturanRpk) => void }) {
  return <button type="button" className="btn ghost" disabled={a.syarat.length >= 20} onClick={() => onUbah({ ...a, syarat: [...a.syarat, { kolom: "", operator: "termasuk", nilai: [] }] })}><Ikon nama="plus" ukuran={16} /> Tambah syarat</button>;
}

/** Beberapa nilai sebagai chip. Dengan `label`, nilainya kode dan daftarnya tertutup. */
export function NilaiBanyak({ nilai, pilihan, kosong = "Pilih nilai", label, maks = Infinity, onUbah }: {
  nilai: string[]; pilihan: string[]; kosong?: string; label?: (v: string) => string; maks?: number; onUbah: (n: string[]) => void;
}) {
  const sisa = pilihan.filter((p) => !nilai.includes(p)), nama = label ?? ((v: string) => v);
  return (
    <>
      {nilai.map((n) => <span className="rpk-chip" key={n}><span>{nama(n)}</span><button type="button" aria-label={`Hapus ${nama(n)}`} onClick={() => onUbah(nilai.filter((x) => x !== n))}>×</button></span>)}
      {nilai.length < maks && <Pilih opsi={sisa.map((p) => ({ nilai: p, label: nama(p) }))} nilai="" placeholder={nilai.length ? "Tambah" : kosong} bebas={!label && !pilihan.length} cari onPilih={(v) => v && !nilai.includes(v) && onUbah([...nilai, v])} />}
    </>
  );
}
