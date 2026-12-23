"use client";

import { useMemo, useState } from "react";
import Ikon from "@/components/Ikon";
import { namaPeriode } from "@/lib/format";
import type { PerformaPic as Data } from "@/lib/performance";
import ModalRegularity, { TARGET_REG, type SelReg } from "@/components/ModalRegularity";

const rp = (n: number | null) => (n === null ? "—" : `Rp ${n.toLocaleString("id-ID")}`);
const WARNA: Record<string, string> = { OTONG: "bad", HUNTER: "warn", CHAMPION: "good" };
type Bagian = "review" | "hm" | "progresif" | "reg" | "otong" | "champion";

/**
 * Bagian-bagian Performance Review untuk satu PIC, di halaman rincian
 * Data KPI dan KPI Harian. Ringkasan tampil sebagai ubin; ubin yang dipilih
 * membuka rinciannya di bawah. Bagian tanpa data tidak ditampilkan.
 */
export default function PerformaPic({ data }: { data: Data }) {
  const { review, hm, progresif, regularity: reg, otong, champion, berjalan } = data;
  const hmCapai = hm.baris.filter((b) => b.capai).length;

  const bagian = useMemo(() => {
    const b: { k: Bagian; l: string }[] = [];
    if (review) b.push({ k: "review", l: "Performance Review" });
    if (hm.baris.length) b.push({ k: "hm", l: "Half Month" });
    if (progresif) b.push({ k: "progresif", l: "Insentif BTC" });
    if (reg && data.adaLkh) b.push({ k: "reg", l: "Regularity" });
    if (otong) b.push({ k: "otong", l: "OTONG to Champion" });
    if (champion.length) b.push({ k: "champion", l: "Collection Champion" });
    return b;
  }, [review, hm, progresif, reg, otong, champion, data.adaLkh]);
  const [aktif, setAktif] = useState<Bagian | null>(bagian[0]?.k ?? null);
  const [sel, setSel] = useState<SelReg | null>(null);

  if (!bagian.length) {
    return (
      <section className="card rk-kartu pp-kartu">
        <Kepala />
        <p className="muted pp-kosong">Belum ada data Performance Review untuk PIC ini di periode {namaPeriode(data.periode)}.</p>
      </section>
    );
  }

  const ubin = (k: Bagian, label: string, nilai: React.ReactNode, catatan: React.ReactNode) =>
    bagian.some((b) => b.k === k) && (
      <button className={"pp-ubin" + (aktif === k ? " aktif" : "")} onClick={() => setAktif(k)} aria-pressed={aktif === k}>
        <span className="pp-ubin-lbl">{label}</span>
        <span className="pp-ubin-nilai">{nilai}</span>
        <span className="pp-ubin-cat">{catatan}</span>
      </button>
    );

  const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);

  return (
    <section className="card rk-kartu pp-kartu">
      <Kepala />
      <div className="pp-ubin-grid">
        {review && ubin("review", "Performance Review",
          <span className={`pr-kat ${WARNA[review.kategori]}`}>{review.kategori}</span>,
          `KPI ${review.kpi.toFixed(2)} · bulan ke-${review.bulanKe}`)}
        {ubin("hm", "Half Month", <>{hmCapai}<small> / {hm.baris.length}</small></>, hm.tgl ? `indikator tercapai · snapshot ${hm.tgl}` : "indikator tercapai")}
        {progresif && ubin("progresif", "Insentif BTC", rp(progresif.insentif), "proyeksi bulan berjalan")}
        {reg && data.adaLkh && ubin("reg", "Penalty regularity",
          <span className={reg.totalPenalty ? "pr-bad" : ""}>{reg.totalPenalty ? `−${reg.totalPenalty.toFixed(2)}` : "0"}</span>,
          "pengurang KPI, maks. 1,00")}
        {otong && ubin("otong", "OTONG to Champion", rp(otong.insentifBersih), `${otong.timKpi3}/${otong.jumlahTim} tim KPI ≥ 3`)}
        {champion.length > 0 && ubin("champion", "Collection Champion", <Ikon nama="check" ukuran={18} />, champion.map((c) => `${c.level} ${c.lingkup}`).join(", "))}
      </div>

      <div className="pp-isi">
        {aktif === "review" && review && (
          <>
            <div className="pp-baris"><span className="muted">Tindak lanjut</span><b>{review.tindakan}</b></div>
            {review.penanda.length > 0 && <div className="pp-baris"><span className="muted">Penanda</span><span>{review.penanda.map((p) => <span key={p} className="pr-tanda">{p}</span>)}</span></div>}
            <div className="pp-riwayat" role="list" aria-label="Riwayat KPI">
              {review.riwayat.map((r) => (
                <div key={r.periode} role="listitem" className="pp-bln">
                  <span className="pp-bln-bar"><i className={r.kpi === null ? "" : r.kpi < 2 ? "bad" : r.kpi < 3 ? "warn" : "good"}
                        style={{ height: `${r.kpi === null ? 0 : Math.max(6, (r.kpi / 5) * 100)}%` }} /></span>
                  <span className="num pp-bln-nilai">{r.kpi === null ? "—" : r.kpi.toFixed(2)}</span>
                  <span className="pp-bln-lbl">{namaPeriode(r.periode).slice(0, 3)} {r.periode.slice(2, 4)}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {aktif === "hm" && (
          <div className="pr-scroll pp-tabel">
            <table className="pa-tabel pr-tbl">
              <thead><tr><th>Indikator</th><th>Produk</th><th className="r">Pencapaian</th><th className="r">Target</th><th>Status</th></tr></thead>
              <tbody>
                {hm.baris.map((b) => (
                  <tr key={b.produk + b.indikator}>
                    <td>{b.indikator}</td><td>{b.produk}</td>
                    <td className="r num">{b.pencapaian === null ? "—" : `${b.pencapaian.toFixed(2)}%`}</td>
                    <td className="r num">{b.target}%</td>
                    <td><span className={`pr-kat ${b.capai ? "good" : "bad"}`}>{b.capai ? "Tercapai" : "Tidak"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {aktif === "progresif" && progresif && (
          <>
            <div className="md-ringkas">
              {[["BTC R2 1-30", progresif.b130, "≥30 / 40"], ["31-60", progresif.b3160, "≥5 / 8"], ["61-90", progresif.b6190, "≥2 / 4"], ["91+", progresif.b91, "≥2 / 4"]].map(([l, n, t]) => (
                <div key={l as string}><span>{l} · ambang {t}</span><b>{n as number} <small className="muted">kontrak</small></b></div>
              ))}
            </div>
            <div className="pp-baris"><span className="muted">Dasar · {progresif.btc} kontrak BTC, {progresif.partial} kontrak Partial</span><b>{rp(progresif.dasar)}</b></div>
            <div className="pp-baris"><span className="muted">Progresif{progresif.rincian ? ` · ${progresif.rincian}` : ""}</span><b>{rp(progresif.progresif)}</b></div>
            <div className="pp-baris"><span className="muted">Total</span><b>{rp(progresif.insentif)}</b></div>
            {!!progresif.kontrak?.length && (
              <div className="pr-scroll pp-tabel">
                <table className="pa-tabel pr-tbl">
                  <thead><tr><th>Kontrak</th><th>Jenis</th><th>Bucket awal</th><th className="r">Angsuran dibayar</th><th className="r">Outstanding Principal</th><th>PD</th><th className="r">Tarif</th><th className="r">Dasar</th></tr></thead>
                  <tbody>{progresif.kontrak.map((k) => (
                    <tr key={k.agreement_no}>
                      <td className="num">{k.agreement_no} <span className="muted">{k.produk}</span></td><td>{k.jenis}</td><td>{k.bucket}</td>
                      <td className="r num">{k.angsuran.toLocaleString("id-ID")}</td><td className="r num">{rp(k.osp)}</td><td>{k.pd ?? "—"}</td>
                      <td className="r num">{rp(k.tarif)}{k.kali > 1 ? ` × ${k.kali}` : ""}</td><td className="r num"><b>{rp(k.nominal)}</b></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </>
        )}

        {aktif === "reg" && reg && (
          <>
            <div className="pr-scroll pp-tabel">
              <table className="pa-tabel pr-tbl">
                <thead><tr><th>Minggu</th>
                  <th className="r" title="Tagihan Turun · Visit">TT visit</th><th className="r" title="Tagihan Turun · Interaksi">TT interaksi</th>
                  <th className="r" title="SA · Visit">SA visit</th><th className="r" title="SA · Interaksi">SA interaksi</th><th className="r">Penalty</th></tr></thead>
                <tbody>
                  {reg.minggu.map((m) => (
                    <tr key={m.w}>
                      <td>Minggu {m.w} {!m.selesai && <span className="muted">· berjalan</span>}</td>
                      {(["TT", "SA"] as const).flatMap((kat) => (["visit", "interaksi"] as const).map((u) => {
                        const v = kat === "TT" ? m.tt : m.sa;
                        if (!v) return <td key={kat + u} className="r num muted">—</td>;
                        const p = pct(v[u], v.bahan);
                        const t = TARGET_REG[kat === "TT" ? "tt" : "sa"][u][m.w - 1];
                        return (
                          <td key={kat + u} className="r num">
                            <button className={`pr-angka ${!m.selesai ? "muted" : p !== null && p < t ? "pr-bad" : ""}`}
                                    onClick={() => setSel({ b: reg, w: m.w, jenis: { kat, ukur: u } })}>
                              {p === null ? "—" : `${p.toFixed(1)}%`}
                            </button>
                          </td>
                        );
                      }))}
                      <td className="r num">
                        <button className={`pr-angka ${m.penalty ? "pr-bad" : "muted"}`} onClick={() => setSel({ b: reg, w: m.w, jenis: "pen" })}>
                          {m.penalty ? `−${m.penalty.toFixed(2)}` : "0"}
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="pp-total"><td colSpan={5}>Total penalty (maks. 1,00)</td>
                    <td className="r num"><button className="pr-angka" onClick={() => setSel({ b: reg, w: 0, jenis: "total" })}>
                      <b>{reg.totalPenalty ? `−${reg.totalPenalty.toFixed(2)}` : "0"}</b></button></td></tr>
                </tbody>
              </table>
            </div>
          </>
        )}

        {aktif === "otong" && otong && (
          <div className="md-ringkas">
            <div><span>Kategori tim</span><b>{otong.kategoriTim}</b></div>
            <div><span>Tim KPI ≥ 3</span><b>{otong.timKpi3} / {otong.jumlahTim} <small className="muted">({otong.rasio.toFixed(1)}%, target {otong.target}%)</small></b></div>
            <div><span>Insentif kotor</span><b>{rp(otong.insentifKotor)}</b></div>
            <div><span>Penalty</span><b className={otong.penalty ? "pr-bad" : ""}>{rp(otong.penalty)}</b></div>
            <div><span>Insentif bersih</span><b>{rp(otong.insentifBersih)}</b></div>
            {otong.catatan && <div><span>Catatan</span><b className="pp-teks">{otong.catatan}</b></div>}
          </div>
        )}

        {aktif === "champion" && (
          <div className="md-ringkas">
            {champion.map((c) => (
              <div key={c.level + c.lingkup}><span>Champion {c.level} · {c.lingkup}</span>
                <b>KPI {c.kpi.toFixed(2)}</b>
                <small className="muted">{c.jumlahPeserta} peserta · hadiah maks. {rp(c.hadiahMaks)}</small></div>
            ))}
          </div>
        )}
      </div>
      {!berjalan && <p className="muted pp-cat pp-catatan-bawah">Insentif BTC dan Regularity hanya tersedia untuk periode berjalan.</p>}
      {sel && <ModalRegularity sel={sel} periode={data.periode} onTutup={() => setSel(null)} />}
    </section>
  );
}

function Kepala() {
  return (
    <div className="rk-kartu-kepala">
      <span className="km-ikon accent"><Ikon nama="chart" ukuran={20} /></span>
      <div>
        <h2>Performa &amp; kepatuhan</h2>
      </div>
    </div>
  );
}
