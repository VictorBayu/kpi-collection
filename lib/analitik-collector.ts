import { q } from "./db";
import type { BarisOrang } from "./diagram-katalog";

/**
 * Data diagram "Evaluasi collector" di Dashboard Analitik.
 *
 * Empat diagram memakai satu muatan yang sama supaya penyaring area di
 * layar cukup mengolah ulang di browser tanpa bolak-balik ke server:
 *   - sel heatmap  : skor rata-rata per jabatan × cabang × indikator
 *   - collector    : skor KPI per orang (box plot & kuadran)
 *   - lkh          : corong LKH per orang (funnel & sumbu upaya kuadran)
 * Area tiap cabang diambil dari data pegawai, sama seperti perArea().
 *
 * Definisi corong LKH (bulan LKH = bulan periode KPI):
 *   ditugaskan  kontrak yang tercatat di LKH collector tersebut
 *   dikunjungi  kontrak dengan ≥1 aktivitas (visit/phone/pelacakan)
 *   interaksi   kontrak yang kunjungannya bertemu seseorang (debitur, keluarga, tetangga, …)
 *   bertemu     kontrak yang pernah ditemui debitur sendiri atau pasangan
 *   ptp         kontrak yang menghasilkan janji bayar
 *   ptpTempo    PTP yang tanggal janjinya + 3 hari tenggang sudah lewat
 *   ptpTepat    PTP jatuh tempo yang dibayar antara PTP dibuat s.d. janji + 3 hari
 *   bayar       kontrak dikunjungi yang membayar setelah kunjungan pertama
 */

const AREA_CABANG = `
  area_cabang AS (
    SELECT DISTINCT ON (norm_wilayah(cabang))
           norm_wilayah(cabang) AS cabang, norm_wilayah(area) AS area
      FROM app_user
     WHERE cabang IS NOT NULL AND area IS NOT NULL
     GROUP BY norm_wilayah(cabang), norm_wilayah(area)
     ORDER BY norm_wilayah(cabang), COUNT(*) DESC
  )`;

export type SelHeat = { jabatan: string; area: string; cabang: string; indikator: string; skor: number; orang: number };
export type Collector = { nik: string; nama: string; jabatan: string; area: string; cabang: string; skor: number };
export type LkhOrang = {
  nik: string; area: string; cabang: string;
  ditugaskan: number; dikunjungi: number; kunjungan: number; interaksi: number; bertemu: number;
  ptp: number; ptpTempo: number; ptpTepat: number; bayar: number;
};

export async function insightCollector(periode: string) {
  const [sel, orang, lkh, ins] = await Promise.all([
    q<any>(
      `WITH ${AREA_CABANG}
       SELECT COALESCE(NULLIF(BTRIM(k.jabatan),''),'(TANPA JABATAN)') AS jabatan,
              COALESCE(a.area, '(TANPA AREA)') AS area,
              norm_wilayah(k.cabang) AS cabang, k.indikator,
              ROUND(AVG(k.skor_kpi), 2) AS skor, COUNT(DISTINCT k.nik)::int AS orang
         FROM v_kpi_aktif k
         LEFT JOIN area_cabang a ON a.cabang = norm_wilayah(k.cabang)
        WHERE k.periode = $1 AND k.skor_kpi IS NOT NULL AND k.cabang IS NOT NULL
        GROUP BY 1, 2, 3, 4`, [periode]),
    q<any>(
      `WITH ${AREA_CABANG},
       per_orang AS (
         SELECT k.nik, MAX(k.nama) AS nama,
                MAX(COALESCE(NULLIF(BTRIM(k.jabatan),''),'(TANPA JABATAN)')) AS jabatan,
                norm_wilayah(k.cabang) AS cabang,
                (SUM(k.skor_terbobot) * 100 / GREATEST(100, COALESCE(SUM(k.bobot) FILTER (WHERE k.skor_terbobot IS NOT NULL), 0))) AS skor
           FROM v_kpi_aktif k
          WHERE k.periode = $1 AND k.cabang IS NOT NULL
          GROUP BY k.nik, norm_wilayah(k.cabang)
       )
       SELECT p.nik, p.nama, p.jabatan, p.cabang, COALESCE(a.area, '(TANPA AREA)') AS area, ROUND(p.skor, 2) AS skor
         FROM per_orang p LEFT JOIN area_cabang a ON a.cabang = p.cabang
        WHERE p.skor IS NOT NULL`, [periode]),
    q<any>(
      `WITH ${AREA_CABANG},
       per_kontrak AS (
         SELECT nik, agreement_no, MIN(branch_id) AS branch_id,
                bool_or(tipe_aktifitas IS NOT NULL) AS dikunjungi,
                COUNT(*) FILTER (WHERE tipe_aktifitas IS NOT NULL) AS kunjungan,
                bool_or(interaksi_by IS NOT NULL AND interaksi_by <> 'Tidak Ada Interaksi') AS interaksi,
                bool_or(interaksi_by IN ('Debitur', 'Pasangan')) AS bertemu,
                MIN(tanggal_aktifitas) FILTER (WHERE hasil_aktifitas = 'PTP') AS ptp_dibuat,
                MAX(ptp_date) FILTER (WHERE hasil_aktifitas = 'PTP') AS janji,
                MIN(tanggal_aktifitas) FILTER (WHERE tipe_aktifitas IS NOT NULL) AS kunjungan_pertama,
                MAX(tgl_bayar) AS bayar_terakhir
           FROM lkh_aktivitas
          WHERE rym = to_char($1::date, 'YYYYMM')
          GROUP BY nik, agreement_no
       ),
       cabang_kpi AS (
         SELECT DISTINCT ON (nik) nik, norm_wilayah(cabang) AS cabang
           FROM v_kpi_aktif WHERE periode = $1 AND cabang IS NOT NULL
          ORDER BY nik, cabang
       ),
       hari AS (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS ini)
       SELECT p.nik,
              COALESCE(ck.cabang, norm_wilayah(MAX(c.cabang))) AS cabang,
              COUNT(*)::int AS ditugaskan,
              COUNT(*) FILTER (WHERE p.dikunjungi)::int AS dikunjungi,
              SUM(p.kunjungan)::int AS kunjungan,
              COUNT(*) FILTER (WHERE p.interaksi)::int AS interaksi,
              COUNT(*) FILTER (WHERE p.bertemu)::int AS bertemu,
              COUNT(*) FILTER (WHERE p.janji IS NOT NULL)::int AS ptp,
              COUNT(*) FILTER (WHERE p.janji + 3 < (SELECT ini FROM hari))::int AS ptp_tempo,
              COUNT(*) FILTER (WHERE p.janji + 3 < (SELECT ini FROM hari)
                                 AND p.bayar_terakhir >= p.ptp_dibuat AND p.bayar_terakhir <= p.janji + 3)::int AS ptp_tepat,
              COUNT(*) FILTER (WHERE p.dikunjungi AND p.bayar_terakhir >= p.kunjungan_pertama)::int AS bayar
         FROM per_kontrak p
         LEFT JOIN cabang_kpi ck ON ck.nik = p.nik
         LEFT JOIN cabang_api c ON c.branch_id = p.branch_id
        GROUP BY p.nik, ck.cabang`, [periode]),
    q<any>(`SELECT nik, SUM(nominal) AS insentif FROM v_insentif_aktif WHERE periode = $1 GROUP BY nik`, [periode]),
  ]);

  // Area untuk baris LKH: dicari lewat peta cabang→area yang sama.
  const petaArea = new Map<string, string>();
  for (const r of sel) petaArea.set(r.cabang, r.area);
  for (const r of orang) petaArea.set(r.cabang, r.area);

  // Satu baris per collector untuk katalog ukuran (lib/diagram-katalog.ts).
  const insNik = new Map<string, number>(ins.map((r: any) => [r.nik, Number(r.insentif) || 0]));
  const lkhNik = new Map<string, any>(lkh.filter((r: any) => r.cabang).map((r: any) => [r.nik, r]));
  const baris = new Map<string, BarisOrang>();
  const kosongLkh = { ditugaskan: 0, dikunjungi: 0, kunjungan: 0, interaksi: 0, bertemu: 0, ptp: 0, ptpTempo: 0, ptpTepat: 0, bayar: 0 };
  const isiLkh = (r: any) => r ? {
    ditugaskan: r.ditugaskan, dikunjungi: r.dikunjungi, kunjungan: r.kunjungan, interaksi: r.interaksi, bertemu: r.bertemu,
    ptp: r.ptp, ptpTempo: r.ptp_tempo, ptpTepat: r.ptp_tepat, bayar: r.bayar,
  } : kosongLkh;
  for (const r of orang) {
    baris.set(r.nik, {
      nik: r.nik, nama: r.nama ?? r.nik, jabatan: r.jabatan, area: r.area, cabang: r.cabang,
      skor: r.skor === null ? null : Number(r.skor), insentif: insNik.get(r.nik) ?? 0, ...isiLkh(lkhNik.get(r.nik)),
    });
  }
  for (const [nik, r] of lkhNik) {
    if (baris.has(nik)) continue;   // collector LKH tanpa skor KPI di periode ini
    baris.set(nik, {
      nik, nama: nik, jabatan: "(TANPA JABATAN)", area: petaArea.get(r.cabang) ?? "(TANPA AREA)", cabang: r.cabang,
      skor: null, insentif: insNik.get(nik) ?? 0, ...isiLkh(r),
    });
  }

  return {
    orang: [...baris.values()],
    sel: sel.map((r): SelHeat => ({
      jabatan: r.jabatan, area: r.area, cabang: r.cabang, indikator: r.indikator,
      skor: Number(r.skor), orang: r.orang,
    })),
    collector: orang.map((r): Collector => ({
      nik: r.nik, nama: r.nama ?? r.nik, jabatan: r.jabatan, area: r.area, cabang: r.cabang, skor: Number(r.skor),
    })),
    lkh: lkh.filter((r) => r.cabang).map((r): LkhOrang => ({
      nik: r.nik, cabang: r.cabang, area: petaArea.get(r.cabang) ?? "(TANPA AREA)",
      ditugaskan: r.ditugaskan, dikunjungi: r.dikunjungi, kunjungan: r.kunjungan, interaksi: r.interaksi, bertemu: r.bertemu,
      ptp: r.ptp, ptpTempo: r.ptp_tempo, ptpTepat: r.ptp_tepat, bayar: r.bayar,
    })),
  };
}
