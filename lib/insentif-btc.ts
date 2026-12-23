import { q } from "./db";
import { periodeBerjalan } from "./hitung-indikator";

/**
 * Insentif BTC & Partial (SE KPI & Insentif Rev 26, skema A dan E.1), untuk
 * semua kontrak dengan overdue saldo awal 1–210 hari (E.1a).
 *
 *  1. Dasar per kontrak: PD × OSP awal × jumlah angsuran yang dibayar bulan ini.
 *     Bayar 1 dan 1,5 = nominal tetap; bayar ≥ 2 = nominal × jumlah angsuran.
 *  2. Progresif: kontrak R2 ber-OD Movement BTC, per bucket. Bila ambangnya
 *     tercapai, seluruh kontrak BTC di bucket itu mendapat tambahan.
 *
 * Angsuran yang dibayar = kenaikan angsuran ke- sejak awal bulan. Setengah
 * angsuran diakui bila prepaid minimal 0,5 × angsuran, sama dengan kolom
 * bayarlebih1. BTC = OD Movement BTC, selain itu Partial. Pelunasan dan
 * penarikan dihitung di Insentif Penyelesaian, jadi tidak ikut di sini.
 *
 * Syarat LKH (E.1c): PIC handling (nik_staff) menginput LKH kontrak itu pada
 * tanggal bayar sampai H+2. Tanggal bayar = Tanggal Value pertama atau terakhir
 * bulan ini, tanggal input = TglUpload LKH. Kontrak yang belum memenuhi tidak
 * dibayar dan tidak menambah jumlah progresif; selama batas H+2 belum lewat
 * pada tarikan LKH terakhir, statusnya masih menunggu.
 *
 * Dibaca dari tarikan API terakhir, jadi hanya untuk periode berjalan.
 */
type Tarif = readonly [bayar1: number, bayar15: number, bayar2: number];
type Kendaraan = "motor" | "mobil";
/** Batas atas OSP tiap baris tarif (inklusif); baris terakhir tanpa batas. */
export const BATAS_OSP: Record<Kendaraan, readonly number[]> = { motor: [4e6, 8e6, 10e6], mobil: [30e6, 70e6, 100e6] };
export const TARIF_BTC: Record<Kendaraan, { rendah: readonly Tarif[]; tinggi: readonly Tarif[] }> = {
  mobil: {
    rendah: [[8000, 10000, 50000], [13000, 15000, 70000], [18000, 20000, 90000], [23000, 25000, 110000]],
    tinggi: [[12000, 15000, 60000], [17000, 20000, 80000], [22000, 25000, 100000], [27000, 30000, 120000]],
  },
  motor: {
    rendah: [[5000, 7500, 25000], [7500, 10000, 35000], [10000, 12500, 45000], [12500, 15000, 55000]],
    tinggi: [[10000, 12500, 35000], [12500, 15000, 45000], [15000, 17500, 55000], [17500, 20000, 65000]],
  },
};
/** Batas PD (Collection Score) kolom tarif "≥ 60%". */
const PD_TINGGI = 60;
export const AMBANG_PROGRESIF = {
  "1-30": [30, 40], "31-60": [5, 8], "61-90": [2, 4], "91+": [2, 4],
} as const;
const TAMBAHAN_PROGRESIF = [15000, 25000] as const;

/** Nominal dasar satu kontrak. `angsuran` kelipatan 0,5. */
export function nominalBtc(kendaraan: Kendaraan, osp: number, pd: number | null, angsuran: number): { tarif: number; kali: number; nominal: number } {
  const baris = BATAS_OSP[kendaraan].findIndex((b) => osp <= b);
  const t = TARIF_BTC[kendaraan][pd !== null && pd >= PD_TINGGI ? "tinggi" : "rendah"][baris < 0 ? BATAS_OSP[kendaraan].length : baris];
  if (angsuran < 1) return { tarif: 0, kali: 0, nominal: 0 };
  // Setengah angsuran di atas 2 tidak menambah pengali.
  const kali = angsuran >= 2 ? Math.floor(angsuran) : 1;
  const tarif = angsuran >= 2 ? t[2] : angsuran >= 1.5 ? t[1] : t[0];
  return { tarif, kali, nominal: tarif * kali };
}

export type KontrakBtc = {
  agreement_no: string; produk: string; jenis: "BTC" | "Partial"; bucket: string; angsuran: number; osp: number; pd: string | null;
  tarif: number; kali: number; nominal: number;
  tglBayar: string | null; /** Tanggal input LKH yang memenuhi syarat, atau input terakhir PIC. */ tglLkh: string | null; batasLkh: string | null; lkh: StatusLkh;
};
export type StatusLkh = "lolos" | "menunggu" | "gagal";
export type BarisProgresif = {
  nik: string; nama: string | null; jabatan: string | null; cabang: string | null;
  /** Jumlah kontrak menurut angsuran yang dibayar. */ bayar1: number; bayar15: number; bayar2: number;
  btc: number; partial: number; dasar: number;
  /** Kontrak yang belum dibayar karena syarat LKH. */ menunggu: { kontrak: number; nominal: number }; gagal: { kontrak: number; nominal: number };
  /** Kontrak BTC R2 per bucket, penentu progresif. */ b130: number; b3160: number; b6190: number; b91: number;
  progresif: number; rincian: string; /** Dasar + progresif. */ insentif: number;
  /** Hanya terisi bila diminta untuk satu NIK. */ kontrak?: KontrakBtc[];
};

/** Insentif BTC & Partial per PIC; dengan `nik`, hanya orang itu beserta kontraknya. */
export async function insentifBtc(nik?: string): Promise<BarisProgresif[]> {
  const rows = await q<any>(
    `WITH tarikan AS (SELECT (max(ditarik_pada) AT TIME ZONE 'Asia/Jakarta')::date AS tgl FROM lkh_aktivitas),
     d AS MATERIALIZED (
     SELECT d.nik_staff AS nik, u.nama, u.jabatan, norm_wilayah(u.cabang) AS cabang, d.agreement_no, d.product, d.od_movement, d.bucket_awal_bulan AS bucket,
            d.outstanding_principal AS osp, d.collectionscore AS pd,
            (d.angke_harian - d.angke_awal_bulan) + CASE WHEN d.installment_amount > 0 AND d.prepaidgeneral >= 0.5 * d.installment_amount THEN 0.5 ELSE 0 END AS angsuran,
            d.tgl_value_pertama AS bayar1, d.tgl_value_akhir_ini AS bayar
       FROM data_mentah d
       LEFT JOIN app_user u ON u.nik = d.nik_staff
      WHERE d.nik_staff IS NOT NULL AND ($1::text IS NULL OR d.nik_staff = $1::text)
        AND d.product IN ('R2', 'R4', 'HE', 'HET') AND d.ovd_awal_bulan BETWEEN 1 AND 210
        AND COALESCE(d.od_movement, '') NOT IN ('Lunas', 'Lunas Pokok', 'Tarik') AND COALESCE(d.od_movement, '') NOT ILIKE 'invent%'
        AND (d.od_movement = 'BTC' OR d.angke_harian > d.angke_awal_bulan)
     )
     SELECT d.*, to_char(CASE WHEN l.sah BETWEEN d.bayar1 AND d.bayar1 + 2 THEN d.bayar1 ELSE d.bayar END, 'YYYY-MM-DD') AS tgl_bayar, to_char(d.bayar + 2, 'YYYY-MM-DD') AS batas_lkh,
            to_char(COALESCE(l.sah, l.akhir), 'YYYY-MM-DD') AS tgl_lkh,
            CASE WHEN l.sah IS NOT NULL THEN 'lolos' WHEN d.bayar + 2 >= COALESCE((SELECT tgl FROM tarikan), d.bayar) THEN 'menunggu' ELSE 'gagal' END AS lkh
       FROM d
       LEFT JOIN LATERAL (
         SELECT max(a.tgl_upload) AS akhir,
                min(a.tgl_upload) FILTER (WHERE a.tgl_upload BETWEEN d.bayar AND d.bayar + 2 OR a.tgl_upload BETWEEN d.bayar1 AND d.bayar1 + 2) AS sah
           FROM lkh_aktivitas a WHERE a.agreement_no = d.agreement_no AND a.nik = d.nik) l ON true
      ORDER BY d.agreement_no`, [nik ?? null]);

  const per = new Map<string, BarisProgresif & { kontrak: KontrakBtc[] }>();
  for (const r of rows) {
    let b = per.get(r.nik);
    if (!b) per.set(r.nik, b = { nik: r.nik, nama: r.nama, jabatan: r.jabatan, cabang: r.cabang, bayar1: 0, bayar15: 0, bayar2: 0, btc: 0, partial: 0, dasar: 0, menunggu: { kontrak: 0, nominal: 0 }, gagal: { kontrak: 0, nominal: 0 },
      b130: 0, b3160: 0, b6190: 0, b91: 0, progresif: 0, rincian: "", insentif: 0, kontrak: [] });
    const btc = r.od_movement === "BTC";
    const pd = /(\d+)/.exec(String(r.pd ?? ""));
    const angsuran = Number(r.angsuran) || 0;
    const h = nominalBtc(r.product === "R2" ? "motor" : "mobil", Number(r.osp) || 0, pd ? Number(pd[1]) : null, angsuran);
    const lkh = r.lkh as StatusLkh;
    if (h.nominal && nik) b.kontrak.push({ agreement_no: r.agreement_no, produk: r.product, jenis: btc ? "BTC" : "Partial", bucket: r.bucket, angsuran, osp: Number(r.osp) || 0, pd: r.pd, ...h,
      tglBayar: r.tgl_bayar, tglLkh: r.tgl_lkh, batasLkh: r.batas_lkh, lkh });
    if (lkh !== "lolos") {
      if (h.nominal) { b[lkh].kontrak++; b[lkh].nominal += h.nominal; }
      continue;
    }
    if (btc && r.product === "R2") {
      if (r.bucket === "1-30") b.b130++; else if (r.bucket === "31-60") b.b3160++; else if (r.bucket === "61-90") b.b6190++; else b.b91++;
    }
    if (!h.nominal) continue;
    if (angsuran >= 2) b.bayar2++; else if (angsuran >= 1.5) b.bayar15++; else b.bayar1++;
    if (btc) b.btc++; else b.partial++;
    b.dasar += h.nominal;
  }

  return [...per.values()].map(({ kontrak, ...b }): BarisProgresif => {
    const rinci: string[] = [];
    for (const [nama, n] of [["1-30", b.b130], ["31-60", b.b3160], ["61-90", b.b6190], ["91+", b.b91]] as const) {
      const [a1, a2] = AMBANG_PROGRESIF[nama];
      const tambah = n >= a2 ? TAMBAHAN_PROGRESIF[1] : n >= a1 ? TAMBAHAN_PROGRESIF[0] : 0;
      if (tambah) { b.progresif += tambah * n; rinci.push(`${nama}: ${n} × ${tambah.toLocaleString("id-ID")}`); }
    }
    return { ...b, rincian: rinci.join(" · "), insentif: b.dasar + b.progresif, ...(nik ? { kontrak: kontrak.sort((x, y) => y.nominal - x.nominal) } : {}) };
  }).filter((b) => b.insentif > 0 || b.menunggu.kontrak + b.gagal.kontrak > 0)
    .sort((a, b) => b.insentif - a.insentif);
}

export type BtcPic = BarisProgresif & { periode: string;
  /** Posisi tiap bucket terhadap ambang progresif; `kurang` = yang dibutuhkan untuk tingkat berikutnya. */
  bucket: { nama: string; jumlah: number; ambang: readonly [number, number]; tambah: number; kurang: { kontrak: number; tambah: number } | null }[] };

/** Insentif BTC satu PIC untuk halaman rincian. Null bila bukan periode berjalan atau tidak ada kontraknya. */
export async function btcPic(nik: string, periode: string): Promise<BtcPic | null> {
  if (periode !== periodeBerjalan()) return null;
  const [b] = await insentifBtc(nik);
  if (!b) return null;
  return { ...b, periode, bucket: ([["1-30", b.b130], ["31-60", b.b3160], ["61-90", b.b6190], ["91+", b.b91]] as const).map(([nama, jumlah]) => {
    const ambang: readonly [number, number] = AMBANG_PROGRESIF[nama];
    const [t1, t2] = TAMBAHAN_PROGRESIF;
    return { nama, jumlah, ambang, tambah: jumlah >= ambang[1] ? t2 : jumlah >= ambang[0] ? t1 : 0,
      kurang: jumlah >= ambang[1] ? null : jumlah >= ambang[0] ? { kontrak: ambang[1] - jumlah, tambah: t2 } : { kontrak: ambang[0] - jumlah, tambah: t1 } };
  }) };
}

/** Total semua PIC untuk Dashboard. Null bila bukan periode berjalan. */
export async function totalBtc(periode: string): Promise<{ total: number; penerima: number } | null> {
  if (periode !== periodeBerjalan()) return null;
  const semua = (await insentifBtc()).filter((b) => b.insentif > 0);
  return { total: semua.reduce((a, b) => a + b.insentif, 0), penerima: semua.length };
}
