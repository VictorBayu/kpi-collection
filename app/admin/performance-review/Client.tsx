"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import KotakCari from "@/components/KotakCari";
import { namaPeriode } from "@/lib/format";
import type { BarisReview, BarisChampion, BarisOtong, BarisHM, BarisProgresif, BarisRegularity, DetailRegularity } from "@/lib/performance";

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

export default function Client({ periode, review, champion, otong, hm, progresif, reg }: {
  periode: string;
  review: { baris: BarisReview[]; bulan: string[]; adaCelah: boolean };
  champion: BarisChampion[]; otong: BarisOtong[];
  hm: { tgl: string | null; baris: BarisHM[] }; progresif: BarisProgresif[] | null;
  reg: { baris: BarisRegularity[]; adaLkh: boolean } | null;
}) {
  const pctN = (a: number, b: number) => (b ? (a / b) * 100 : null);
  const [tab, setTab] = useState<(typeof TAB)[number]["k"]>("review");
  const [cari, setCari] = useState("");
  const [kat, setKat] = useState("");
  const [cabang, setCabang] = useState("");
  const [sel, setSel] = useState<SelReg | null>(null);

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

  const selReg = (b: BarisRegularity, w: number, kat: "TT" | "SA", jenis: "visit" | "interaksi") => {
    const m = b.minggu[w - 1];
    const v = kat === "TT" ? m.tt : m.sa;
    if (!v) return <td className="r num muted">—</td>;
    const p = pctN(v[jenis], v.bahan);
    const target = TARGET_REG[kat === "TT" ? "tt" : "sa"][jenis][w - 1];
    const kelas = p === null ? "muted" : m.selesai && p < target ? "pr-bad" : !m.selesai ? "muted" : "";
    return (
      <td className="r num">
        <button className={`pr-angka ${kelas}`} onClick={() => setSel({ b, w, jenis: { kat, ukur: jenis } })}
                aria-label={`Rincian ${kat} ${jenis} minggu ${w} ${b.nama ?? b.nik}`}>
          {p === null ? "—" : `${p.toFixed(1)}%`}
        </button>
      </td>
    );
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
          <p className="muted">
            Data LKH ditarik otomatis terjadwal. Penarikan manual dan isi data LKH ada di{" "}
            <Link href="/admin/data-api?tab=lkh">Data API › LKH</Link>.
          </p>
          {reg === null ? <p className="muted mt">Hanya tersedia untuk periode berjalan.</p> : !reg.adaLkh ? (
            <p className="muted mt">Belum ada data LKH bulan ini.</p>
          ) : (
            <>
              <div className="pr-legend mt" aria-label="Keterangan kolom">
                <div><b>TT V</b><span>Tagihan Turun · Visit — % kontrak Current yang sudah dikunjungi (tipe aktivitas Visit). Target 90%.</span></div>
                <div><b>TT I</b><span>Tagihan Turun · Interaksi — % kontrak Current yang sudah bertemu debitur/pasangan/keluarga. Target 75%.</span></div>
                <div><b>SA V</b><span>SA (1-30 &amp; 31-60) · Visit — % kontrak SA yang sudah dikunjungi. Target 25% (minggu 1–2), 20% (minggu 3–4).</span></div>
                <div><b>SA I</b><span>SA · Interaksi — % kontrak SA yang sudah berinteraksi. Target 20% (minggu 1–2), 17,5% (minggu 3–4).</span></div>
                <div><b>Pen.</b><span>Penalty KPI minggu itu: −0,15 (minggu 1–2) / −0,10 (minggu 3–4) per target tidak tercapai; bobot 50% bila memegang TT dan SA.</span></div>
                <div className="pr-legend-cat">
                  Persentase kumulatif sejak tanggal 1 s.d. akhir minggu. <span className="pr-bad">Merah</span> = di bawah target pada minggu yang sudah selesai;
                  abu-abu = minggu berjalan (belum dinilai). Klik angka untuk melihat rinciannya.
                </div>
              </div>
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
                        <th className="r pr-minggu" title="Tagihan Turun · Visit">TT V</th><th className="r" title="Tagihan Turun · Interaksi">TT I</th>
                        <th className="r" title="SA · Visit">SA V</th><th className="r" title="SA · Interaksi">SA I</th><th className="r" title="Penalty KPI minggu ini">Pen.</th>
                      </Fragment>
                    ))}
                  </tr>
                </>}
                render={(b) => (
                  <tr key={b.nik}>
                    <Pic nik={b.nik} nama={b.nama} /><td>{b.jabatan ?? "—"}</td>
                    {b.minggu.map((m) => (
                      <Fragment key={m.w}>
                        {selReg(b, m.w, "TT", "visit")}
                        {selReg(b, m.w, "TT", "interaksi")}
                        {selReg(b, m.w, "SA", "visit")}
                        {selReg(b, m.w, "SA", "interaksi")}
                        <td className="r num">
                          <button className={`pr-angka ${m.penalty > 0 ? "pr-bad" : "muted"}`} onClick={() => setSel({ b, w: m.w, jenis: "pen" })}>
                            {m.penalty > 0 ? `−${m.penalty.toFixed(2)}` : "0"}
                          </button>
                        </td>
                      </Fragment>
                    ))}
                    <td className="r num">
                      <button className="pr-angka" onClick={() => setSel({ b, w: 0, jenis: "total" })}>
                        <b>{b.totalPenalty ? `−${b.totalPenalty.toFixed(2)}` : "0"}</b>
                      </button>
                    </td>
                  </tr>
                )} />
            </>
          )}
        </section>
      )}
      {sel && <ModalRegularity sel={sel} periode={periode} onTutup={() => setSel(null)} />}
    </>
  );
}

type SelReg = { b: BarisRegularity; w: number; jenis: "pen" | "total" | { kat: "TT" | "SA"; ukur: "visit" | "interaksi" } };
const fmtTgl = (s: string) => new Date(s + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });

/** Rincian angka regularity dalam lembar modal: ringkasan, rumus, lalu data pembentuknya. */
function ModalRegularity({ sel, periode, onTutup }: { sel: SelReg; periode: string; onTutup: () => void }) {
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
