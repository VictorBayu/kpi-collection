import { q } from "./db";
import { sumberUntukPeriode } from "./arsip-mentah";
import { periodeBerjalan } from "./hitung-indikator";
import { jendelaRal } from "./penyelesaian";
import { JOIN_VALIDASI, SQL_BATAS_SP, SQL_VALIDASI } from "./penyelesaian-hitung";
import { SQL_SIAP } from "./penyelesaian-validasi";

/**
 * Insentif Penyelesaian milik satu PIC internal:
 *  - kontrak: yang sudah terealisasi (Tarik/Lunas) dan tercatat atas namanya;
 *  - ral: RAL terakhir kontrak itu masih ACTIVE atas namanya, belum terealisasi.
 */
export type KontrakPic = {
  agreement_no: string; kategori: "tarik" | "lunas"; skema: string; produk: string | null; kendaraan: string; ovd_awal: number | null;
  od_movement: string | null; tgl_tarik: string | null; status_kontrak: string | null; cash_in: string | null; osp: string | null;
  angke: string | null; angke_awal: number | null; collection_score: string | null; jml_progresif: number | null; band: string | null; tarif_dipakai: string | null;
  persen: string | null; maks: string | null; insentif_awal: string | null; rasio_khusus: string | null; tambahan_pd: string | null; nominal_biaya: string | null;
  faktor_biaya: string | null; porsi: string; insentif_akhir: string; berhak: boolean; alasan: string | null;
  nama_collector: string | null; peran_penerima: string | null; ral_no: string | null; ral_status: string | null; ral_tanggal: string | null;
  /** Terisi bila OVD awalnya di bawah batas SP percepatan. */ batas_sp: number | null;
  tgl_klaim: string | null; funding_kontrak: string | null; funding_tgl: string | null;
  tahap: number; tanggal: string | null; dipilih: boolean; dibayar_awal: string; bayar: string; lebih: string;
  validasi: "valid" | "menunggu" | "cek_ulang" | "ditolak" | "tidak_berhak"; alasan_validasi: string | null; validasi_oleh: string | null;
};
export type RalPic = { agreement_no: string; ral_no: string | null; tanggal: string | null; hari: number; asset: string | null; produk: string | null; od_movement: string | null; ovd: number | null; osp: string | null };
/** Satu tahap pembayaran milik PIC. tahap 0 = akhir bulan. */
export type TahapPic = {
  tahap: number; dari: string | null; sampai: string | null; status: "estimasi" | "diajukan" | "disetujui" | "dibayar"; siap: boolean;
  /** Tidak bisa diajukan lagi di tahap ini karena data EOM sudah terbit. */ tutup: boolean;
  /** Nominal yang diajukan di tahap ini. */ total: number;
  alasanKembali: string | null; diajukanPada: string | null; disetujuiNama: string | null; disetujuiPada: string | null; dibayarNama: string | null; dibayarPada: string | null;
  kontrak: KontrakPic[];
  /** Kontrak sebulan yang tanggalnya di luar range tahap ini. */ luar: KontrakPic[];
};
export type PenyelesaianPic = TahapPic & { periode: string; dihitungPada: string | null; ral: RalPic[]; tahapan: TahapPic[]; /** Data EOM periode ini sudah terbit. */ eom: boolean };

const iso = (d: any) => (d ? new Date(d).toISOString() : null);

export async function penyelesaianPic(nik: string, periode: string, tahap = 0): Promise<PenyelesaianPic | null> {
  if (!periode) return null;
  const { dari, sampai } = jendelaRal(periode);
  const [baris, st, ral] = await Promise.all([
    q<any>(`SELECT h.*, to_char(h.tgl_tarik, 'YYYY-MM-DD') AS tgl_tarik, to_char(h.ral_tanggal, 'YYYY-MM-DD') AS ral_tanggal, to_char(h.tanggal, 'YYYY-MM-DD') AS tanggal,
                   ${SQL_BATAS_SP} AS batas_sp, ${SQL_VALIDASI} AS validasi, v.alasan AS alasan_validasi, CASE WHEN v.oleh IS NULL THEN NULL ELSE v.oleh || COALESCE(' - ' || p.nama, '') END AS validasi_oleh
              FROM v_penyelesaian h
              ${JOIN_VALIDASI}
              LEFT JOIN app_user p ON p.nik = v.oleh
             WHERE h.periode = $1::date AND h.nik = $2 ORDER BY h.insentif_akhir DESC, h.agreement_no`, [periode, nik]),
    q<any>(`SELECT x.tahap::int AS tahap, x.dari, x.sampai, g.status, g.alasan_kembali, g.diajukan_pada, g.disetujui_pada, g.dibayar_pada,
                   g.disetujui_oleh || COALESCE(' - ' || p.nama, '') AS disetujui_nama, g.dibayar_oleh || COALESCE(' - ' || b.nama, '') AS dibayar_nama,
                   COALESCE((SELECT ${SQL_SIAP} FROM penyelesaian_hasil h WHERE h.periode = $1::date AND h.nik = $2 AND h.tahap = x.tahap GROUP BY h.periode, h.nik, h.tahap), false) AS siap,
                   EXISTS (SELECT 1 FROM arsip_mentah_batch a WHERE a.periode = $1::date AND a.status = 'published') AS eom,
                   (SELECT max(dihitung_pada) FROM penyelesaian_hasil WHERE periode = $1::date AND tahap = 0) AS dihitung
              FROM (SELECT 0 AS tahap, NULL AS dari, NULL AS sampai
                    UNION ALL SELECT tahap, to_char(dari, 'YYYY-MM-DD'), to_char(sampai, 'YYYY-MM-DD') FROM penyelesaian_tahap WHERE periode = $1::date) x
              LEFT JOIN penyelesaian_pengajuan g ON g.periode = $1::date AND g.nik = $2 AND g.tahap = x.tahap
              LEFT JOIN app_user p ON p.nik = g.disetujui_oleh LEFT JOIN app_user b ON b.nik = g.dibayar_oleh
             ORDER BY x.dari NULLS FIRST`, [periode, nik]),
    // Nama milik NIK ini: pemetaan manual menang; nama karyawan hanya dipakai
    // bila tidak ada orang lain bernama sama dan tidak dipetakan ke NIK lain.
    q<any>(`WITH nm AS (
              SELECT nama_norm FROM collector_peta WHERE nik = $1
              UNION
              SELECT norm_nama(u.nama) FROM app_user u
               WHERE u.nik = $1 AND u.nama IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM app_user x WHERE x.nik <> $1 AND norm_nama(x.nama) = norm_nama(u.nama))
                 AND NOT EXISTS (SELECT 1 FROM collector_peta c WHERE c.nama_norm = norm_nama(u.nama) AND c.nik <> $1)
            ), semua AS (
              SELECT r.* FROM penyelesaian_ral r JOIN penyelesaian_unggah g ON g.id = r.unggah_id
               WHERE g.jenis = 'ral' AND g.periode = $2::date AND g.aktif AND r.start_date BETWEEN $3::date AND $4::date
            ), akhir AS (
              SELECT DISTINCT ON (agreement_no) * FROM semua
               WHERE agreement_no IN (SELECT agreement_no FROM semua WHERE norm_nama(collector_name) IN (SELECT nama_norm FROM nm))
               ORDER BY agreement_no, start_date DESC, ral_no DESC
            )
            SELECT a.agreement_no, a.ral_no, to_char(a.start_date, 'YYYY-MM-DD') AS tanggal,
                   (LEAST((now() AT TIME ZONE 'Asia/Jakarta')::date, $4::date) - a.start_date::date)::int AS hari, a.asset_name AS asset
              FROM akhir a
             WHERE upper(a.ral_status) = 'ACTIVE' AND upper(a.ral_type) <> 'EXTERNAL'
               AND norm_nama(a.collector_name) IN (SELECT nama_norm FROM nm)
               AND norm_nama(a.collector_name) NOT IN (SELECT nama_norm FROM collector_eksternal)
               AND NOT EXISTS (SELECT 1 FROM penyelesaian_hasil h WHERE h.periode = $2::date AND h.agreement_no = a.agreement_no)
             ORDER BY a.start_date, a.agreement_no`, [nik, periode, dari, sampai]),
  ]);
  if (!baris.length && !ral.length) return null;

  // Keadaan terkini kontrak ber-RAL. Dicari lewat nomor mentah (dengan nol di
  // depan) supaya memakai indeks agreement_no.
  const kini = new Map<string, any>();
  if (ral.length) {
    const nomor = ral.flatMap((r: any) => [r.agreement_no, "0" + r.agreement_no, "00" + r.agreement_no]);
    const kolom = `norm_agreement(agreement_no::text) AS ag, product, od_movement, ovd_awal_bulan, outstanding_principal`;
    if (periode === periodeBerjalan()) {
      // Langsung ke data hidup: sumberUntukPeriode() ikut memindai jabatan
      // seluruh data mentah, terlalu berat untuk satu halaman PIC.
      const [loc, wo] = await Promise.all(["data_mentah", "data_mentah_wo"].map((t) =>
        q<any>(`SELECT ${kolom} FROM ${t} WHERE agreement_no = ANY($1::text[])`, [nomor])));
      for (const r of [...loc, ...wo]) kini.set(r.ag, r);
    } else if ((await q(`SELECT 1 FROM arsip_mentah_batch WHERE periode = $1::date AND status = 'published'`, [periode])).length) {
      const params: unknown[] = [];
      const dariSql = (await sumberUntukPeriode(periode)).ekspresiDari(params);
      const loc = await q<any>(`SELECT ${kolom} FROM ${dariSql} d WHERE agreement_no = ANY($${params.push(nomor)}::text[])`, params);
      for (const r of loc) kini.set(r.ag, r);
    }
  }
  const bentuk = (g: any): TahapPic => {
    const kontrak = baris.filter((k: any) => k.tahap === g.tahap) as KontrakPic[];
    const isi = new Set(kontrak.map((k) => k.agreement_no));
    return {
      tahap: g.tahap, dari: g.dari, sampai: g.sampai, status: g.status ?? "estimasi", siap: !!g.siap, tutup: g.tahap > 0 && !!g.eom,
      total: kontrak.reduce((a, k) => a + Number(k.bayar), 0), alasanKembali: (g.status ?? "estimasi") === "estimasi" ? g.alasan_kembali ?? null : null,
      diajukanPada: iso(g.diajukan_pada), disetujuiNama: g.disetujui_nama ?? null, disetujuiPada: iso(g.disetujui_pada), dibayarNama: g.dibayar_nama ?? null, dibayarPada: iso(g.dibayar_pada),
      kontrak, luar: g.tahap ? (baris as KontrakPic[]).filter((k) => k.tahap === 0 && k.berhak && !isi.has(k.agreement_no) && (!k.tanggal || k.tanggal < g.dari || k.tanggal > g.sampai)) : [],
    };
  };
  const semua = st.map(bentuk);
  const ini = semua.find((t) => t.tahap === tahap) ?? semua[0];
  return {
    ...ini, periode, eom: !!st[0]?.eom, dihitungPada: iso(st[0]?.dihitung), tahapan: semua.filter((t) => t.tahap > 0),
    ral: ral.map((r: any) => { const d = kini.get(r.agreement_no); return { ...r, produk: d?.product ?? null, od_movement: d?.od_movement ?? null, ovd: d?.ovd_awal_bulan ?? null, osp: d?.outstanding_principal ?? null }; }),
  };
}
