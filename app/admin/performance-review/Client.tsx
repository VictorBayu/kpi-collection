"use client";

import { useMemo, useState } from "react";
import KotakCari from "@/components/KotakCari";
import { namaPeriode } from "@/lib/format";
import type { BarisReview, BarisChampion, BarisOtong, BarisHM, BarisProgresif, BarisRegularity } from "@/lib/performance";

const rp = (n: number | null) => (n === null ? "—" : n.toLocaleString("id-ID"));
const TAB = [
  { k: "review", l: "Performance Review" },
  { k: "otong", l: "From OTONG to Champion" },
  { k: "champion", l: "Collection Champion" },
  { k: "hm", l: "Half Month" },
  { k: "progresif", l: "Progresif BTC" },
  { k: "reg", l: "Regularity (LKH)" },
] as const;
const WARNA: Record<string, string> = { OTONG: "bad", HUNTER: "warn", CHAMPION: "good" };

export default function Client({ review, champion, otong, hm, progresif, reg }: {
  review: { baris: BarisReview[]; bulan: string[]; adaCelah: boolean };
  champion: BarisChampion[]; otong: BarisOtong[];
  hm: { tgl: string | null; baris: BarisHM[] }; progresif: BarisProgresif[] | null;
  reg: { baris: BarisRegularity[]; adaLkh: boolean } | null;
}) {
  const [tarik, setTarik] = useState<string | null>(null);
  const tarikLkh = async () => {
    setTarik("Menarik LKH…");
    const r = await fetch("/api/admin/lkh", { method: "POST" });
    const j = await r.json();
    setTarik(r.ok ? `${j.jumlahBaris} aktivitas dari ${j.cabangDiminta} cabang${j.cabangGagal.length ? `, ${j.cabangGagal.length} gagal` : ""}. Muat ulang halaman.` : (j.error ?? "Gagal"));
  };
  const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const [tab, setTab] = useState<(typeof TAB)[number]["k"]>("review");
  const [cari, setCari] = useState("");
  const [kat, setKat] = useState("");

  const cocok = (t: string) => t.toLowerCase().includes(cari.trim().toLowerCase());
  const reviewTampil = useMemo(() => review.baris.filter((b) =>
    (!kat || b.kategori === kat) && cocok(`${b.nik} ${b.nama} ${b.jabatan} ${b.cabang}`)),
    [review, cari, kat]); // eslint-disable-line react-hooks/exhaustive-deps
  const hitung = (k: string) => review.baris.filter((b) => b.kategori === k).length;

  return (
    <>
      <div className="pr-tab">
        {TAB.map((t) => (
          <button key={t.k} className={`btn ${tab === t.k ? "" : "ghost"} sm`} onClick={() => setTab(t.k)}>{t.l}</button>
        ))}
        <KotakCari nilai={cari} onUbah={setCari} placeholder="Cari NIK, nama, jabatan, cabang" />
      </div>

      {tab === "review" && (
        <section className="card card-pad mt">
          <div className="pr-tab">
            {["", "OTONG", "HUNTER", "CHAMPION"].map((k) => (
              <button key={k} className={`btn ${kat === k ? "" : "ghost"} sm`} onClick={() => setKat(k)}>
                {k || "Semua"} {k ? `(${hitung(k)})` : `(${review.baris.length})`}
              </button>
            ))}
          </div>
          {review.adaCelah && (
            <p className="muted mt">Ada bulan tanpa data KPI di sistem; bulan itu dilewati saat menghitung bulan berturut-turut.</p>
          )}
          <div className="tabel-scroll mt">
            <table className="pa-tabel">
              <thead><tr>
                <th>NIK</th><th>Nama</th><th>Jabatan</th><th>Cabang</th>
                <th className="r">KPI</th><th>Kategori</th><th className="r">Bulan ke</th><th>Tindak lanjut</th>
                {review.bulan.map((b) => <th key={b} className="r">{namaPeriode(b).slice(0, 3)} {b.slice(2, 4)}</th>)}
              </tr></thead>
              <tbody>
                {reviewTampil.map((b) => (
                  <tr key={b.nik}>
                    <td className="num">{b.nik}</td>
                    <td>{b.nama}{b.penanda.map((p) => <span key={p} className="pr-tanda">{p}</span>)}</td>
                    <td>{b.jabatan}</td><td>{b.cabang}</td>
                    <td className="r num">{b.kpi.toFixed(2)}</td>
                    <td><span className={`pr-kat ${WARNA[b.kategori]}`}>{b.kategori}</span></td>
                    <td className="r num">{b.bulanKe}</td>
                    <td>{b.tindakan}</td>
                    {b.riwayat.map((r) => (
                      <td key={r.periode} className={`r num ${r.kpi === null ? "muted" : r.kpi < 2 ? "pr-bad" : r.kpi < 3 ? "pr-warn" : ""}`}>
                        {r.kpi === null ? "—" : r.kpi.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
                {!reviewTampil.length && <tr><td colSpan={8 + review.bulan.length} className="empty">Tidak ada data</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "otong" && (
        <section className="card card-pad mt">
          <div className="tabel-scroll">
            <table className="pa-tabel">
              <thead><tr>
                <th>NIK</th><th>Nama</th><th>Jabatan</th><th>Cabang</th><th>Kategori tim</th>
                <th className="r">Tim</th><th className="r">KPI ≥ 3</th><th className="r">Rasio</th><th className="r">Target</th>
                <th className="r">Maksimal</th><th className="r">Insentif</th><th className="r">OTONG 3 bln</th><th className="r">HUNTER 3 bln</th>
                <th className="r">Penalty</th><th className="r">Bersih</th><th>Catatan</th>
              </tr></thead>
              <tbody>
                {otong.filter((o) => cocok(`${o.nik} ${o.nama} ${o.jabatan} ${o.cabang}`)).map((o) => (
                  <tr key={o.nik}>
                    <td className="num">{o.nik}</td><td>{o.nama}</td><td>{o.jabatan}</td><td>{o.cabang}</td>
                    <td>{o.kategoriTim}</td>
                    <td className="r num">{o.jumlahTim}</td><td className="r num">{o.timKpi3}</td>
                    <td className="r num">{o.rasio.toFixed(1)}%</td><td className="r num">{o.target}%</td>
                    <td className="r num">{rp(o.maksimal)}</td><td className="r num">{rp(o.insentifKotor)}</td>
                    <td className="r num">{o.otong3}</td><td className="r num">{o.hunter3}</td>
                    <td className="r num">{rp(o.penalty)}</td><td className="r num"><b>{rp(o.insentifBersih)}</b></td>
                    <td className="muted">{o.catatan}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "champion" && (
        <section className="card card-pad mt">
          <div className="tabel-scroll">
            <table className="pa-tabel">
              <thead><tr>
                <th>Level</th><th>Lingkup</th><th>NIK</th><th>Nama</th><th>Jabatan</th>
                <th className="r">KPI</th><th className="r">SR rata-rata</th><th className="r">Peserta</th>
                <th className="r">Hadiah maks.</th><th>Catatan</th>
              </tr></thead>
              <tbody>
                {champion.filter((c) => cocok(`${c.lingkup} ${c.nik} ${c.nama} ${c.jabatan}`)).map((c) => (
                  <tr key={`${c.level}|${c.lingkup}`}>
                    <td>{c.level}</td><td>{c.lingkup}</td><td className="num">{c.nik}</td><td>{c.nama}</td><td>{c.jabatan}</td>
                    <td className="r num">{c.kpi.toFixed(2)}</td>
                    <td className="r num">{c.sr === null ? "—" : `${c.sr.toFixed(2)}%`}</td>
                    <td className="r num">{c.jumlahPeserta}</td>
                    <td className="r num">{rp(c.hadiahMaks)}</td>
                    <td className="muted">{c.catatan}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {tab === "hm" && (
        <section className="card card-pad mt">
          <p className="muted">
            {hm.tgl ? `Tanggal Half Month: ${hm.tgl}. Snapshot = hasil tarikan terakhir sampai tanggal itu.`
                    : "Tanggal Half Month periode ini belum diatur di Pengaturan Kebijakan."}
          </p>
          <div className="tabel-scroll mt">
            <table className="pa-tabel">
              <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th><th>Produk</th><th>Indikator</th>
                <th className="r">Pencapaian</th><th className="r">Target</th><th>Status</th><th>Diambil</th></tr></thead>
              <tbody>
                {hm.baris.filter((b) => cocok(`${b.nik} ${b.nama ?? ""} ${b.jabatan ?? ""}`)).map((b) => (
                  <tr key={`${b.nik}|${b.produk}|${b.indikator}`}>
                    <td className="num">{b.nik}</td><td>{b.nama ?? "—"}</td><td>{b.jabatan}</td><td>{b.produk}</td><td>{b.indikator}</td>
                    <td className="r num">{b.pencapaian === null ? "—" : `${b.pencapaian.toFixed(2)}%`}</td>
                    <td className="r num">{b.target}%</td>
                    <td><span className={`pr-kat ${b.capai ? "good" : "bad"}`}>{b.capai ? "Tercapai" : "Tidak"}</span></td>
                    <td className="num">{b.diambil.slice(0, 16).replace("T", " ")}</td>
                  </tr>
                ))}
                {!hm.baris.length && <tr><td colSpan={9} className="empty">Belum ada snapshot</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "reg" && (
        <section className="card card-pad mt">
          <div className="pr-tab">
            <button className="btn sm" onClick={tarikLkh}>Tarik LKH sekarang</button>
            {tarik && <span className="muted">{tarik}</span>}
          </div>
          {reg === null ? <p className="muted mt">Hanya tersedia untuk periode berjalan.</p> : !reg.adaLkh ? (
            <p className="muted mt">Belum ada data LKH bulan ini. Tekan Tarik LKH.</p>
          ) : (
            <div className="tabel-scroll mt">
              <table className="pa-tabel">
                <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th>
                  {[1, 2, 3, 4].map((w) => <th key={w}>Minggu {w}<br /><span className="muted">TT visit/int · SA visit/int</span></th>)}
                  <th className="r">Penalty KPI</th></tr></thead>
                <tbody>
                  {reg.baris.filter((b) => cocok(`${b.nik} ${b.nama ?? ""} ${b.jabatan ?? ""}`)).map((b) => (
                    <tr key={b.nik}>
                      <td className="num">{b.nik}</td><td>{b.nama ?? "—"}</td><td>{b.jabatan ?? "—"}</td>
                      {b.minggu.map((m) => (
                        <td key={m.w} className={m.selesai ? "" : "muted"}>
                          {m.tt ? `TT ${pct(m.tt.visit, m.tt.bahan)} / ${pct(m.tt.interaksi, m.tt.bahan)}` : ""}
                          {m.tt && m.sa ? <br /> : null}
                          {m.sa ? `SA ${pct(m.sa.visit, m.sa.bahan)} / ${pct(m.sa.interaksi, m.sa.bahan)}` : ""}
                          {m.penalty > 0 && <><br /><span className="pr-bad">−{m.penalty.toFixed(2)}</span></>}
                        </td>
                      ))}
                      <td className="r num"><b>{b.totalPenalty ? `−${b.totalPenalty.toFixed(2)}` : "0"}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "progresif" && (
        <section className="card card-pad mt">
          {progresif === null ? <p className="muted">Hanya tersedia untuk periode berjalan (data tarikan API terakhir).</p> : (
            <div className="tabel-scroll">
              <table className="pa-tabel">
                <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th><th>Cabang</th>
                  <th className="r">BTC 1-30 (≥30/40)</th><th className="r">31-60 (≥5/8)</th><th className="r">61-90 (≥2/4)</th>
                  <th className="r">91+ (≥2/4)</th><th className="r">Insentif progresif</th><th>Rincian</th></tr></thead>
                <tbody>
                  {progresif.filter((b) => cocok(`${b.nik} ${b.nama ?? ""} ${b.jabatan ?? ""} ${b.cabang ?? ""}`)).map((b) => (
                    <tr key={b.nik}>
                      <td className="num">{b.nik}</td><td>{b.nama ?? "—"}</td><td>{b.jabatan ?? "—"}</td><td>{b.cabang ?? "—"}</td>
                      <td className="r num">{b.b130}</td><td className="r num">{b.b3160}</td>
                      <td className="r num">{b.b6190}</td><td className="r num">{b.b91}</td>
                      <td className="r num"><b>{rp(b.insentif)}</b></td><td className="muted">{b.rincian}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
