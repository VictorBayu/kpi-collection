"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MAKS_TEKS, berangka, labelOpsi, tampilSel, type KolomRpk, type Sel } from "@/lib/rpk";

type Arah = "bawah" | "kanan" | "kiri" | "diam";

/**
 * Penyunting satu sel, menempel di atas selnya. Pilihan dan daftar tanggal
 * memakai daftar yang bisa diketik; selain itu kotak teks. Enter menyimpan
 * dan turun, Tab ke kanan, Esc membatalkan.
 */
export default function Editor({ kolom, kotak, awalan, opsi, nilai, hariIni, onSelesai }: {
  kolom: KolomRpk; kotak: DOMRect; awalan: string | null; opsi: string[]; nilai: Sel; hariIni: string;
  onSelesai: (teks: string | null, arah: Arah) => void;
}) {
  const berdaftar = kolom.tipe === "pilihan" || kolom.tipe === "daftar_tanggal";
  const [teks, setTeks] = useState(awalan ?? (berdaftar ? "" : nilai === null ? "" : berangka(kolom.tipe) ? String(nilai).replace(".", ",") : String(nilai)));
  const label = labelOpsi(kolom), berlabel = label.size > 0;
  // Mengetik nama labelnya menampilkan seluruh pilihan di bawah label itu.
  const cocok = opsi.filter((o) => { const k = teks.trim().toLowerCase(); return !k || tampilSel(o, kolom.tipe).toLowerCase().includes(k) || !!label.get(o)?.toLowerCase().includes(k); });
  // Mengetik "5" menuju tanggal 5, bukan 15 atau 25.
  if (teks && kolom.tipe === "daftar_tanggal") cocok.sort((a, b) => Number(+b.slice(8) === +teks) - Number(+a.slice(8) === +teks));
  const [sorot, setSorot] = useState(() => Math.max(0, awalan === null ? opsi.indexOf(String(nilai ?? (kolom.tipe === "daftar_tanggal" ? hariIni : ""))) : 0));
  const isian = useRef<any>(null);
  const daftar = useRef<HTMLDivElement>(null);
  const sudah = useRef(false);
  const tutup = (t: string | null, a: Arah) => { if (sudah.current) return; sudah.current = true; onSelesai(t, a); };

  useEffect(() => {
    const el = isian.current as HTMLInputElement | HTMLTextAreaElement;
    el.focus({ preventScroll: true });
    if (el.type !== "date") el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => { daftar.current?.querySelector(".sorot")?.scrollIntoView({ block: "nearest" }); }, [sorot, teks]);
  useLayoutEffect(() => {
    const el = isian.current as HTMLTextAreaElement;
    if (el.tagName === "TEXTAREA") { el.style.height = "auto"; el.style.height = Math.max(kotak.height, Math.min(200, el.scrollHeight + 2)) + "px"; }
  }, [teks, kotak.height]);

  const nilaiKini = () => berdaftar ? (cocok[sorot] ?? null) : teks;
  function tombol(e: React.KeyboardEvent) {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); tutup(null, "diam"); }
    else if (e.key === "Enter" && !e.shiftKey && !e.altKey) { e.preventDefault(); tutup(nilaiKini(), "bawah"); }
    else if (e.key === "Tab") { e.preventDefault(); tutup(berdaftar && !teks ? null : nilaiKini(), e.shiftKey ? "kiri" : "kanan"); }
    else if (berdaftar && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setSorot((s) => Math.max(0, Math.min(cocok.length - 1, s + (e.key === "ArrowDown" ? 1 : -1))));
    }
  }

  const lebar = Math.max(kotak.width, berlabel ? Math.min(380, window.innerWidth - 16) : berdaftar ? 200 : 0), tinggi = berlabel ? 400 : 260;
  const kiri = Math.max(8, Math.min(kotak.left, window.innerWidth - lebar - 8));
  const keAtas = kotak.bottom + tinggi > window.innerHeight && kotak.top > window.innerHeight - kotak.bottom;
  const properti = {
    ref: isian, value: teks, onKeyDown: tombol, "aria-label": kolom.label,
    onChange: (e: any) => { setTeks(e.target.value); setSorot(0); },
    // Klik di luar menyimpan teks yang diketik; daftar baru berubah bila dipilih.
    onBlur: () => tutup(berdaftar ? null : teks, "diam"),
  };

  if (!berdaftar) {
    const gaya = { left: kiri, top: kotak.top, width: lebar, height: kotak.height };
    return (
      <div className="rpk-editor" style={gaya} onCopy={(e) => e.stopPropagation()}>
        {kolom.tipe === "tanggal" ? <input type="date" {...properti} /> : berangka(kolom.tipe) ? <input inputMode="decimal" className="kanan" {...properti} />
          : <textarea rows={1} maxLength={MAKS_TEKS} {...properti} />}
      </div>
    );
  }
  return (
    <div className={"rpk-daftar" + (berlabel ? " berlabel" : "")} style={{ left: kiri, width: lebar, ...(keAtas ? { bottom: window.innerHeight - kotak.top + 4 } : { top: kotak.bottom + 4 }) }}>
      <input {...properti} role="combobox" aria-expanded aria-controls="rpk-opsi" aria-activedescendant={cocok[sorot] ? `rpk-o-${sorot}` : undefined} placeholder="Ketik untuk mencari" />
      <div id="rpk-opsi" role="listbox" ref={daftar} aria-label={kolom.label}>
        {cocok.map((o, i) => (
          <Fragment key={o}>
          {label.get(o) && label.get(o) !== label.get(cocok[i - 1]) && <div className="rpk-grup" role="presentation">{label.get(o)}</div>}
          <div id={`rpk-o-${i}`} role="option" aria-selected={o === nilai} className={(i === sorot ? "sorot" : "") + (o === nilai ? " ini" : "")}
               onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setSorot(i)} onClick={() => tutup(o, "bawah")}>
            {tampilSel(o, kolom.tipe)}{o === hariIni && <small>hari ini</small>}
          </div>
          </Fragment>
        ))}
        {!cocok.length && <p>Tidak ada pilihan yang cocok</p>}
      </div>
      {nilai !== null && nilai !== "" && <button onPointerDown={(e) => e.preventDefault()} onClick={() => tutup("", "bawah")}>Kosongkan</button>}
    </div>
  );
}
