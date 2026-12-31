"use client";

import { useEffect, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import { KUNCI_RPK, NAMA_ASAL, type KolomRpk } from "@/lib/rpk";

const KUNCI = "rpk.sembunyi";

/** Kolom yang disembunyikan di perangkat ini. Hanya tampilan: isian dan kolom wajibnya tidak berubah. */
export function useSembunyi(): [Set<string>, (s: Set<string>) => void] {
  const [s, setS] = useState<Set<string>>(new Set());
  useEffect(() => { try { const x = JSON.parse(localStorage.getItem(KUNCI) ?? "[]"); if (Array.isArray(x) && x.length) setS(new Set(x.map(String))); } catch { /* memakai semua kolom */ } }, []);
  return [s, (x) => { setS(x); try { localStorage.setItem(KUNCI, JSON.stringify([...x])); } catch { /* berlaku sampai halaman ditutup */ } }];
}

/** Tombol dan daftar centang untuk memilih kolom yang tampil. */
export default function AturTampil({ kolom, sembunyi, onUbah }: { kolom: KolomRpk[]; sembunyi: Set<string>; onUbah: (s: Set<string>) => void }) {
  const [buka, setBuka] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const tombol = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!buka) return;
    ref.current?.querySelector("button")?.focus({ preventScroll: true });
    const klik = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !tombol.current?.contains(e.target as Node)) setBuka(null); };
    document.addEventListener("pointerdown", klik);
    return () => document.removeEventListener("pointerdown", klik);
  }, [buka]);
  // Agreement No selalu tampil: tanpa nomornya, barisnya tidak bisa dikenali.
  const bisa = kolom.filter((k) => k.kode !== KUNCI_RPK);
  const n = bisa.filter((k) => sembunyi.has(k.kode)).length;
  const terap = (tutup: (k: KolomRpk) => boolean) => onUbah(new Set(bisa.filter(tutup).map((k) => k.kode)));
  const alih = (kode: string) => { const x = new Set(sembunyi); if (!x.delete(kode)) x.add(kode); onUbah(x); };
  const hanyaIsian = n > 0 && bisa.every((k) => sembunyi.has(k.kode) === (k.asal !== "isian"));

  return (
    <>
      <button ref={tombol} type="button" className={"rpk-unduh" + (n ? " aktif" : "")} aria-haspopup="dialog" aria-expanded={!!buka}
              onClick={(e) => { const k = e.currentTarget.getBoundingClientRect(); setBuka((b) => b ? null : k); }}>
        <Ikon nama="columns" ukuran={16} /> Kolom {n > 0 && <span className="num">{bisa.length - n}/{bisa.length}</span>}
      </button>
      {buka && (
        <div ref={ref} className="rpk-saring rpk-tampil" role="dialog" aria-label="Kolom yang tampil" onKeyDown={(e) => { if (e.key === "Escape") { setBuka(null); tombol.current?.focus(); } }}
             style={{ left: Math.max(8, Math.min(buka.left, window.innerWidth - 308)), top: Math.max(8, Math.min(buka.bottom + 6, window.innerHeight - 460)) }}>
          <div className="rpk-segmen" role="group" aria-label="Pilihan cepat">
            <button type="button" aria-pressed={n === 0} onClick={() => terap(() => false)}>Semua</button>
            <button type="button" aria-pressed={hanyaIsian} onClick={() => terap((k) => k.asal !== "isian")}>Isian saja</button>
            <button type="button" aria-pressed={n === bisa.length} onClick={() => terap(() => true)}>Sembunyikan</button>
          </div>
          <div className="rpk-s-daftar">
            {(["isian", "loc", "rumus"] as const).map((a) => {
              const isi = bisa.filter((k) => k.asal === a);
              return isi.length > 0 && (
                <div key={a} role="group" aria-label={NAMA_ASAL[a]}>
                  <b>{NAMA_ASAL[a]}</b>
                  {isi.map((k) => <label key={k.kode}><input type="checkbox" checked={!sembunyi.has(k.kode)} onChange={() => alih(k.kode)} /><span>{k.label}</span></label>)}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
