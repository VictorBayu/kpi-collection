"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Pilih from "@/components/Pilih";
import { bacaIsian, berangka, labelOpsi, MAKS_TEKS, opsiIsian, tampilSel, type KolomRpk, type Sel } from "@/lib/rpk";

const nf = (n: number) => n.toLocaleString("id-ID");

/**
 * Mengisi nilai yang sama ke semua kontrak hasil filter. Bawaannya hanya
 * mengisi yang kosong; menimpa isian lama harus dipilih sendiri, dan
 * jumlahnya terlihat sebelum diterapkan.
 */
export default function IsiMassal({ kolom, baris, hariIni, disaring, nilai, boleh, onIsi, onTutup }: {
  kolom: KolomRpk[]; baris: number[]; hariIni: string; disaring: boolean;
  nilai: (r: number, kode: string) => Sel; boleh: (r: number, k: KolomRpk) => boolean;
  onIsi: (sel: { r: number; k: string; v: Sel }[], kontrak: number) => void; onTutup: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [isi, setIsi] = useState<Record<string, string>>({});
  const [timpa, setTimpa] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);

  const h = useMemo(() => {
    const sel: { r: number; k: string; v: Sel }[] = [], kontrak = new Set<number>();
    let salah: string | null = null, ditimpa = 0, terisi = 0;
    for (const k of kolom) {
      if (!isi[k.kode]?.trim()) continue;
      const b = bacaIsian(k, isi[k.kode], hariIni);
      if (!b.ok) { salah ??= b.pesan; continue; }
      for (const r of baris) {
        if (!boleh(r, k)) continue;
        const lama = nilai(r, k.kode) ?? "";
        if (lama === b.nilai) continue;
        if (lama !== "") { if (!timpa) { terisi++; continue; } ditimpa++; }
        sel.push({ r, k: k.kode, v: b.nilai }); kontrak.add(r);
      }
    }
    return { sel, kontrak: kontrak.size, salah, ditimpa, terisi };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isi, timpa, baris, kolom, hariIni]);
  const ada = kolom.some((k) => isi[k.kode]?.trim());

  return (
    <dialog ref={ref} className={"rpk-dialog lebar rpk-massal" + (kolom.length > 6 ? " gulir" : "")} onClose={onTutup} aria-labelledby="rpk-im">
      <form onSubmit={(e) => { e.preventDefault(); if (h.sel.length && !h.salah) onIsi(h.sel, h.kontrak); }}>
        <header><h2 id="rpk-im">Isi {nf(baris.length)} kontrak {disaring ? "hasil filter" : "sekaligus"}</h2><button type="button" className="pa-tutup" onClick={onTutup} aria-label="Tutup">×</button></header>
        <div className="rpk-form">
          {!disaring && <div className="alert-box warn" role="status"><span className="alert-ikon">!</span><span>Belum ada filter. Isian ini berlaku untuk semua kontrak di lembar.</span></div>}
          <div className="rpk-massal-isi">
            {[...kolom].sort((a, b) => Number(a.tipe === "teks") - Number(b.tipe === "teks")).map((k) => {
              const ubah = (v: string) => setIsi((s) => ({ ...s, [k.kode]: v })), v = isi[k.kode] ?? "", label = labelOpsi(k);
              if (k.tipe === "pilihan" || k.tipe === "daftar_tanggal") return (
                <div className="field" key={k.kode}><span>{k.label}</span>
                  <Pilih nilai={v} onPilih={ubah} placeholder="Tidak diubah" opsi={[{ nilai: "", label: "Tidak diubah" }, ...opsiIsian(k, hariIni).map((o) => ({ nilai: o, label: tampilSel(o, k.tipe), grup: label.get(o) || undefined }))]} /></div>
              );
              return (
                <label className={"field" + (k.tipe === "teks" ? " penuh" : "")} key={k.kode}><span>{k.label}</span>
                  {k.tipe === "teks" ? <textarea rows={2} maxLength={MAKS_TEKS} value={v} placeholder="Tidak diubah" onChange={(e) => ubah(e.target.value)} />
                    : <input type={k.tipe === "tanggal" ? "date" : "text"} inputMode={berangka(k.tipe) ? "decimal" : undefined} value={v} placeholder="Tidak diubah" onChange={(e) => ubah(e.target.value)} />}
                </label>
              );
            })}
          </div>
          <div className="rpk-segmen" role="group" aria-label="Isian yang sudah ada">
            <button type="button" aria-pressed={!timpa} onClick={() => setTimpa(false)}>Isi yang kosong saja</button>
            <button type="button" aria-pressed={timpa} onClick={() => setTimpa(true)}>Timpa yang sudah terisi</button>
          </div>
          {h.salah ? <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{h.salah}</span></div>
            : ada && <p className="rpk-hasil" role="status">{h.sel.length ? `${nf(h.sel.length)} sel di ${nf(h.kontrak)} kontrak akan diisi` : "Tidak ada sel yang perlu diisi"}{h.ditimpa > 0 && <b>, {nf(h.ditimpa)} di antaranya menimpa isian lama</b>}{h.terisi > 0 && `, ${nf(h.terisi)} sel yang sudah terisi dilewati`}.</p>}
        </div>
        <footer>
          <button type="button" className="btn ghost" onClick={onTutup}>Batal</button>
          <button type="submit" className="btn" disabled={!h.sel.length || !!h.salah}>{h.kontrak ? `Isi ${nf(h.kontrak)} kontrak` : "Isi"}</button>
        </footer>
      </form>
    </dialog>
  );
}
