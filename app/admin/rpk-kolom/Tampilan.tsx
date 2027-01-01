"use client";

import { useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import Pilih from "@/components/Pilih";
import { AMBANG_PD, gayaRumus, WARNA_SIAP, type SetelanTampilan } from "@/lib/rpk-penanda";
import { NilaiBanyak } from "./Syarat";

const sidik = (s: SetelanTampilan) => JSON.stringify([s.warnaRumus.toUpperCase(), s.pd, s.odm1]);

/** Warna header kolom rumus dan batas penanda Plan Penanganan. */
export default function Tampilan({ awal, onSimpan }: { awal: SetelanTampilan; onSimpan: (s: SetelanTampilan) => Promise<string | null> }) {
  const [s, setS] = useState(awal);
  const [odm, setOdm] = useState<string[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ok, setOk] = useState(false);
  useEffect(() => { fetch("/api/admin/rpk-kolom?nilai=odm1").then((r) => r.json()).then((j) => setOdm(j.nilai ?? [])).catch(() => {}); }, []);
  const ubah = (x: Partial<SetelanTampilan>) => { setOk(false); setGalat(null); setS((l) => ({ ...l, ...x })); };
  const berubah = sidik(s) !== sidik(awal), warna = s.warnaRumus.toUpperCase();
  const lain = !WARNA_SIAP.some(([w]) => w === warna);
  async function simpan() {
    setSibuk(true);
    const g = await onSimpan(s);
    setSibuk(false); setGalat(g); setOk(!g);
  }

  return (
    <section className="card rpk-aturan rpk-riwayat">
      <h2>Warna header kolom rumus</h2>
      <div className="rpk-warna" role="radiogroup" aria-label="Warna header kolom rumus">
        {WARNA_SIAP.map(([w, nama]) => (
          <button key={w} type="button" role="radio" aria-checked={warna === w} aria-label={nama} title={nama} style={{ background: w, ...gayaRumus(w) }} onClick={() => ubah({ warnaRumus: w })}>
            {warna === w && <Ikon nama="check" ukuran={16} tebal={2.6} />}
          </button>
        ))}
        <label className={lain ? "aktif" : undefined}><input type="color" value={s.warnaRumus.toLowerCase()} onChange={(e) => ubah({ warnaRumus: e.target.value })} /><span>Warna lain</span></label>
      </div>
      <div className="rpk-contoh" style={gayaRumus(s.warnaRumus)} aria-hidden>
        <div className="rpk-kol loc"><span>Kolom LOC</span></div><div className="rpk-kol isian"><span>Isian cabang</span></div><div className="rpk-kol rumus"><span>Kolom rumus</span></div>
      </div>
      <h2>Penanda Plan Penanganan</h2>
      <div className="rpk-batas">
        <span>Batas Probability Default</span>
        <div className="rpk-lama"><Pilih cari={false} nilai={String(s.pd)} opsi={AMBANG_PD.map((n) => ({ nilai: String(n), label: `${n}%` }))} onPilih={(v) => ubah({ pd: Number(v) })} /></div>
        <span>ODM1 di bawah batas</span>
        <div className="rpk-s-nilai"><NilaiBanyak nilai={s.odm1} pilihan={odm} maks={10} onUbah={(x) => ubah({ odm1: x })} /></div>
      </div>
      {galat && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span></div>}
      <div className="rpk-aksi">
        <span role="status">{ok && !berubah && "Tersimpan"}</span>
        {berubah && <button type="button" className="btn ghost" onClick={() => ubah(awal)}>Batal</button>}
        <button type="button" className="btn" disabled={!berubah || sibuk || !s.odm1.length} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
      </div>
    </section>
  );
}
