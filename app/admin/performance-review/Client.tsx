"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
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
/** Target regularity per minggu (sama dengan lib/performance.ts) untuk pewarnaan sel. */
const TARGET_REG = {
  tt: { visit: [90, 90, 90, 90], interaksi: [75, 75, 75, 75] },
  sa: { visit: [25, 25, 20, 20], interaksi: [20, 20, 17.5, 17.5] },
};
const TANPA = "(Tanpa cabang)";
const cab = (c: string | null | undefined) => (c && c.trim() ? c.trim() : TANPA);

/** Sel PIC: nama di atas, NIK kecil di bawah. Kolom ini menempel di kiri saat digulir. */
function Pic({ nik, nama, extra }: { nik: string; nama: string | null; extra?: ReactNode }) {
  return (
    <td className="pr-pic">
      <div className="pr-nama">{nama ?? "—"}{extra}</div>
      <div className="pr-nik num">{nik}</div>
    </td>
  );
}

/** Tabel dengan gulir horizontal & vertikal, header menempel, dan baris pemisah per cabang. */
function Tabel<T>({ kepala, baris, kolom, cabangDari, render, kosong = "Tidak ada data", kelompok }: {
  kepala: ReactNode; baris: T[]; kolom: number; cabangDari: (b: T) => string;
  render: (b: T, i: number) => ReactNode; kosong?: string; kelompok: boolean;
}) {
  const grup = useMemo(() => {
    const m = new Map<string, T[]>();
    for (const b of baris) {
      const c = cabangDari(b);
      if (!m.has(c)) m.set(c, []);
      m.get(c)!.push(b);
    }
    return [...m.entries()].sort(([a], [b]) => (a === TANPA ? 1 : b === TANPA ? -1 : a.localeCompare(b)));
  }, [baris, cabangDari]);
  return (
    <div className="pr-scroll mt">
      <table className="pa-tabel pr-tbl">
        <thead>{kepala}</thead>
        <tbody>
          {grup.map(([c, isi]) => (
            <Fragment key={c}>
              {kelompok && (
                <tr className="pr-grup"><td colSpan={kolom}><span>{c}</span> <span className="muted">· {isi.length} baris</span></td></tr>
              )}
              {isi.map(render)}
            </Fragment>
          ))}
          {!baris.length && <tr><td colSpan={kolom} className="empty">{kosong}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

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
    const j = await r.json().catch(() => ({}));
    setTarik(r.ok ? `${j.jumlahBaris} aktivitas dari ${j.cabangDiminta} cabang${j.cabangGagal?.length ? `, ${j.cabangGagal.length} gagal` : ""}. Muat ulang halaman.` : (j.error ?? `Gagal (HTTP ${r.status})`));
  };
  const pctN = (a: number, b: number) => (b ? (a / b) * 100 : null);
  const [tab, setTab] = useState<(typeof TAB)[number]["k"]>("review");
  const [cari, setCari] = useState("");
  const [kat, setKat] = useState("");
  const [cabang, setCabang] = useState("");

  const daftarCabang = useMemo(() => {
    const s = new Set<string>();
    review.baris.forEach((b) => s.add(cab(b.cabang)));
    otong.forEach((b) => s.add(cab(b.cabang)));
    hm.baris.forEach((b) => s.add(cab(b.cabang)));
    progresif?.forEach((b) => s.add(cab(b.cabang)));
    reg?.baris.forEach((b) => s.add(cab(b.cabang)));
    return [...s].sort((a, b) => (a === TANPA ? 1 : b === TANPA ? -1 : a.localeCompare(b)));
  }, [review, otong, hm, progresif, reg]);

  const q = cari.trim().toLowerCase();
  const lolos = (teks: string, c: string | null | undefined) =>
    (!cabang || cab(c) === cabang) && (!q || teks.toLowerCase().includes(q));
  const kelompok = !cabang;
  const byCab = (b: { cabang?: string | null }) => cab(b.cabang);

  const reviewTampil = review.baris.filter((b) => (!kat || b.kategori === kat) && lolos(`${b.nik} ${b.nama} ${b.jabatan}`, b.cabang));
  const hitung = (k: string) => review.baris.filter((b) => b.kategori === k && (!cabang || cab(b.cabang) === cabang)).length;
  const otongTampil = otong.filter((o) => lolos(`${o.nik} ${o.nama} ${o.jabatan}`, o.cabang));
  const champTampil = champion.filter((c) => (!cabang || c.level !== "Cabang" || c.lingkup === cabang)
    && (!q || `${c.lingkup} ${c.nik} ${c.nama} ${c.jabatan}`.toLowerCase().includes(q)));
  const hmTampil = hm.baris.filter((b) => lolos(`${b.nik} ${b.nama ?? ""} ${b.jabatan ?? ""} ${b.indikator}`, b.cabang));
  const progTampil = (progresif ?? []).filter((b) => lolos(`${b.nik} ${b.nama ?? ""} ${b.jabatan ?? ""}`, b.cabang));
  const regTampil = (reg?.baris ?? []).filter((b) => lolos(`${b.nik} ${b.nama ?? ""} ${b.jabatan ?? ""}`, b.cabang));

  const jumlah: Record<string, number> = {
    review: reviewTampil.length, otong: otongTampil.length, champion: champTampil.length,
    hm: hmTampil.length, progresif: progTampil.length, reg: regTampil.length,
  };

  const selReg = (n: number, b: number, target: number, selesai: boolean) => {
    const p = pctN(n, b);
    if (p === null) return <td className="r num muted">—</td>;
    return <td className={`r num ${selesai && p < target ? "pr-bad" : !selesai ? "muted" : ""}`}>{p.toFixed(1)}%</td>;
  };

  return (
    <>
      <div className="pr-tab">
        {TAB.map((t) => (
          <button key={t.k} className={`btn ${tab === t.k ? "" : "ghost"} sm`} onClick={() => setTab(t.k)}>{t.l}</button>
        ))}
      </div>

      <div className="pr-alat mt">
        <label className="pr-pilih">
          <span className="muted">Cabang</span>
          <select value={cabang} onChange={(e) => setCabang(e.target.value)}>
            <option value="">Semua cabang ({daftarCabang.length})</option>
            {daftarCabang.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <KotakCari nilai={cari} onUbah={setCari} placeholder="Cari NIK, nama, jabatan" />
        <span className="muted pr-jumlah">{jumlah[tab].toLocaleString("id-ID")} baris</span>
      </div>

      {tab === "review" && (
        <section className="card card-pad mt">
          <div className="pr-tab">
            {["", "OTONG", "HUNTER", "CHAMPION"].map((k) => (
              <button key={k} className={`btn ${kat === k ? "" : "ghost"} sm`} onClick={() => setKat(k)}>
                {k || "Semua"} ({k ? hitung(k) : review.baris.filter((b) => !cabang || cab(b.cabang) === cabang).length})
              </button>
            ))}
          </div>
          {review.adaCelah && (
            <p className="muted mt">Ada bulan tanpa data KPI di sistem; bulan itu dilewati saat menghitung bulan berturut-turut.</p>
          )}
          <Tabel kelompok={kelompok} baris={reviewTampil} kolom={6 + review.bulan.length} cabangDari={byCab}
            kepala={<tr>
              <th className="pr-pic">PIC</th><th>Jabatan</th>
              <th className="r">KPI</th><th>Kategori</th><th className="r">Bulan ke</th><th className="pr-lebar">Tindak lanjut</th>
              {review.bulan.map((b) => <th key={b} className="r">{namaPeriode(b).slice(0, 3)} {b.slice(2, 4)}</th>)}
            </tr>}
            render={(b) => (
              <tr key={b.nik}>
                <Pic nik={b.nik} nama={b.nama} extra={b.penanda.map((p) => <span key={p} className="pr-tanda">{p}</span>)} />
                <td>{b.jabatan}</td>
                <td className="r num"><b>{b.kpi.toFixed(2)}</b></td>
                <td><span className={`pr-kat ${WARNA[b.kategori]}`}>{b.kategori}</span></td>
                <td className="r num">{b.bulanKe}</td>
                <td className="pr-lebar">{b.tindakan}</td>
                {b.riwayat.map((r) => (
                  <td key={r.periode} className={`r num ${r.kpi === null ? "muted" : r.kpi < 2 ? "pr-bad" : r.kpi < 3 ? "pr-warn" : ""}`}>
                    {r.kpi === null ? "—" : r.kpi.toFixed(2)}
                  </td>
                ))}
              </tr>
            )} />
        </section>
      )}

      {tab === "otong" && (
        <section className="card card-pad mt">
          <Tabel kelompok={kelompok} baris={otongTampil} kolom={14} cabangDari={byCab}
            kepala={<tr>
              <th className="pr-pic">PIC</th><th>Jabatan</th><th>Kategori tim</th>
              <th className="r">Tim</th><th className="r">KPI ≥ 3</th><th className="r">Rasio</th><th className="r">Target</th>
              <th className="r">Maksimal</th><th className="r">Insentif</th><th className="r">OTONG 3 bln</th><th className="r">HUNTER 3 bln</th>
              <th className="r">Penalty</th><th className="r">Bersih</th><th className="pr-lebar">Catatan</th>
            </tr>}
            render={(o) => (
              <tr key={o.nik}>
                <Pic nik={o.nik} nama={o.nama} />
                <td>{o.jabatan}</td><td>{o.kategoriTim}</td>
                <td className="r num">{o.jumlahTim}</td><td className="r num">{o.timKpi3}</td>
                <td className="r num">{o.rasio.toFixed(1)}%</td><td className="r num">{o.target}%</td>
                <td className="r num">{rp(o.maksimal)}</td><td className="r num">{rp(o.insentifKotor)}</td>
                <td className="r num">{o.otong3}</td><td className="r num">{o.hunter3}</td>
                <td className="r num">{rp(o.penalty)}</td><td className="r num"><b>{rp(o.insentifBersih)}</b></td>
                <td className="muted pr-lebar">{o.catatan}</td>
              </tr>
            )} />
        </section>
      )}

      {tab === "champion" && (
        <section className="card card-pad mt">
          <Tabel kelompok={false} baris={champTampil} kolom={9} cabangDari={(c) => c.level}
            kepala={<tr>
              <th>Level</th><th>Lingkup</th><th className="pr-pic">PIC</th><th>Jabatan</th>
              <th className="r">KPI</th><th className="r">SR rata-rata</th><th className="r">Peserta</th>
              <th className="r">Hadiah maks.</th><th className="pr-lebar">Catatan</th>
            </tr>}
            render={(c) => (
              <tr key={`${c.level}|${c.lingkup}`}>
                <td>{c.level}</td><td>{c.lingkup}</td><Pic nik={c.nik} nama={c.nama} /><td>{c.jabatan}</td>
                <td className="r num"><b>{c.kpi.toFixed(2)}</b></td>
                <td className="r num">{c.sr === null ? "—" : `${c.sr.toFixed(2)}%`}</td>
                <td className="r num">{c.jumlahPeserta}</td>
                <td className="r num">{rp(c.hadiahMaks)}</td>
                <td className="muted pr-lebar">{c.catatan}</td>
              </tr>
            )} />
        </section>
      )}

      {tab === "hm" && (
        <section className="card card-pad mt">
          <p className="muted">
            {hm.tgl ? `Tanggal Half Month: ${hm.tgl}. Snapshot = hasil tarikan terakhir sampai tanggal itu.`
                    : "Tanggal Half Month periode ini belum diatur di Pengaturan Kebijakan."}
          </p>
          <Tabel kelompok={kelompok} baris={hmTampil} kolom={8} cabangDari={byCab} kosong="Belum ada snapshot"
            kepala={<tr><th className="pr-pic">PIC</th><th>Jabatan</th><th>Produk</th><th>Indikator</th>
              <th className="r">Pencapaian</th><th className="r">Target</th><th>Status</th><th>Diambil</th></tr>}
            render={(b) => (
              <tr key={`${b.nik}|${b.produk}|${b.indikator}`}>
                <Pic nik={b.nik} nama={b.nama} />
                <td>{b.jabatan}</td><td>{b.produk}</td><td>{b.indikator}</td>
                <td className="r num">{b.pencapaian === null ? "—" : `${b.pencapaian.toFixed(2)}%`}</td>
                <td className="r num">{b.target}%</td>
                <td><span className={`pr-kat ${b.capai ? "good" : "bad"}`}>{b.capai ? "Tercapai" : "Tidak"}</span></td>
                <td className="num">{b.diambil.slice(0, 16).replace("T", " ")}</td>
              </tr>
            )} />
        </section>
      )}

      {tab === "progresif" && (
        <section className="card card-pad mt">
          {progresif === null ? <p className="muted">Hanya tersedia untuk periode berjalan (data tarikan API terakhir).</p> : (
            <Tabel kelompok={kelompok} baris={progTampil} kolom={8} cabangDari={byCab}
              kepala={<tr><th className="pr-pic">PIC</th><th>Jabatan</th>
                <th className="r">BTC 1-30<br /><span className="muted">≥30 / 40</span></th>
                <th className="r">31-60<br /><span className="muted">≥5 / 8</span></th>
                <th className="r">61-90<br /><span className="muted">≥2 / 4</span></th>
                <th className="r">91+<br /><span className="muted">≥2 / 4</span></th>
                <th className="r">Insentif progresif</th><th className="pr-lebar">Rincian</th></tr>}
              render={(b) => (
                <tr key={b.nik}>
                  <Pic nik={b.nik} nama={b.nama} /><td>{b.jabatan ?? "—"}</td>
                  <td className="r num">{b.b130}</td><td className="r num">{b.b3160}</td>
                  <td className="r num">{b.b6190}</td><td className="r num">{b.b91}</td>
                  <td className="r num"><b>{rp(b.insentif)}</b></td><td className="muted pr-lebar">{b.rincian}</td>
                </tr>
              )} />
          )}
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
            <>
              <p className="muted mt">V = visit, I = interaksi, kumulatif sejak tanggal 1. Merah = di bawah target pada minggu yang sudah selesai; abu-abu = minggu berjalan.</p>
              <Tabel kelompok={kelompok} baris={regTampil} kolom={3 + 4 * 5} cabangDari={byCab}
                kepala={<>
                  <tr>
                    <th className="pr-pic" rowSpan={2}>PIC</th><th rowSpan={2}>Jabatan</th>
                    {[1, 2, 3, 4].map((w) => <th key={w} colSpan={5} className="pr-minggu">Minggu {w}</th>)}
                    <th className="r" rowSpan={2}>Total penalty</th>
                  </tr>
                  <tr className="pr-sub">
                    {[1, 2, 3, 4].map((w) => (
                      <Fragment key={w}>
                        <th className="r pr-minggu">TT V</th><th className="r">TT I</th><th className="r">SA V</th><th className="r">SA I</th><th className="r">Pen.</th>
                      </Fragment>
                    ))}
                  </tr>
                </>}
                render={(b) => (
                  <tr key={b.nik}>
                    <Pic nik={b.nik} nama={b.nama} /><td>{b.jabatan ?? "—"}</td>
                    {b.minggu.map((m) => {
                      const i = m.w - 1;
                      const kos = <td className="r num muted">—</td>;
                      return (
                        <Fragment key={m.w}>
                          {m.tt ? selReg(m.tt.visit, m.tt.bahan, TARGET_REG.tt.visit[i], m.selesai) : kos}
                          {m.tt ? selReg(m.tt.interaksi, m.tt.bahan, TARGET_REG.tt.interaksi[i], m.selesai) : kos}
                          {m.sa ? selReg(m.sa.visit, m.sa.bahan, TARGET_REG.sa.visit[i], m.selesai) : kos}
                          {m.sa ? selReg(m.sa.interaksi, m.sa.bahan, TARGET_REG.sa.interaksi[i], m.selesai) : kos}
                          <td className={`r num ${m.penalty > 0 ? "pr-bad" : "muted"}`}>{m.penalty > 0 ? `−${m.penalty.toFixed(2)}` : "0"}</td>
                        </Fragment>
                      );
                    })}
                    <td className="r num"><b>{b.totalPenalty ? `−${b.totalPenalty.toFixed(2)}` : "0"}</b></td>
                  </tr>
                )} />
            </>
          )}
        </section>
      )}
    </>
  );
}
