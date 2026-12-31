"use client";

import Ikon from "@/components/Ikon";
import { uraiTempel, type OpsiRpk } from "@/lib/rpk";

/** Kelompok pilihan di formulir; label kosong = tanpa label. */
export type GrupPilihan = { label: string; isi: string };

export function keGrup(o: OpsiRpk): GrupPilihan[] {
  const g: { label: string; isi: string[] }[] = [];
  (o.daftar ?? []).forEach((v, i) => {
    const label = o.label?.[i] ?? "";
    if (!g.length || g[g.length - 1].label !== label) g.push({ label, isi: [] });
    g[g.length - 1].isi.push(v);
  });
  return g.length ? g.map((x) => ({ label: x.label, isi: x.isi.join("\n") })) : [{ label: "", isi: "" }];
}
export function dariGrup(grup: GrupPilihan[], berlabel: boolean): OpsiRpk {
  const isi = grup.flatMap((g) => g.isi.split("\n").filter((v) => v.trim()).map((v) => ({ v, l: berlabel ? g.label.trim() : "" })));
  return { daftar: isi.map((x) => x.v), ...(isi.some((x) => x.l) && { label: isi.map((x) => x.l) }) };
}

/** Dua kolom dari Excel: label lalu pilihan. Label yang kosong mengikuti label di atasnya. */
function dariExcel(teks: string): GrupPilihan[] | null {
  const baris = uraiTempel(teks).filter((b) => b.some((s) => s.trim()));
  if (!baris.some((b) => b.length > 1)) return null;
  if (baris[0][0]?.trim().toLowerCase() === "label") baris.shift();
  const g: { label: string; isi: string[] }[] = [];
  for (const [a = "", b = ""] of baris) {
    const label = a.trim();
    const ada = label ? g.find((x) => x.label.toLowerCase() === label.toLowerCase()) : g[g.length - 1];
    const x = ada ?? (g.push({ label, isi: [] }), g[g.length - 1]);
    if (b.trim()) x.isi.push(b.trim());
  }
  return g.length ? g.map((x) => ({ label: x.label, isi: x.isi.join("\n") })) : null;
}

/** Isi daftar pilihan, satu per baris, dengan atau tanpa label. */
export default function IsiPilihan({ grup, berlabel, onUbah }: { grup: GrupPilihan[]; berlabel: boolean; onUbah: (g: GrupPilihan[], berlabel: boolean) => void }) {
  const ganti = (i: number, x: Partial<GrupPilihan>) => onUbah(grup.map((g, n) => n === i ? { ...g, ...x } : g), berlabel);
  const tempel = (e: React.ClipboardEvent) => {
    const g = dariExcel(e.clipboardData.getData("text/plain"));
    if (!g) return;
    e.preventDefault();
    const lama = grup.filter((x) => x.label.trim() || x.isi.trim());
    onUbah([...lama, ...g], true);
  };
  return (
    <div className="rpk-pilihan-isi" onPaste={tempel}>
      <label className="rpk-cek"><input type="checkbox" checked={berlabel} onChange={(e) => onUbah(e.target.checked ? grup
        : [{ label: "", isi: grup.map((g) => g.isi.trim()).filter(Boolean).join("\n") }], e.target.checked)} /> Kelompokkan dengan label</label>
      {!berlabel ? (
        <label className="field"><span>Pilihan, satu per baris</span>
          <textarea rows={5} value={grup[0]?.isi ?? ""} onChange={(e) => ganti(0, { isi: e.target.value })} /></label>
      ) : (
        <>
          {grup.map((g, i) => {
            const n = g.isi.split("\n").filter((v) => v.trim()).length;
            return (
              <fieldset key={i}>
                <div>
                  <input value={g.label} maxLength={60} placeholder="Label" aria-label={`Label ${i + 1}`} onChange={(e) => ganti(i, { label: e.target.value })} />
                  <button type="button" className="icobtn-t" aria-label={`Hapus label ${g.label || i + 1}`} disabled={grup.length === 1} onClick={() => onUbah(grup.filter((_, x) => x !== i), true)}><Ikon nama="trash" ukuran={16} /></button>
                </div>
                <textarea rows={Math.min(8, Math.max(2, n))} value={g.isi} placeholder="Pilihan, satu per baris" aria-label={`Pilihan untuk ${g.label || `label ${i + 1}`}`} onChange={(e) => ganti(i, { isi: e.target.value })} />
              </fieldset>
            );
          })}
          <button type="button" className="btn ghost sm" onClick={() => onUbah([...grup, { label: "", isi: "" }], true)}><Ikon nama="plus" ukuran={15} /> Tambah label</button>
        </>
      )}
    </div>
  );
}
