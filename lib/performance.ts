/**
 * Performance Review, Collection Champion, dan From OTONG to Champion
 * (SE KPI & Insentif Rev 26 bab X, VIII, dan insentif BCH/BCS).
 *
 * Semua dihitung saat dibaca dari KPI final per NIK per periode (kpi_row
 * sumber API, rumus skor sama dengan layar lain). Tidak ada tabel hasil:
 * Hitung ulang KPI otomatis tercermin di sini.
 */
import { q } from "./db";
import { toISODate } from "./format";

export type Kategori = "OTONG" | "HUNTER" | "CHAMPION";

/** Batas kategori Performance Review. */
export function kategoriKpi(kpi: number): Kategori {
  if (kpi < 2) return "OTONG";
  if (kpi < 3) return "HUNTER";
  return "CHAMPION";
}

/** Jabatan kepala (BCH/BCS/ACH/BRH) memakai kolom perlakuan "BCH". */
export const adalahKepala = (jabatan: string) => /^(BCH|BCS|ACH|BRH)\b/i.test(jabatan.trim());
/** Jabatan staf collection yang dihitung sebagai tim BCH. */
export const adalahStaf = (jabatan: string) => /^(FC|FAR|RE|MBS|MEBS|EBS)\b/i.test(jabatan.trim());

const SANKSI = {
  staff: {
    OTONG: ["SP 1", "SP 2", "SP 3", "Terminate"],
    HUNTER: ["ST", "SP 1 + Training by Zoom 3 hari (Week 1)", "SP 2 + Training by Zoom 3 hari (Week 1)", "SP 3", "Terminate"],
  },
  kepala: {
    OTONG: ["ST", "SP 1", "SP 2", "SP 3", "Terminate"],
    HUNTER: ["ST", "SP 1 + Training by Zoom 3 hari (Week 1)", "SP 2 + Training by Zoom 3 hari (Week 1)", "SP 3", "Peringatan Terakhir", "Terminate"],
  },
};
const APRESIASI = {
  staff: { 3: "Ikut Workshop BCH di Area", 6: "Ikut Kelas Mini MT", 9: "Ikut Kelas MT" },
  kepala: { 3: "Advance Training di Head Office", 6: "Training Eksternal", 9: "Mini MDP" },
};

/** Perhitungan review dimulai Januari 2026 (bab X.A). */
const MULAI_REVIEW = "2026-01-01";

function geserBulan(iso: string, n: number): string {
  const [y, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

const SKOR_SQL = `SUM(skor_terbobot) * 100 / GREATEST(100, COALESCE(SUM(bobot) FILTER (WHERE skor_terbobot IS NOT NULL), 0))`;

type Riwayat = { nik: string; periode: string; kpi: number };

async function kpiRiwayat(periode: string): Promise<Riwayat[]> {
  const rows = await q<any>(
    `SELECT nik, periode, ${SKOR_SQL} AS kpi
       FROM kpi_row
      WHERE sumber = 'api' AND periode BETWEEN GREATEST($1::date - interval '11 months', $2::date) AND $1::date
        AND COALESCE(peran, 'kpi') IN ('kpi','reguler')
      GROUP BY nik, periode`,
    [periode, MULAI_REVIEW]);
  return rows.map((r) => ({ nik: r.nik, periode: toISODate(r.periode), kpi: Number(r.kpi) }));
}

export type BarisReview = {
  nik: string; nama: string; jabatan: string; cabang: string; area: string | null;
  kpi: number; kategori: Kategori; bulanKe: number; kepala: boolean;
  tindakan: string; champion12: number; riwayat: { periode: string; kpi: number | null }[];
  penanda: string[];
};

/** Performance Review semua NIK yang punya KPI di periode ini. */
export async function performanceReview(periode: string): Promise<{ baris: BarisReview[]; bulan: string[]; adaCelah: boolean }> {
  const [riwayat, orang, penanda] = await Promise.all([
    kpiRiwayat(periode),
    q<any>(
      `SELECT DISTINCT ON (k.nik) k.nik, k.nama, k.jabatan, norm_wilayah(k.cabang) AS cabang, u.area
         FROM kpi_row k LEFT JOIN app_user u ON u.nik = k.nik
        WHERE k.sumber = 'api' AND k.periode = $1
        ORDER BY k.nik, k.dihitung_pada DESC`, [periode]),
    q<any>(`SELECT nik, jenis, tanggal FROM karyawan_penanda`),
  ]);

  const bulan: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const b = geserBulan(periode, -i);
    if (b >= MULAI_REVIEW) bulan.push(b);
  }
  const ada = new Set(riwayat.map((r) => r.periode));
  // Riwayat sebelum 12 bulan terakhir juga dibutuhkan untuk bulan ke-n.
  const semua = await q<any>(
    `SELECT DISTINCT periode FROM kpi_row WHERE sumber = 'api' AND periode BETWEEN $2::date AND $1::date`,
    [periode, MULAI_REVIEW]);
  for (const r of semua) ada.add(toISODate(r.periode));
  const adaCelah = bulan.some((b) => !ada.has(b));

  const peta = new Map<string, Map<string, number>>();
  for (const r of riwayat) {
    if (!peta.has(r.nik)) peta.set(r.nik, new Map());
    peta.get(r.nik)!.set(r.periode, r.kpi);
  }
  const tanda = new Map<string, string[]>();
  for (const p of penanda) {
    const t = p.jenis === "okaru"
      ? `Karyawan baru (OKARU ${toISODate(p.tanggal)})`
      : `Resign fraud (${toISODate(p.tanggal)})`;
    tanda.set(p.nik, [...(tanda.get(p.nik) ?? []), t]);
  }

  const baris: BarisReview[] = orang.map((o) => {
    const h = peta.get(o.nik) ?? new Map<string, number>();
    const kpi = h.get(periode) ?? 1;
    const kategori = kategoriKpi(kpi);
    // Bulan ke-n: berapa bulan berturut-turut (mundur dari periode ini)
    // kategorinya sama. Bulan yang sama sekali tidak punya data KPI di
    // sistem (belum diunggah) DILEWATI; bulan yang ada datanya tetapi
    // orang ini tidak punya KPI memutus hitungan.
    let bulanKe = 0;
    for (let i = 0; ; i++) {
      const b = geserBulan(periode, -i);
      if (b < MULAI_REVIEW) break;
      if (!ada.has(b)) continue;
      const v = h.get(b);
      if (v === undefined || kategoriKpi(v) !== kategori) break;
      bulanKe++;
    }
    const kepala = adalahKepala(o.jabatan ?? "");
    const jenis = kepala ? "kepala" : "staff";
    let tindakan = "";
    if (kategori === "CHAMPION") {
      const ap = APRESIASI[jenis];
      const c12 = bulan.filter((b) => (h.get(b) ?? 0) >= 3).length;
      if (c12 >= 9) tindakan = ap[9];
      else if (bulanKe >= 6) tindakan = ap[6];
      else if (bulanKe >= 3) tindakan = ap[3];
      else tindakan = "—";
    } else {
      const daftar = SANKSI[jenis][kategori];
      tindakan = daftar[Math.min(bulanKe, daftar.length) - 1] ?? "—";
      if (kategori === "OTONG" && !kepala && bulanKe > daftar.length) tindakan = "Terminate";
    }
    return {
      nik: o.nik, nama: o.nama, jabatan: o.jabatan, cabang: o.cabang, area: o.area,
      kpi: Math.round(kpi * 100) / 100, kategori, bulanKe, kepala, tindakan,
      champion12: bulan.filter((b) => (h.get(b) ?? 0) >= 3).length,
      riwayat: bulan.map((b) => ({ periode: b, kpi: h.has(b) ? Math.round(h.get(b)! * 100) / 100 : null })),
      penanda: tanda.get(o.nik) ?? [],
    };
  });
  baris.sort((a, b) => a.kpi - b.kpi);
  return { baris, bulan, adaCelah };
}

export type BarisChampion = {
  level: string; lingkup: string; nik: string; nama: string; jabatan: string;
  kpi: number; sr: number | null; jumlahPeserta: number; hadiahMaks: number | null; catatan: string;
};

/**
 * Collection Champion (bab VIII): KPI tertinggi (min 3) per cabang untuk
 * staf, per area untuk BCS TT/BCH, nasional untuk ACH. Seri dipecah
 * dengan rata-rata pencapaian indikator Success Rate tertinggi.
 * Karyawan bertanda resign fraud tidak diikutkan.
 */
export async function collectionChampion(periode: string): Promise<BarisChampion[]> {
  const rows = await q<any>(
    `WITH s AS (
       SELECT k.nik, MAX(k.nama) AS nama, MAX(k.jabatan) AS jabatan,
              norm_wilayah(MAX(k.cabang)) AS cabang,
              ${SKOR_SQL.replace(/skor_terbobot/g, "k.skor_terbobot").replace(/\bbobot\b/g, "k.bobot")} AS kpi,
              AVG(k.pencapaian) FILTER (WHERE k.indikator ILIKE 'SR %' AND COALESCE(k.peran,'kpi') IN ('kpi','reguler')) AS sr
         FROM kpi_row k
        WHERE k.sumber = 'api' AND k.periode = $1 AND COALESCE(k.peran,'kpi') IN ('kpi','reguler','pendukung')
        GROUP BY k.nik)
     SELECT s.*, u.area
       FROM s LEFT JOIN app_user u ON u.nik = s.nik
      WHERE NOT EXISTS (SELECT 1 FROM karyawan_penanda p WHERE p.nik = s.nik AND p.jenis = 'resign_fraud')`,
    [periode]);

  const kelompok = new Map<string, any[]>();
  const tambah = (k: string, r: any) => kelompok.set(k, [...(kelompok.get(k) ?? []), r]);
  for (const r of rows) {
    const j = String(r.jabatan ?? "").toUpperCase();
    if (adalahStaf(j)) tambah(`Cabang|${r.cabang ?? "-"}`, r);
    else if (/^(BCS TT|BCH)/.test(j)) tambah(`Area|${r.area ?? "-"}`, r);
    else if (/^ACH/.test(j)) tambah(`Nasional|Nasional`, r);
  }

  const hasil: BarisChampion[] = [];
  for (const [kunci, anggota] of kelompok) {
    const [level, lingkup] = kunci.split("|");
    const urut = [...anggota].sort((a, b) =>
      Number(b.kpi) - Number(a.kpi) || Number(b.sr ?? -1) - Number(a.sr ?? -1));
    const top = urut[0];
    const n = anggota.length;
    let hadiahMaks: number | null = null;
    let catatan = "";
    if (level === "Cabang") hadiahMaks = n > 6 ? 750000 : n >= 3 ? 500000 : null;
    else if (level === "Area") hadiahMaks = 1000000;
    else hadiahMaks = 1500000;
    if (level === "Cabang" && n < 3) catatan = "Jumlah staf < 3, tidak ada ketentuan hadiah";
    if (Number(top.kpi) < 3) { catatan = "Tidak ada peserta dengan KPI ≥ 3"; hadiahMaks = null; }
    const seri = urut.length > 1 && Math.abs(Number(urut[1].kpi) - Number(top.kpi)) < 0.005;
    if (seri && !catatan) catatan = "KPI seri, dipilih SR tertinggi";
    hasil.push({
      level, lingkup, nik: top.nik, nama: top.nama, jabatan: top.jabatan,
      kpi: Math.round(Number(top.kpi) * 100) / 100,
      sr: top.sr === null ? null : Math.round(Number(top.sr) * 100) / 100,
      jumlahPeserta: n, hadiahMaks, catatan,
    });
  }
  const urutLevel = { Nasional: 0, Area: 1, Cabang: 2 } as Record<string, number>;
  hasil.sort((a, b) => urutLevel[a.level] - urutLevel[b.level] || a.lingkup.localeCompare(b.lingkup));
  return hasil;
}

export type BarisOtong = {
  nik: string; nama: string; jabatan: string; cabang: string;
  jumlahTim: number; timKpi3: number; rasio: number; kategoriTim: string; target: number;
  maksimal: number; insentifKotor: number; otong3: number; hunter3: number;
  penalty: number; insentifBersih: number; catatan: string;
};

/**
 * From OTONG to Champion untuk BCH/BCS: tim = staf collection aktif yang
 * terdaftar di cabang yang sama (Pengguna & Akses). Insentif prorate =
 * rasio tim KPI >= 3 x maksimal, bila rasio mencapai target kategori.
 * Penalty: -10% per PIC OTONG 3 bulan berturut-turut, -5% per PIC HUNTER
 * 3 bulan berturut-turut; bila insentif nol, -100.000 per PIC OTONG 3
 * bulan (dipotong dari insentif bulanan lain — dicatat, tidak dihitung
 * di sini).
 */
export async function otongToChampion(periode: string): Promise<BarisOtong[]> {
  const [kepala, staf, riwayat] = await Promise.all([
    q<any>(
      `SELECT DISTINCT ON (k.nik) k.nik, k.nama, k.jabatan, norm_wilayah(k.cabang) AS cabang
         FROM kpi_row k
        WHERE k.sumber = 'api' AND k.periode = $1 AND norm_jabatan(k.jabatan) ~* '^(BCH|BCS)'
        ORDER BY k.nik, k.dihitung_pada DESC`, [periode]),
    q<any>(
      `SELECT v.nik, v.jabatan_master, norm_wilayah(v.cabang) AS cabang
         FROM v_user_jabatan v
        WHERE v.aktif AND v.jabatan_master ~* '^(FC|FAR|RE|MBS|MEBS|EBS)\\y'`),
    kpiRiwayat(periode),
  ]);
  const h = new Map<string, Map<string, number>>();
  for (const r of riwayat) {
    if (!h.has(r.nik)) h.set(r.nik, new Map());
    h.get(r.nik)!.set(r.periode, r.kpi);
  }
  const tigaBulan = [0, 1, 2].map((i) => geserBulan(periode, -i));
  const beruntun = (nik: string, kat: Kategori) =>
    tigaBulan.every((b) => { const v = h.get(nik)?.get(b); return v !== undefined && kategoriKpi(v) === kat; });

  return kepala.map((b) => {
    const tim = staf.filter((s) => s.cabang === b.cabang);
    const n = tim.length;
    const lolos = tim.filter((s) => (h.get(s.nik)?.get(periode) ?? 0) >= 3).length;
    const rasio = n ? lolos / n : 0;
    const [kategoriTim, target, maksimal] =
      n <= 3 ? ["≤ 3 PIC", 0.75, 3000000] : n <= 6 ? ["4–6 PIC", 0.70, 4000000] : ["> 6 PIC", 0.65, 5000000];
    const kotor = n && rasio >= (target as number) ? Math.round(rasio * (maksimal as number)) : 0;
    const otong3 = tim.filter((s) => beruntun(s.nik, "OTONG")).length;
    const hunter3 = tim.filter((s) => beruntun(s.nik, "HUNTER")).length;
    const penalty = kotor ? Math.round(kotor * (0.10 * otong3 + 0.05 * hunter3)) : 0;
    let catatan = "";
    if (!n) catatan = "Tidak ada staf terdaftar di cabang ini";
    else if (!kotor) catatan = `Rasio ${(rasio * 100).toFixed(1)}% di bawah target ${((target as number) * 100).toFixed(0)}%`;
    if (!kotor && otong3) catatan += `${catatan ? " · " : ""}Penalty ${otong3} × 100.000 atas insentif bulanan lain`;
    return {
      nik: b.nik, nama: b.nama, jabatan: b.jabatan, cabang: b.cabang,
      jumlahTim: n, timKpi3: lolos, rasio: Math.round(rasio * 1000) / 10,
      kategoriTim: kategoriTim as string, target: (target as number) * 100, maksimal: maksimal as number,
      insentifKotor: kotor, otong3, hunter3, penalty,
      insentifBersih: Math.max(0, kotor - penalty), catatan,
    };
  }).sort((a, b) => a.cabang.localeCompare(b.cabang));
}

export type BarisHM = {
  nik: string; nama: string | null; jabatan: string | null; cabang: string | null; produk: string;
  indikator: string; pencapaian: number | null; target: number; capai: boolean; diambil: string;
};

/** Snapshot Half Month vs target Lampiran B. */
export async function halfMonth(periode: string): Promise<{ tgl: string | null; baris: BarisHM[] }> {
  const [ps, rows] = await Promise.all([
    q<any>(`SELECT tgl_half_month FROM periode_setting WHERE periode = $1`, [periode]),
    q<any>(
      `SELECT s.nik, u.nama, s.jabatan, norm_wilayah(u.cabang) AS cabang, s.produk, s.indikator, s.pencapaian, t.target, s.diambil_pada
         FROM kpi_snapshot_hm s
         JOIN hm_target t ON t.indikator = s.indikator AND norm_jabatan(s.jabatan) ~ ('^' || t.prefix || '( |$)')
         LEFT JOIN app_user u ON u.nik = s.nik
        WHERE s.periode = $1
        ORDER BY s.jabatan, s.nik, s.produk, s.indikator`, [periode]),
  ]);
  return {
    tgl: ps[0]?.tgl_half_month ? toISODate(ps[0].tgl_half_month) : null,
    baris: rows.map((r) => ({
      nik: r.nik, nama: r.nama, jabatan: r.jabatan, cabang: r.cabang, produk: r.produk, indikator: r.indikator,
      pencapaian: r.pencapaian === null ? null : Math.round(Number(r.pencapaian) * 100) / 100,
      target: Number(r.target),
      capai: r.pencapaian !== null && Number(r.pencapaian) >= Number(r.target),
      diambil: new Date(r.diambil_pada).toISOString(),
    })),
  };
}

export type BarisProgresif = {
  nik: string; nama: string | null; jabatan: string | null; cabang: string | null;
  b130: number; b3160: number; b6190: number; b91: number; insentif: number; rincian: string;
};

/**
 * Insentif progresif BTC kontrak R2 (bab VII.A): bila jumlah kontrak BTC
 * per bucket mencapai ambang, seluruh kontrak BTC di bucket itu mendapat
 * tambahan +15.000 (ambang 1) atau +25.000 (ambang 2) per kontrak.
 * Data dari tarikan API terakhir (data_mentah), jadi hanya untuk periode
 * berjalan. Syarat input LKH H-0 s.d. H+2 belum diterapkan.
 */
export const AMBANG_PROGRESIF = {
  "1-30": [30, 40], "31-60": [5, 8], "61-90": [2, 4], "91+": [2, 4],
} as const;

export async function progresifBtc(): Promise<BarisProgresif[]> {
  const rows = await q<any>(
    `SELECT d.nik_staff AS nik, MAX(u.nama) AS nama, MAX(u.jabatan) AS jabatan, norm_wilayah(MAX(u.cabang)) AS cabang,
            COUNT(*) FILTER (WHERE d.bucket_awal_bulan = '1-30')::int  AS b130,
            COUNT(*) FILTER (WHERE d.bucket_awal_bulan = '31-60')::int AS b3160,
            COUNT(*) FILTER (WHERE d.bucket_awal_bulan = '61-90')::int AS b6190,
            COUNT(*) FILTER (WHERE d.bucket_awal_bulan NOT IN ('Current','1-30','31-60','61-90'))::int AS b91
       FROM data_mentah d
       LEFT JOIN app_user u ON u.nik = d.nik_staff
      WHERE d.product = 'R2' AND d.od_movement = 'BTC' AND d.bucket_awal_bulan <> 'Current'
        AND d.nik_staff IS NOT NULL
      GROUP BY d.nik_staff`);
  const nilai = (n: number, [a1, a2]: readonly [number, number]) => (n >= a2 ? 25000 : n >= a1 ? 15000 : 0);
  return rows.map((r) => {
    const bagian: [string, number, readonly [number, number]][] = [
      ["1-30", r.b130, AMBANG_PROGRESIF["1-30"]], ["31-60", r.b3160, AMBANG_PROGRESIF["31-60"]],
      ["61-90", r.b6190, AMBANG_PROGRESIF["61-90"]], ["91+", r.b91, AMBANG_PROGRESIF["91+"]],
    ];
    let total = 0; const rinci: string[] = [];
    for (const [nama, n, amb] of bagian) {
      const per = nilai(n, amb);
      if (per) { total += per * n; rinci.push(`${nama}: ${n} × ${per.toLocaleString("id-ID")}`); }
    }
    return { nik: r.nik, nama: r.nama, jabatan: r.jabatan, cabang: r.cabang,
             b130: r.b130, b3160: r.b3160, b6190: r.b6190, b91: r.b91, insentif: total, rincian: rinci.join(" · ") };
  }).sort((a, b) => b.insentif - a.insentif || b.b130 - a.b130);
}

export type BarisRegularity = {
  nik: string; nama: string | null; jabatan: string | null; cabang: string | null;
  minggu: { w: number; selesai: boolean; belum: boolean;
    tt: { bahan: number; visit: number; interaksi: number } | null;
    sa: { bahan: number; visit: number; interaksi: number } | null;
    penalty: number }[];
  totalPenalty: number;
};

/** Target regularity FC (bab IX.C.2), per minggu 1..4. */
const REG = {
  TT: { visit: [90, 90, 90, 90], interaksi: [75, 75, 75, 75] },
  SA: { visit: [25, 25, 20, 20], interaksi: [20, 20, 17.5, 17.5] },
  penalty: [0.15, 0.15, 0.1, 0.1],
};

/**
 * Regularity visit & interaksi per PIC per minggu (kumulatif sejak tgl 1),
 * dari LKH bulan berjalan vs bahan kerja tarikan API terakhir.
 * Tagihan Turun = SA Current; SA = 1-30 & 31-60. Jabatan yang memegang
 * keduanya memakai bobot penalty 50:50. Maksimal penalty 1.00.
 * Belum diterapkan: kontrak TT yang bayar sebelum overdue 5 hari dihitung
 * visit, dan aturan 150 kontrak wajib visit untuk FC TT/Front.
 */
export async function regularity(periode: string): Promise<{ baris: BarisRegularity[]; adaLkh: boolean }> {
  const rym = periode.slice(0, 7).replace("-", "");
  const rows = await q<any>(
    `WITH bahan AS (
       SELECT d.nik_staff AS nik, d.agreement_no,
              CASE WHEN d.bucket_awal_bulan = 'Current' THEN 'TT' ELSE 'SA' END AS kat
         FROM data_mentah d
        WHERE d.nik_staff IS NOT NULL AND d.bucket_awal_bulan IN ('Current','1-30','31-60')
     ),
     akt AS (
       SELECT agreement_no,
              MIN((tanggal_aktifitas AT TIME ZONE 'Asia/Jakarta')::date)
                FILTER (WHERE tipe_aktifitas ILIKE 'visit%') AS visit1,
              MIN((tanggal_aktifitas AT TIME ZONE 'Asia/Jakarta')::date)
                FILTER (WHERE interaksi_by ILIKE ANY (ARRAY['%debitur%','%pasangan%','%keluarga%'])) AS interaksi1
         FROM lkh_aktivitas WHERE rym = $1 GROUP BY agreement_no
     ),
     minggu AS (
       SELECT w, ($2::date + ((w - 1) * 7))::date AS mulai,
              CASE WHEN w = 4 THEN ($2::date + interval '1 month - 1 day')::date
                      ELSE ($2::date + (w * 7 - 1))::date END AS akhir
         FROM generate_series(1, 4) w
     )
     SELECT b.nik, b.kat, m.w, m.akhir,
            m.akhir < (now() AT TIME ZONE 'Asia/Jakarta')::date AS selesai,
            m.mulai > (now() AT TIME ZONE 'Asia/Jakarta')::date AS belum,
            COUNT(*)::int AS bahan,
            COUNT(*) FILTER (WHERE a.visit1 <= m.akhir)::int AS visit,
            COUNT(*) FILTER (WHERE a.interaksi1 <= m.akhir)::int AS interaksi
       FROM bahan b LEFT JOIN akt a ON a.agreement_no = b.agreement_no
       CROSS JOIN minggu m
      GROUP BY b.nik, b.kat, m.w, m.akhir, m.mulai`,
    [rym, periode]);
  const [{ ada }] = await q<any>(`SELECT EXISTS (SELECT 1 FROM lkh_aktivitas WHERE rym = $1) AS ada`, [rym]);
  const orang = await q<any>(`SELECT nik, nama, jabatan, norm_wilayah(cabang) AS cabang FROM app_user`);
  const info = new Map(orang.map((o: any) => [o.nik, o]));

  const per = new Map<string, BarisRegularity>();
  for (const r of rows) {
    if (!per.has(r.nik)) {
      const o: any = info.get(r.nik);
      per.set(r.nik, { nik: r.nik, nama: o?.nama ?? null, jabatan: o?.jabatan ?? null, cabang: o?.cabang ?? null,
        minggu: [1, 2, 3, 4].map((w) => ({ w, selesai: false, belum: false, tt: null, sa: null, penalty: 0 })), totalPenalty: 0 });
    }
    const m = per.get(r.nik)!.minggu[r.w - 1];
    m.selesai = r.selesai;
    m.belum = r.belum;
    // Minggu yang belum dimulai tidak punya angka: kumulatifnya akan sama dengan hari ini dan menyesatkan.
    if (r.belum) continue;
    const isi = { bahan: r.bahan, visit: r.visit, interaksi: r.interaksi };
    if (r.kat === "TT") m.tt = isi; else m.sa = isi;
  }
  for (const b of per.values()) {
    for (const m of b.minggu) {
      if (!m.selesai || !ada) continue;
      const i = m.w - 1;
      const kat = [m.tt && ["TT", m.tt], m.sa && ["SA", m.sa]].filter(Boolean) as [keyof typeof REG, any][];
      const bobot = kat.length > 1 ? 0.5 : 1;
      for (const [k, v] of kat) {
        if (!v.bahan) continue;
        const t = REG[k] as { visit: number[]; interaksi: number[] };
        if ((v.visit / v.bahan) * 100 < t.visit[i]) m.penalty += REG.penalty[i] * bobot;
        if ((v.interaksi / v.bahan) * 100 < t.interaksi[i]) m.penalty += REG.penalty[i] * bobot;
      }
      m.penalty = Math.round(m.penalty * 100) / 100;
    }
    b.totalPenalty = Math.min(1, Math.round(b.minggu.reduce((s, m) => s + m.penalty, 0) * 100) / 100);
  }
  return {
    baris: [...per.values()].filter((b) => /^(FC|RE|FAR|BCH F|BCS TT|BCH FE)/i.test(b.jabatan ?? ""))
      .sort((a, b) => (a.cabang ?? "").localeCompare(b.cabang ?? "") || b.totalPenalty - a.totalPenalty),
    adaLkh: !!ada,
  };
}

export type DetailRegularity = {
  akhir: string;
  kontrak: { agreement_no: string; bucket: string; od_movement: string | null;
    visit1: string | null; interaksi1: string | null; jumlah_aktivitas: number;
    hasil_terakhir: string | null; interaksi_terakhir: string | null }[];
};

/**
 * Rincian satu sel regularity: daftar kontrak bahan kerja PIC (TT atau SA)
 * dengan tanggal visit & interaksi pertama di LKH, untuk dibandingkan dengan
 * akhir minggu ke-w. Logikanya sama persis dengan regularity().
 */
export async function regularityDetail(periode: string, nik: string, kat: "TT" | "SA", w: number): Promise<DetailRegularity> {
  const rym = periode.slice(0, 7).replace("-", "");
  const [{ akhir }] = await q<any>(
    `SELECT (CASE WHEN $2::int = 4 THEN ($1::date + interval '1 month - 1 day')::date
                  ELSE ($1::date + ($2::int * 7 - 1))::date END)::text AS akhir`, [periode, w]);
  const rows = await q<any>(
    `WITH bahan AS (
       SELECT d.agreement_no, d.bucket_awal_bulan AS bucket, d.od_movement
         FROM data_mentah d
        WHERE d.nik_staff = $2
          AND CASE WHEN $3 = 'TT' THEN d.bucket_awal_bulan = 'Current' ELSE d.bucket_awal_bulan IN ('1-30','31-60') END
     ),
     akt AS (
       SELECT agreement_no,
              MIN((tanggal_aktifitas AT TIME ZONE 'Asia/Jakarta')::date)
                FILTER (WHERE tipe_aktifitas ILIKE 'visit%') AS visit1,
              MIN((tanggal_aktifitas AT TIME ZONE 'Asia/Jakarta')::date)
                FILTER (WHERE interaksi_by ILIKE ANY (ARRAY['%debitur%','%pasangan%','%keluarga%'])) AS interaksi1,
              COUNT(*)::int AS jumlah,
              (ARRAY_AGG(hasil_aktifitas ORDER BY tanggal_aktifitas DESC))[1] AS hasil_terakhir,
              (ARRAY_AGG(interaksi_by ORDER BY tanggal_aktifitas DESC))[1] AS interaksi_terakhir
         FROM lkh_aktivitas
        WHERE rym = $1 AND agreement_no IN (SELECT agreement_no FROM bahan)
          AND (tanggal_aktifitas AT TIME ZONE 'Asia/Jakarta')::date <= $4::date
        GROUP BY agreement_no
     )
     SELECT b.agreement_no, b.bucket, b.od_movement, a.visit1::text, a.interaksi1::text,
            COALESCE(a.jumlah, 0) AS jumlah_aktivitas, a.hasil_terakhir, a.interaksi_terakhir
       FROM bahan b LEFT JOIN akt a ON a.agreement_no = b.agreement_no
      ORDER BY (a.visit1 IS NOT NULL), (a.interaksi1 IS NOT NULL), b.agreement_no`,
    [rym, nik, kat, akhir]);
  return { akhir, kontrak: rows };
}

export type PerformaPic = {
  periode: string; berjalan: boolean;
  review: BarisReview | null; bulan: string[];
  otong: BarisOtong | null; champion: BarisChampion[];
  hm: { tgl: string | null; baris: BarisHM[] };
  progresif: BarisProgresif | null; regularity: BarisRegularity | null; adaLkh: boolean;
};

/**
 * Semua bagian Performance Review untuk satu PIC, dipakai di halaman rincian
 * Data KPI dan KPI Harian. Progresif BTC dan Regularity hanya untuk periode
 * berjalan (bergantung tarikan API & LKH bulan ini).
 */
export async function performaPic(nik: string, periode: string, berjalan: boolean): Promise<PerformaPic> {
  const [review, champion, otong, hm, prog, reg] = await Promise.all([
    performanceReview(periode), collectionChampion(periode), otongToChampion(periode), halfMonth(periode),
    berjalan ? progresifBtc() : Promise.resolve(null),
    berjalan ? regularity(periode) : Promise.resolve(null),
  ]);
  return {
    periode, berjalan,
    review: review.baris.find((b) => b.nik === nik) ?? null, bulan: review.bulan,
    otong: otong.find((o) => o.nik === nik) ?? null,
    champion: champion.filter((c) => c.nik === nik),
    hm: { tgl: hm.tgl, baris: hm.baris.filter((b) => b.nik === nik) },
    progresif: prog?.find((b) => b.nik === nik) ?? null,
    regularity: reg?.baris.find((b) => b.nik === nik) ?? null,
    adaLkh: reg?.adaLkh ?? false,
  };
}

/**
 * Cakupan wilayah pengguna untuk Performance Review: admin dan pengguna
 * Head Office melihat nasional; selain itu dibatasi ke area pengguna.
 */
export async function cakupanArea(nik: string, peran: string): Promise<{ nasional: boolean; area: string | null }> {
  const [u] = await q<{ area: string | null }>(`SELECT area FROM app_user WHERE nik = $1`, [nik]);
  const area = u?.area?.trim() || null;
  if (peran === "admin" || peran === "manajemen_ho" || (area && /head\s*office/i.test(area))) return { nasional: true, area: null };
  // Tanpa area terdaftar: tidak melihat data siapa pun, bukan nasional.
  return { nasional: false, area };
}

/** Peta NIK → area (app_user), untuk menyaring dan mengelompokkan per area. */
export async function areaPerNik(): Promise<Record<string, string>> {
  const rows = await q<{ nik: string; area: string | null }>(`SELECT nik, area FROM app_user WHERE area IS NOT NULL`);
  return Object.fromEntries(rows.map((r) => [r.nik, r.area!.trim()]));
}
