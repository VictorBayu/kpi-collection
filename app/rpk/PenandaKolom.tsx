"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import type { Kategori, KodePenanda } from "@/lib/rpk-penanda";

export type HitungPenanda = { diisi: number; total: number; per: Partial<Record<KodePenanda, number>> };
type Buka = { kode: string; kotak: DOMRect; tetap: boolean };
const nf = (n: number) => n.toLocaleString("id-ID");
const LEBAR = 320;

/** Pop-up terbuka saat ikon diarahkan dan tertutup saat ditinggalkan; bila diklik, tetap terbuka. */
export function usePenanda() {
  const [buka, setBuka] = useState<Buka | null>(null);
  const jam = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nanti = useCallback((f: () => void, ms: number) => { clearTimeout(jam.current); jam.current = setTimeout(f, ms); }, []);
  useEffect(() => () => clearTimeout(jam.current), []);
  return {
    buka,
    tutup: useCallback(() => { clearTimeout(jam.current); setBuka(null); }, []),
    dekat: (kode: string, el: HTMLElement) => nanti(() => setBuka((b) => b?.kode === kode ? b : { kode, kotak: el.getBoundingClientRect(), tetap: false }), 120),
    tahan: () => clearTimeout(jam.current),
    jauh: () => nanti(() => setBuka((b) => b?.tetap ? b : null), 250),
    klik: (kode: string, el: HTMLElement) => { clearTimeout(jam.current); setBuka((b) => b?.kode === kode && b.tetap ? null : { kode, kotak: el.getBoundingClientRect(), tetap: true }); },
  };
}

export function IkonPenanda({ label, jumlah, terbuka, aksi, kode }: { label: string; jumlah: number; terbuka: boolean; kode: string; aksi: ReturnType<typeof usePenanda> }) {
  return (
    <button type="button" className="rpk-tanda" aria-haspopup="dialog" aria-expanded={terbuka} aria-label={`${nf(jumlah)} isian ${label} perlu dicek`}
            onPointerEnter={(e) => e.pointerType === "mouse" && aksi.dekat(kode, e.currentTarget)} onPointerLeave={(e) => e.pointerType === "mouse" && aksi.jauh()}
            onClick={(e) => aksi.klik(kode, e.currentTarget)}>
      <Ikon nama="alert" ukuran={14} tebal={2.2} /><span className="num">{jumlah > 999 ? "999+" : jumlah}</span>
    </button>
  );
}

export default function PopPenanda({ label, buka, kategori, hitung, aktif, aksi, onPilih }: {
  label: string; buka: Buka; kategori: Kategori[]; hitung: HitungPenanda; aktif: KodePenanda | null; aksi: ReturnType<typeof usePenanda>; onPilih: (k: KodePenanda) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { tutup } = aksi;
  useEffect(() => {
    if (buka.tetap) ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    const klik = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest(".rpk-tanda")) tutup(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") tutup(); };
    document.addEventListener("pointerdown", klik);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", klik); document.removeEventListener("keydown", esc); };
  }, [buka.tetap, tutup]);

  return (
    <div ref={ref} className="rpk-saring rpk-pop" role="dialog" aria-label={`Penanda ${label}`} onPointerEnter={aksi.tahan} onPointerLeave={(e) => e.pointerType === "mouse" && aksi.jauh()}
         style={{ width: LEBAR, left: Math.max(8, Math.min(buka.kotak.left - 12, window.innerWidth - LEBAR - 8)), top: Math.max(8, Math.min(buka.kotak.bottom + 6, window.innerHeight - 220)) }}>
      <div className="rpk-pop-kepala"><b>{label}</b><span><span className="num">{nf(hitung.total)}</span> dari <span className="num">{nf(hitung.diisi)}</span> isian perlu dicek</span></div>
      {kategori.map((k) => {
        const n = hitung.per[k.kode] ?? 0;
        return (
          <button key={k.kode} type="button" className={k.gawat ? "gawat" : undefined} disabled={!n} aria-pressed={aktif === k.kode} onClick={() => onPilih(k.kode)}>
            <Ikon nama={k.gawat ? "alert" : "flag"} ukuran={16} tebal={2} /><span>{k.label}</span><b className="num">{nf(n)}</b>
          </button>
        );
      })}
    </div>
  );
}
