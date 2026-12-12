"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BarisRegularity, DetailRegularity } from "@/lib/performance";

/** Target regularity per minggu (sama dengan lib/performance.ts) untuk pewarnaan sel. */
export const TARGET_REG = {
  tt: { visit: [90, 90, 90, 90], interaksi: [75, 75, 75, 75] },
  sa: { visit: [25, 25, 20, 20], interaksi: [20, 20, 17.5, 17.5] },
};
export type SelReg = { b: BarisRegularity; w: number; jenis: "pen" | "total" | { kat: "TT" | "SA"; ukur: "visit" | "interaksi" } };
const fmtTgl = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });

/** Rincian angka regularity dalam lembar modal: ringkasan, rumus, lalu data pembentuknya. */
export default function ModalRegularity({ sel, periode, onTutup }: { sel: SelReg; periode: string; onTutup: () => void }) {
  const { b, w, jenis } = sel;
  const tutupRef = useRef<HTMLButtonElement>(null);
  const [detail, setDetail] = useState<DetailRegularity | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [saring, setSaring] = useState<"semua" | "belum" | "sudah">("semua");

  useEffect(() => {
    tutupRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onTutup(); };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [onTutup]);

  const ukur = typeof jenis === "object" ? jenis : null;
  useEffect(() => {
    if (!ukur) return;
    fetch(`/api/admin/performance/regularity?periode=${periode}&nik=${encodeURIComponent(b.nik)}&kat=${ukur.kat}&w=${w}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "Gagal memuat"); setDetail(j); })
      .catch((e) => setGalat(e.message));
  }, [periode, b.nik, w, ukur?.kat]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = w ? b.minggu[w - 1] : null;
  const judulUkur = ukur ? `${ukur.kat === "TT" ? "Tagihan Turun" : "SA"} · ${ukur.ukur === "visit" ? "Visit" : "Interaksi"}` : jenis === "pen" ? "Penalty KPI" : "Total penalty";
  const sub = `${b.nama ?? "—"} · ${b.nik} · ${b.jabatan ?? "—"}${w ? ` · Minggu ${w}` : ""}`;

  let isi: ReactNode = null;
  if (ukur && m) {
    const v = ukur.kat === "TT" ? m.tt : m.sa;
    const n = v ? v[ukur.ukur] : 0; const N = v?.bahan ?? 0;
    const p = N ? (n / N) * 100 : null;
    const target = TARGET_REG[ukur.kat === "TT" ? "tt" : "sa"][ukur.ukur][w - 1];
    const status = !m.selesai ? "Minggu berjalan — belum dinilai" : p !== null && p >= target ? "Tercapai" : "Tidak tercapai";
    const kolomTgl = ukur.ukur === "visit" ? "visit1" : "interaksi1";
    const daftar = (detail?.kontrak ?? []).filter((k) => saring === "semua" || (saring === "sudah" ? !!k[kolomTgl] : !k[kolomTgl]));
    isi = (
      <>
        <div className="md-ringkas">
          <div><span>Pencapaian</span><b className={m.selesai && p !== null && p < target ? "pr-bad" : ""}>{p === null ? "—" : `${p.toFixed(1)}%`}</b></div>
          <div><span>Target</span><b>{target.toLocaleString("id-ID")}%</b></div>
          <div><span>{ukur.ukur === "visit" ? "Sudah visit" : "Sudah interaksi"}</span><b>{n.toLocaleString("id-ID")}</b></div>
          <div><span>Bahan kerja</span><b>{N.toLocaleString("id-ID")}</b></div>
        </div>
        <div className="md-rumus">
          <code>{n} ÷ {N} × 100 = {p === null ? "—" : `${p.toFixed(2)}%`}</code>
          <span className={`pr-kat ${!m.selesai ? "warn" : status === "Tercapai" ? "good" : "bad"}`}>{status}</span>
        </div>
        <p className="muted md-cat">
          Bahan kerja = kontrak {ukur.kat === "TT" ? "bucket awal bulan Current" : "bucket awal bulan 1-30 dan 31-60"} milik PIC pada tarikan API terakhir.
          Dihitung {ukur.ukur === "visit" ? "sudah visit bila ada aktivitas bertipe Visit" : "sudah interaksi bila aktivitas dengan Debitur, Pasangan, atau Keluarga"}
          {detail ? ` sejak 1 s.d. ${fmtTgl(detail.akhir)}` : ""} (kumulatif).
        </p>
        <div className="md-saring">
          {(["semua", "belum", "sudah"] as const).map((k) => (
            <button key={k} className={saring === k ? "aktif" : ""} onClick={() => setSaring(k)}>
              {k === "semua" ? `Semua (${N})` : k === "sudah" ? `Sudah (${n})` : `Belum (${N - n})`}
            </button>
          ))}
        </div>
        {galat ? <div className="alert-box bad"><span className="alert-ikon">!</span><span>{galat}</span></div> : !detail ? (
          <p className="muted">Memuat rincian kontrak…</p>
        ) : (
          <div className="pr-scroll md-tabel">
            <table className="pa-tabel pr-tbl">
              <thead><tr><th>No. kontrak</th><th>Bucket</th><th>OD movement</th><th>Visit pertama</th><th>Interaksi pertama</th>
                <th className="r">Aktivitas</th><th>Hasil terakhir</th><th>Dihitung</th></tr></thead>
              <tbody>
                {daftar.map((k) => (
                  <tr key={k.agreement_no}>
                    <td className="num">{k.agreement_no}</td><td>{k.bucket}</td><td>{k.od_movement ?? "—"}</td>
                    <td className="num">{k.visit1 ? fmtTgl(k.visit1) : "—"}</td>
                    <td className="num">{k.interaksi1 ? fmtTgl(k.interaksi1) : "—"}</td>
                    <td className="r num">{k.jumlah_aktivitas}</td>
                    <td>{k.hasil_terakhir ?? "—"}{k.interaksi_terakhir ? <span className="muted"> · {k.interaksi_terakhir}</span> : null}</td>
                    <td>{k[kolomTgl] ? <span className="pr-kat good">Ya</span> : <span className="pr-kat bad">Belum</span>}</td>
                  </tr>
                ))}
                {!daftar.length && <tr><td colSpan={8} className="empty">Tidak ada kontrak</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  } else if (jenis === "pen" && m) {
    const kat = [m.tt && (["TT", m.tt] as const), m.sa && (["SA", m.sa] as const)].filter(Boolean) as (readonly ["TT" | "SA", { bahan: number; visit: number; interaksi: number }])[];
    const bobot = kat.length > 1 ? 0.5 : 1;
    const nilai = [0.15, 0.15, 0.1, 0.1][w - 1];
    const cek = kat.flatMap(([k, v]) => (["visit", "interaksi"] as const).map((u) => {
      const p = v.bahan ? (v[u] / v.bahan) * 100 : null;
      const t = TARGET_REG[k === "TT" ? "tt" : "sa"][u][w - 1];
      const kena = m.selesai && p !== null && p < t;
      return { k, u, p, t, kena, pot: kena ? nilai * bobot : 0 };
    }));
    isi = (
      <>
        <div className="md-ringkas">
          <div><span>Penalty minggu {w}</span><b className={m.penalty ? "pr-bad" : ""}>{m.penalty ? `−${m.penalty.toFixed(2)}` : "0"}</b></div>
          <div><span>Nilai per target</span><b>{nilai.toFixed(2)}</b></div>
          <div><span>Bobot</span><b>{bobot * 100}%</b></div>
          <div><span>Status minggu</span><b>{m.selesai ? "Selesai" : "Berjalan"}</b></div>
        </div>
        {!m.selesai && <p className="muted md-cat">Minggu ini belum selesai, jadi belum dikenai penalty.</p>}
        <div className="pr-scroll md-tabel">
          <table className="pa-tabel pr-tbl">
            <thead><tr><th>Target</th><th className="r">Pencapaian</th><th className="r">Target</th><th>Hasil</th><th className="r">Potongan</th></tr></thead>
            <tbody>
              {cek.map((c) => (
                <tr key={c.k + c.u}>
                  <td>{c.k === "TT" ? "Tagihan Turun" : "SA"} · {c.u === "visit" ? "Visit" : "Interaksi"}</td>
                  <td className="r num">{c.p === null ? "—" : `${c.p.toFixed(1)}%`}</td>
                  <td className="r num">{c.t}%</td>
                  <td>{!m.selesai ? <span className="pr-kat warn">Belum dinilai</span> : c.kena ? <span className="pr-kat bad">Tidak tercapai</span> : <span className="pr-kat good">Tercapai</span>}</td>
                  <td className="r num">{c.pot ? `−${c.pot.toFixed(3).replace(/0$/, "")}` : "0"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted md-cat">Potongan = {nilai.toFixed(2)} × bobot {bobot * 100}% untuk setiap target yang tidak tercapai.</p>
      </>
    );
  } else {
    const jumlah = b.minggu.reduce((s, x) => s + x.penalty, 0);
    isi = (
      <>
        <div className="md-ringkas">
          <div><span>Total penalty</span><b className={b.totalPenalty ? "pr-bad" : ""}>{b.totalPenalty ? `−${b.totalPenalty.toFixed(2)}` : "0"}</b></div>
          <div><span>Jumlah 4 minggu</span><b>{jumlah.toFixed(2)}</b></div>
          <div><span>Batas maksimal</span><b>1,00</b></div>
        </div>
        <div className="pr-scroll md-tabel">
          <table className="pa-tabel pr-tbl">
            <thead><tr><th>Minggu</th><th>Status</th><th className="r">Penalty</th></tr></thead>
            <tbody>
              {b.minggu.map((x) => (
                <tr key={x.w}><td>Minggu {x.w}</td><td>{x.selesai ? "Selesai" : "Berjalan"}</td>
                  <td className="r num">{x.penalty ? `−${x.penalty.toFixed(2)}` : "0"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted md-cat">Total = jumlah penalty mingguan, maksimal 1,00. Nilai ini nantinya mengurangi KPI akhir.</p>
      </>
    );
  }

  return (
    <div className="modal-latar" onMouseDown={(e) => { if (e.target === e.currentTarget) onTutup(); }}>
      <div className="modal md-detail" role="dialog" aria-modal="true" aria-labelledby="md-judul">
        <div className="modal-kepala">
          <div className="modal-judul">
            <h2 id="md-judul">{judulUkur}</h2>
            <p>{sub}</p>
          </div>
          <button ref={tutupRef} className="pa-tutup" onClick={onTutup} aria-label="Tutup">×</button>
        </div>
        <div className="modal-isi">{isi}</div>
        <div className="modal-kaki"><button className="btn" onClick={onTutup}>Selesai</button></div>
      </div>
    </div>
  );
}
