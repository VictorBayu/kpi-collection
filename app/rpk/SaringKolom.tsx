"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { bacaAngka, berangka, bertanggal, labelOpsi, type KolomRpk, type Sel } from "@/lib/rpk";

/** Saringan satu kolom: nilai yang dipilih, dan/atau rentang angka/tanggal. */
export type Saring = { pilih?: Set<string>; min?: string; maks?: string; teks?: string };
export type IsiSaring = { t: string; v: Sel; n: number };

export function lolosSaring(s: Saring, v: Sel, teks: string): boolean {
  if (s.pilih && !s.pilih.has(teks)) return false;
  if (!s.min && !s.maks) return true;
  if (v === null || v === "") return false;
  const tgl = /^\d{4}-/.test(s.min || s.maks!);
  const x = tgl ? String(v) : Number(v);
  if (typeof x === "number" && Number.isNaN(x)) return false;
  return (!s.min || x >= (tgl ? s.min : Number(s.min))) && (!s.maks || x <= (tgl ? s.maks : Number(s.maks)));
}

const MAKS_TAMPIL = 300;

/**
 * Panel filter kolom seperti di Google Sheets: urutkan, rentang, dan centang
 * nilai. Daftarnya hanya memuat nilai yang masih tersisa dari filter kolom
 * lain, jadi beberapa filter bisa digabung tanpa berakhir kosong.
 */
export default function SaringKolom({ kolom, kotak, nilai, arah, baris, bebas, onUrut, onTerap, onTutup }: {
  kolom: KolomRpk; kotak: DOMRect; nilai?: Saring; arah: "naik" | "turun" | null; baris: { v: Sel; t: string; n?: number }[];
  /** Terlalu banyak nilai untuk dicentang: disaring dengan teks saja. */
  bebas?: boolean;
  onUrut: (a: "naik" | "turun" | null) => void; onTerap: (s: Saring | null) => void; onTutup: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isi = useMemo(() => {
    const m = new Map<string, { v: Sel; n: number }>();
    for (const b of baris) { const x = m.get(b.t); const n = b.n ?? 1; if (x) x.n += n; else m.set(b.t, { v: b.v, n }); }
    const angka = berangka(kolom.tipe);
    return [...m].map(([t, x]) => ({ t, ...x })).sort((a, b) => a.t === "" ? -1 : b.t === "" ? 1
      : angka ? Number(a.v) - Number(b.v) : String(a.v).localeCompare(String(b.v), "id", { numeric: true }));
  }, [baris, kolom.tipe]);
  const [pilih, setPilih] = useState(() => new Set(nilai?.pilih ?? isi.map((x) => x.t)));
  const [cari, setCari] = useState(bebas ? nilai?.teks ?? "" : "");
  const [min, setMin] = useState(nilai?.min ?? "");
  const [maks, setMaks] = useState(nilai?.maks ?? "");
  const label = labelOpsi(kolom), kata = cari.trim().toLowerCase();
  const cocok = isi.filter((x) => (x.t || "(kosong)").toLowerCase().includes(kata) || !!label.get(x.t)?.toLowerCase().includes(kata));
  const tgl = bertanggal(kolom.tipe), rentang = tgl || berangka(kolom.tipe);

  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>(".rpk-s-cari")?.focus({ preventScroll: true });
    const klik = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest(".rpk-kol button")) onTutup(); };
    document.addEventListener("pointerdown", klik);
    return () => document.removeEventListener("pointerdown", klik);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function terap() {
    // Seperti Sheets: selama mencari, yang diterapkan hanya hasil pencarian yang tercentang.
    const dipilih = isi.filter((x) => pilih.has(x.t) && (!cari.trim() || cocok.includes(x))).map((x) => x.t);
    const rapi = (s: string) => tgl ? s : s.trim() ? String(bacaAngka(s) ?? "") : "";
    const s: Saring = { min: rapi(min) || undefined, maks: rapi(maks) || undefined };
    if (bebas) s.teks = cari.trim() || undefined;
    else if (dipilih.length < isi.length) s.pilih = new Set(dipilih);
    onTerap(s.pilih || s.min || s.maks || s.teks ? s : null);
  }
  const alih = (t: string) => setPilih((p) => { const n = new Set(p); if (!n.delete(t)) n.add(t); return n; });
  const semua = cocok.length > 0 && cocok.every((x) => pilih.has(x.t));
  const tipeInput = tgl ? "date" : "text";

  return (
    <div ref={ref} className="rpk-saring" role="dialog" aria-label={`Filter ${kolom.label}`}
         style={{ left: Math.max(8, Math.min(kotak.right - 280, window.innerWidth - 288)), top: Math.max(8, Math.min(kotak.bottom + 6, window.innerHeight - 440)) }}
         onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") onTutup(); if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") terap(); }}>
      <div className="rpk-s-urut" role="group" aria-label="Urutkan">
        <button aria-pressed={arah === "naik"} onClick={() => onUrut(arah === "naik" ? null : "naik")}>↑ {tgl ? "Terlama" : rentang ? "Terkecil" : "A ke Z"}</button>
        <button aria-pressed={arah === "turun"} onClick={() => onUrut(arah === "turun" ? null : "turun")}>↓ {tgl ? "Terbaru" : rentang ? "Terbesar" : "Z ke A"}</button>
      </div>
      {rentang && (
        <div className="rpk-s-rentang">
          <label>Dari<input type={tipeInput} inputMode={tgl ? undefined : "decimal"} value={min} onChange={(e) => setMin(e.target.value)} /></label>
          <label>Sampai<input type={tipeInput} inputMode={tgl ? undefined : "decimal"} value={maks} onChange={(e) => setMaks(e.target.value)} /></label>
        </div>
      )}
      <input className="rpk-s-cari" value={cari} onChange={(e) => setCari(e.target.value)} placeholder={bebas ? "Mengandung teks" : label.size ? "Cari nilai atau label" : "Cari nilai"} aria-label={bebas ? "Mengandung teks" : "Cari nilai"} />
      {!bebas && <div className="rpk-s-daftar">
        {cocok.length > 0 && <label className="semua"><input type="checkbox" checked={semua} onChange={() => setPilih((p) => { const n = new Set(p); cocok.forEach((x) => semua ? n.delete(x.t) : n.add(x.t)); return n; })} /><span>Pilih semua</span></label>}
        {cocok.slice(0, MAKS_TAMPIL).map((x) => (
          <label key={x.t}><input type="checkbox" checked={pilih.has(x.t)} onChange={() => alih(x.t)} /><span title={label.get(x.t) ? `${label.get(x.t)}: ${x.t}` : x.t}>{x.t || "(kosong)"}</span><small className="num">{x.n.toLocaleString("id-ID")}</small></label>
        ))}
        {cocok.length > MAKS_TAMPIL && <p>{(cocok.length - MAKS_TAMPIL).toLocaleString("id-ID")} nilai lain. Ketik untuk mencari.</p>}
        {!cocok.length && <p>Tidak ada nilai yang cocok</p>}
      </div>}
      <div className="rpk-s-kaki">
        <button className="btn ghost sm" disabled={!nilai} onClick={() => onTerap(null)}>Hapus filter</button>
        <button className="btn sm" disabled={!bebas && !isi.some((x) => pilih.has(x.t) && (!cari.trim() || cocok.includes(x)))} onClick={terap}>Terapkan</button>
      </div>
    </div>
  );
}
