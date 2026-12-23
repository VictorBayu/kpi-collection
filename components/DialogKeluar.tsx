"use client";

import { useEffect, useRef, useState } from "react";
import { rp } from "@/lib/format";

type Baris = { nik: string; tahap: number; nama: string; agreement_no: string; nominal: number };
export type Keluar = { nik: string; tahap: number; agreement_no: string; cara: "tolak" | "tunda"; alasan: string };

/** Sebelum menyetujui: nasib tiap kontrak yang centangnya dilepas HO. */
export default function DialogKeluar({ daftar, jumlah, total, sibuk, onKirim, onTutup }: { daftar: Baris[]; jumlah: number; total: number; sibuk: boolean; onKirim: (k: Keluar[]) => void; onTutup: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [isian, setIsian] = useState<Record<string, { cara?: "tolak" | "tunda"; alasan: string }>>({});
  useEffect(() => { ref.current?.showModal(); }, []);
  const id = (b: Baris) => `${b.nik}|${b.tahap}|${b.agreement_no}`;
  const ubah = (b: Baris, x: { cara?: "tolak" | "tunda"; alasan?: string }) => setIsian((s) => ({ ...s, [id(b)]: { ...(s[id(b)] ?? { alasan: "" }), ...x } }));
  // Akhir bulan tidak punya tahap sesudahnya, jadi satu-satunya pilihan adalah tolak.
  const cara = (b: Baris) => (b.tahap ? isian[id(b)]?.cara : "tolak");
  const lengkap = daftar.every((b) => cara(b) === "tunda" || (cara(b) === "tolak" && !!isian[id(b)]?.alasan.trim()));
  const akhirBulan = daftar.some((b) => !b.tahap);

  return (
    <dialog ref={ref} className="pv-dialog lebar" onClose={onTutup} aria-labelledby="pk-judul">
      <form onSubmit={(e) => { e.preventDefault(); if (lengkap) onKirim(daftar.map((b) => ({ nik: b.nik, tahap: b.tahap, agreement_no: b.agreement_no, cara: cara(b)!, alasan: (isian[id(b)]?.alasan ?? "").trim() }))); }}>
        <h3 id="pk-judul">{daftar.length} kontrak tidak disetujui</h3>
        <ul className="pk-daftar">
          {daftar.map((b) => (
            <li key={id(b)}>
              <div className="pk-kepala"><span><b className="num">{b.agreement_no}</b><small>{b.nama}</small></span><b className="num">{rp(b.nominal)}</b></div>
              <fieldset>
                <legend className="sr-only">Keputusan untuk kontrak {b.agreement_no}</legend>
                <label><input type="radio" name={id(b)} checked={cara(b) === "tolak"} onChange={() => ubah(b, { cara: "tolak" })} /> Tolak, tidak dibayar</label>
                {b.tahap > 0 && <label><input type="radio" name={id(b)} checked={cara(b) === "tunda"} onChange={() => ubah(b, { cara: "tunda" })} /> Tunda ke akhir bulan</label>}
              </fieldset>
              <input type="text" maxLength={300} aria-label={`Alasan kontrak ${b.agreement_no}`} placeholder={cara(b) === "tunda" ? "Alasan (boleh kosong)" : "Alasan (wajib)"} value={isian[id(b)]?.alasan ?? ""} onChange={(e) => ubah(b, { alasan: e.target.value })} />
            </li>
          ))}
        </ul>
        {akhirBulan && <p className="muted small">Pengajuan akhir bulan yang memuat penolakan dihitung ulang dulu, lalu disetujui setelah totalnya Anda periksa.</p>}
        <div className="pv-dialog-aksi">
          <button type="button" className="btn ghost" onClick={onTutup}>Batal</button>
          <button type="submit" className="btn primary" disabled={sibuk || !lengkap}>{sibuk ? "Memproses…" : akhirBulan ? "Lanjutkan" : `Setujui ${jumlah} kontrak · ${rp(total)}`}</button>
        </div>
      </form>
    </dialog>
  );
}
