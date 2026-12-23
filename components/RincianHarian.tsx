"use client";

import { useId, useState } from "react";
import { rp, angka, nilai, tebakSatuan } from "@/lib/format";
import type { progresNik, ringkasHarian } from "@/lib/harian";
import Ikon from "./Ikon";
import KartuEfek from "./KartuEfek";
import type { Efek } from "@/lib/efek";

type Baris = Awaited<ReturnType<typeof progresNik>>[number];
type Ringkas = Awaited<ReturnType<typeof ringkasHarian>>;
type Pita = Baris["pita"][number];
/** Yang dibutuhkan tabel; Data KPI mengirim teks jadi karena baris Excel lama satuannya beda. */
export type BarisTabel = Pick<Baris, "indikator" | "produk" | "satuan" | "pencapaian" | "skorKpi" | "bobot" | "bobotInsentif" | "peran" | "nominalBaris" | "gerbangGagal" | "persenSudah" | "pita" | "infoTarget">
  & { teksPencapaian?: string; saldo?: string };

/**
 * Format pencapaian yang paham apakah nilainya sudah berupa persen.
 *
 * Indikator dengan "kalikan 100" menyimpan pencapaian sebagai angka persen
 * (35,04), bukan rasio (0,3504). Formatter persen umum selalu mengalikan
 * 100, jadi untuk nilai yang sudah persen kita cukup menempelkan "%" —
 * kalau tidak, 35,04 tampil jadi 3504%.
 */
function pencapaianTampil(
  v: number | null, satuan: string, persenSudah: boolean,
): string {
  if (v === null) return "—";
  if (persenSudah && satuan === "persen") {
    return v.toLocaleString("id-ID", { maximumFractionDigits: 2 }) + "%";
  }
  return nilai(v, satuan);
}

/** Angka ambang pita apa adanya (bukan rasio ×100): 82 → "82%", 90 → "90%". */
function ambangTampil(v: number | null, satuan: string, persenSudah: boolean): string {
  if (v === null) return "∞";
  if (persenSudah && satuan === "persen") {
    return v.toLocaleString("id-ID", { maximumFractionDigits: 2 }) + "%";
  }
  return nilai(v, satuan);
}

/**
 * Target tingkat berikutnya: tepi pita terdekat yang nilai KPI-nya lebih
 * tinggi dari skor sekarang. Tiap pita punya dua tepi (min → poinMin,
 * max → poinMax), jadi aturan ini berlaku untuk indikator biasa, terbalik
 * (makin kecil makin baik), maupun bertangga. Null bila sudah maksimal.
 */
function targetBerikut(pita: Pita[], pencapaian: number | null, skor: number | null) {
  if (pencapaian === null || skor === null) return null;
  const tepi = pita.flatMap((b) => {
    const datar = b.poinMin === b.poinMax;
    return [
      { ambang: b.min, poin: b.poinMin, bawah: false },
      // Tepi atas tidak termasuk pitanya: pada pita bertangga harus benar-benar di bawahnya.
      { ambang: b.max, poin: b.poinMax, bawah: datar },
    ];
  }).filter((t): t is { ambang: number; poin: number; bawah: boolean } => t.ambang !== null && t.poin !== null && t.poin > skor + 0.005);
  tepi.sort((x, y) => x.poin - y.poin || Math.abs(x.ambang - pencapaian) - Math.abs(y.ambang - pencapaian) || Number(x.bawah) - Number(y.bawah));
  const t = tepi[0];
  if (!t) return null;
  const turun = t.ambang <= pencapaian;
  return { ...t, turun, bawah: t.bawah && turun };
}

/**
 * Rincian progres harian satu orang.
 *
 * Indikator dipisah menurut perannya, bukan disatukan dalam satu tabel
 * panjang. Alasannya bukan kerapian: indikator yang menilai KPI, yang
 * membayar nominal, yang menambah/mengurangi, dan yang cuma jadi bahan
 * syarat menuntut tindakan yang berbeda-beda. Dicampur jadi satu, pembaca
 * mengira semuanya sama-sama perlu dikejar.
 */

const JUDUL: Record<string, { judul: string; ket: string }> = {
  nominal: {
    judul: "Insentif bersyarat",
    ket: "Cair penuh bila semua syarat lolos; nol bila ada satu yang gagal.",
  },
  kpi: {
    judul: "Indikator KPI & insentif reguler",
    ket: "Menyumbang skor sesuai bobotnya masing-masing.",
  },
  reward: { judul: "Reward", ket: "Menambah nominal insentif." },
  penalty: { judul: "Penalty", ket: "Mengurangi nominal insentif." },
  tier: { judul: "Penentu tier", ket: "Menentukan tier, tidak ikut skor." },
  pendukung: {
    judul: "Angka pendukung",
    ket: "Tidak dinilai dan tidak dibayar — hanya bahan syarat.",
  },
};

const URUT = ["kpi", "tier", "nominal", "reward", "penalty", "pendukung"];
const PERAN_EFEK = new Set(["nominal", "reward", "penalty"]);

const IKON_PERAN: Record<string, string> = {
  nominal: "shield", kpi: "chart", reward: "plus", penalty: "trendDown", tier: "layers", pendukung: "file",
};

export default function RincianHarian({
  ringkas, baris, efek = [],
}: { ringkas: Ringkas; baris: Baris[]; efek?: Efek[] }) {
  // 'reguler' adalah nilai lama yang setara 'kpi'; disatukan supaya tidak
  // muncul sebagai kelompok kembar yang membingungkan.
  const kelompok = new Map<string, Baris[]>();
  for (const b of baris) {
    const k = b.peran === "reguler" ? "kpi" : (b.peran || "kpi");
    kelompok.set(k, [...(kelompok.get(k) ?? []), b]);
  }

  const adaRincian = ringkas.dasar || ringkas.reward || ringkas.penalty;

  return (
    <>
      <div className="hr-ringkas">
        <div className="hr-m">
          <div className="hr-m-atas">
            <span className="km-label">Skor berjalan</span>
            <span className="km-ikon accent"><Ikon nama="gauge" ukuran={18} /></span>
          </div>
          <b className={"num " + (ringkas.skor === null ? "" : ringkas.skor >= 4 ? "good" : ringkas.skor < 3 ? "bad" : "mid")}>
            {ringkas.skor === null ? "—" : angka(ringkas.skor)}<small>/ 5,00</small>
          </b>
          <span className="rk-m-bar">
            <i className={ringkas.skor === null ? "" : ringkas.skor >= 4 ? "good" : ringkas.skor < 3 ? "bad" : ""}
               style={{ width: `${Math.min(100, ((ringkas.skor ?? 0) / 5) * 100)}%` }} />
          </span>
          <span className="hr-m-cat"><Ikon nama="checkCircle" ukuran={14} /> {ringkas.dinilai} indikator dinilai</span>
        </div>
        <div className="hr-m">
          <div className="hr-m-atas">
            <span className="km-label">Di bawah KPI 3</span>
            <span className={"km-ikon " + (ringkas.bawah ? "warn" : "good")}><Ikon nama={ringkas.bawah ? "alert" : "checkCircle"} ukuran={18} /></span>
          </div>
          <b className={"num " + (ringkas.bawah ? "bad" : "good")}>
            {ringkas.bawah}<small>indikator</small>
          </b>
          <span className="rk-m-bar">
            <i className="bad" style={{ width: `${ringkas.dinilai ? (ringkas.bawah / ringkas.dinilai) * 100 : 0}%` }} />
          </span>
          <span className="hr-m-cat">{ringkas.bawah ? "Perlu dikejar sebelum bulan ditutup" : "Semua indikator di atas ambang"}</span>
        </div>
        <div className="hr-m sorot">
          <div className="hr-m-atas">
            <span className="km-label">Proyeksi insentif <span className="km-lencana warn">Belum final</span></span>
            <span className="km-ikon good"><Ikon nama="wallet" ukuran={18} /></span>
          </div>
          <b className="num">{rp(ringkas.insentif)}</b>
          {adaRincian ? (
            <span className="hr-rincian num">
              {rp(ringkas.dasar)} pokok
              {ringkas.reward ? <> <em className="naik">+ {rp(ringkas.reward)}</em></> : null}
              {ringkas.penalty ? <> <em className="turun">− {rp(ringkas.penalty)}</em></> : null}
            </span>
          ) : (
            <span className="hr-m-cat">Estimasi dari aturan insentif yang berlaku</span>
          )}
        </div>
      </div>

      {/* Indikator berperan "pendukung" hanya bahan syarat — tidak dinilai,
          tidak dibayar, dan sengaja tidak dimunculkan di KPI Harian supaya
          tidak dikira angka yang perlu dikejar. Auditnya tetap tersedia di
          Tracing KPI, yang memang dibuat untuk itu. */}
      {/* Reward, penalty, dan nominal bersyarat tampil sebagai kartu dengan
          poin pendukungnya (syarat, penentu nominal) di dalamnya — bukan
          tabel lepas yang menampilkan hasil rumus seperti "199 unit". */}
      {URUT.filter((p) => p !== "pendukung" && kelompok.has(p) && !(efek.length && PERAN_EFEK.has(p)))
        .map((peran) => (
          <KelompokPeran key={peran} peran={peran} isi={kelompok.get(peran)!} />
        ))}
      <KartuEfek efek={efek} />

      {!baris.length && (
        <div className="card card-pad">
          <p className="muted">
            Belum ada indikator terhitung untuk bulan berjalan. Ini terjadi bila
            jabatan · produk yang bersangkutan belum didaftarkan ke indikator
            mana pun, atau data API-nya belum ditarik.
          </p>
        </div>
      )}
    </>
  );
}

export function KelompokPeran({ peran, isi, judul, ket, lencana }: { peran: string; isi: BarisTabel[]; judul?: string; ket?: string; lencana?: React.ReactNode }) {
  const bawaan = JUDUL[peran] ?? { judul: peran, ket: "" };
  const info = { judul: judul ?? bawaan.judul, ket: ket ?? bawaan.ket };
  const adaSaldo = isi.some((b) => b.saldo !== undefined);
  const nominalPeran = peran === "nominal";
  // Sebagian indikator memakai pita; kalau ada satu saja, kolom "Target
  // berikutnya" ditampilkan untuk seluruh kelompok agar rata.
  const adaPita = !nominalPeran && isi.some((b) => b.pita.length > 0);

  return (
    <section className="card mb hr-grup rh-rapi">
      <div className="hr-grup-kepala">
        <span className={"hr-grup-ikon ik-" + peran}><Ikon nama={IKON_PERAN[peran] ?? "table"} ukuran={18} /></span>
        <div>
          <h3>{info.judul}</h3>
          <p className="muted small">{info.ket}</p>
        </div>
        {lencana ?? <span className="hr-grup-jml num">{isi.length} indikator</span>}
      </div>
      <div className="tabel-scroll">
      <table className={"dk-tabel rh-tabel hr-tabel-rinci" + (nominalPeran ? "" : " rh-tetap")}>
        {!nominalPeran && <colgroup>
          <col className="kol-nama" /><col className={adaSaldo ? "kol-capai lebar" : "kol-capai"} /><col className="kol-nilai" />
          {adaPita && <col className="kol-target" />}<col className="kol-bobot" />{adaPita && <col className="kol-panah" />}
        </colgroup>}
        <thead>
          <tr>
            <th>Indikator</th>
            <th className="r">Pencapaian</th>
            {nominalPeran ? (
              <th className="r">Nominal</th>
            ) : (
              <>
                <th className="rh-kiri">Nilai KPI</th>
                {adaPita && <th>Target berikutnya</th>}
                <th className="r">Bobot</th>
                {adaPita && <th className="rh-panah"><span className="sr-only">Rincian</span></th>}
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {isi.map((b, i) => (
            <BarisIndikator key={i} b={b} nominalPeran={nominalPeran} adaPita={adaPita} />
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}

function BarisIndikator({
  b, nominalPeran, adaPita,
}: { b: BarisTabel; nominalPeran: boolean; adaPita: boolean }) {
  const [buka, setBuka] = useState(false);
  const satuan = b.satuan ?? tebakSatuan(b.indikator, b.pencapaian);
  const persenSudah = b.persenSudah ?? false;
  const lv = b.skorKpi === null ? null : b.skorKpi >= 4 ? 4 : b.skorKpi >= 3 ? 3 : 0;
  const punyaPita = b.pita.length > 0;
  const next = punyaPita ? targetBerikut(b.pita, b.pencapaian, b.skorKpi) : null;
  const kolom = nominalPeran ? 3 : adaPita ? 6 : 4;
  const id = useId();

  return (
    <>
      <tr className={punyaPita && !nominalPeran ? "bisa-buka" : undefined} onClick={punyaPita && !nominalPeran ? () => setBuka((v) => !v) : undefined}>
        <td>
          <div className="dk-nama">{b.indikator}</div>
          {b.produk && <div className="dk-produk">{b.produk}</div>}
          {nominalPeran && (
            b.gerbangGagal
              ? <div className="rk-gerbang gagal"><b>Tidak cair — syarat gagal</b><span>{b.gerbangGagal}</span></div>
              : b.nominalBaris
              ? <div className="rk-gerbang lolos"><b>Semua syarat lolos</b></div>
              : null
          )}
        </td>
        <td className="r num dk-nilai" data-l="Pencapaian">{b.teksPencapaian ?? pencapaianTampil(b.pencapaian, satuan, persenSudah)}{b.saldo && <small className="rh-sub">dari {b.saldo}</small>}</td>
        {nominalPeran ? (
          <td className="r num" data-l="Nominal">
            <b className={b.nominalBaris ? "" : "faint"}>{rp(b.nominalBaris ?? 0)}</b>
          </td>
        ) : (
          <>
            <td className="rh-kiri" data-l="Nilai KPI">
              <div className={"rh-skor" + (lv === 0 ? " bahaya" : lv === 4 ? " baik" : "")}>
                <b className="num">{b.skorKpi === null ? "—" : angka(b.skorKpi)}</b>
                {b.skorKpi !== null && <>
                  <span className="rh-meter" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <i key={i}><em style={{ width: `${Math.max(0, Math.min(1, b.skorKpi! - i)) * 100}%` }} /></i>)}</span>
                  <span className="sr-only">dari 5{lv === 0 ? ", di bawah KPI 3" : ""}</span>
                </>}
              </div>
            </td>
            {adaPita && (
              <td data-l="Target berikutnya">
                {next ? (
                  <>
                    <b className="rh-tuju num">{next.bawah ? "Di bawah" : next.turun ? "Turun ke" : "Naik ke"} {ambangTampil(next.ambang, satuan, persenSudah)}</b>
                    <small className="rh-sub">untuk KPI {angka(next.poin, next.poin % 1 ? 2 : 0)}</small>
                  </>
                ) : punyaPita && b.skorKpi !== null ? (
                  <span className="rh-maks"><Ikon nama="check" ukuran={14} tebal={2.4} /> Sudah maksimal</span>
                ) : <span className="faint">—</span>}
              </td>
            )}
            <td className="r num" data-l="Bobot">
              {b.bobot === null && b.bobotInsentif === null ? "—"
                : b.bobot === b.bobotInsentif ? <><b className="rh-tuju">{b.bobot}%</b><small className="rh-sub">KPI dan insentif</small></>
                : <>
                  {b.bobot !== null && <span className="rh-bobot">KPI <b>{b.bobot}%</b></span>}
                  {b.bobotInsentif !== null && <span className="rh-bobot">Insentif <b>{b.bobotInsentif}%</b></span>}</>}
            </td>
            {adaPita && (
              <td className="rh-panah">
                {punyaPita && (
                  <button type="button" aria-expanded={buka} aria-controls={id} aria-label={`Band nilai ${b.indikator}`}
                          onClick={(e) => { e.stopPropagation(); setBuka((v) => !v); }}>
                    <Ikon nama="chevronRight" ukuran={16} />
                  </button>)}
              </td>)}
          </>
        )}
      </tr>

      {punyaPita && buka && (
        <tr className="rh-banded" id={id}>
          <td colSpan={kolom}>
            <PitaTabel b={b} satuan={satuan} persenSudah={persenSudah} />
          </td>
        </tr>
      )}
    </>
  );
}

function PitaTabel({
  b, satuan, persenSudah,
}: { b: BarisTabel; satuan: string; persenSudah: boolean }) {
  const p = b.pencapaian;
  const t = (v: number | null) => ambangTampil(v, satuan, persenSudah);
  // Selalu dari nilai KPI terendah ke tertinggi, juga untuk indikator yang makin kecil makin baik.
  const urut = b.pita.map((x) => {
    const terbalik = (x.poinMin ?? 0) > (x.poinMax ?? 0);
    return {
      bawah: Math.min(x.poinMin ?? 0, x.poinMax ?? 0), atas: Math.max(x.poinMin ?? 0, x.poinMax ?? 0),
      kini: p !== null && (x.min === null || p >= x.min) && (x.max === null || p < x.max),
      rentang: x.min === null ? (x.max === null ? "Semua nilai" : `Di bawah ${t(x.max)}`) : x.max === null ? `${t(x.min)} ke atas`
        : terbalik ? `${t(x.max)} – ${t(x.min)}` : `${t(x.min)} – ${t(x.max)}`,
    };
  }).sort((x, y) => x.bawah - y.bawah || x.atas - y.atas);
  const iKini = urut.findIndex((x) => x.kini);
  return (
    <div className="rh-pita">
      {b.infoTarget && (
        <div className="rh-pita-info">
          <span>
            Target {b.infoTarget.lokasi === "area" ? "area" : "cabang"}{" "}
            <b>{b.infoTarget.tempat}</b>
            {b.infoTarget.mekanisme === "rasio"
              ? " · rasio bertangga"
              : b.infoTarget.tierAktif ? ` · tier aktif ${b.infoTarget.tierAktif}` : ""}
          </span>
          {b.infoTarget.kelas && (
            <span className={"rh-kelas rh-kelas-" + b.infoTarget.kelas}>
              Grading {b.infoTarget.kelas}
            </span>
          )}
        </div>
      )}
      <ol className="rh-tangga" aria-label="Rentang pencapaian dan nilai KPI, dari terendah ke tertinggi" style={{ "--n": urut.length } as React.CSSProperties}>
        {urut.map((band, i) => {
          const kini = i === iKini;
          return (
            <li key={i} className={kini ? "kini" : i < iKini ? "lewat" : undefined} aria-current={kini || undefined}>
              <span className="rh-t-nilai num">KPI {band.bawah === band.atas ? angka(band.bawah, 0) : `${angka(band.bawah, 0)} – ${angka(band.atas, 0)}`}</span>
              <b className="num">{band.rentang}</b>
              {kini && <small>Posisi sekarang {b.teksPencapaian ?? pencapaianTampil(p, satuan, persenSudah)}</small>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
