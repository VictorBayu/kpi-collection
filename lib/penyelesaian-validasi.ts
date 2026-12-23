import { q, sql } from "./db";
import { HttpError } from "./auth";
import { hitungPenyelesaian, pastikanBisaDihitung, SQL_BATAS_SP } from "./penyelesaian-hitung";

/**
 * Pengajuan & persetujuan Insentif Penyelesaian, per PIC per tahap pembayaran
 * (tahap 1.. = range tengah bulan, tahap 0 = akhir bulan).
 *
 *   estimasi ─PIC mengajukan→ diajukan ─HO menyetujui→ disetujui ─HO→ dibayar
 *       ↑______________HO mengembalikan (wajib alasan)______|
 *
 * - PIC hanya mengajukan miliknya sendiri. Tahap tengah bulan terbuka setelah
 *   range-nya lewat dan dihitung ulang; akhir bulan setelah data EOM terbit,
 *   dihitung ulang, dan tidak ada tahap yang masih menunggu keputusan HO.
 * - HO tidak bisa memutuskan insentif miliknya sendiri.
 * - Total yang dilihat orang ikut dikirim; bila sudah bergeser, ditolak.
 */
export type StatusPengajuan = "estimasi" | "diajukan" | "disetujui" | "dibayar";

/** Kesiapan mengajukan untuk kelompok (h.periode, h.nik, h.tahap). */
export const SQL_SIAP = `CASE WHEN h.tahap = 0 THEN
    EXISTS (SELECT 1 FROM arsip_mentah_batch b WHERE b.periode = h.periode AND b.status = 'published' AND b.diterbitkan_pada <= min(h.dihitung_pada))
    AND NOT EXISTS (SELECT 1 FROM penyelesaian_pengajuan z WHERE z.periode = h.periode AND z.nik = h.nik AND z.tahap > 0 AND z.status = 'diajukan')
  ELSE EXISTS (SELECT 1 FROM penyelesaian_tahap t WHERE t.periode = h.periode AND t.tahap = h.tahap AND (min(h.dihitung_pada) AT TIME ZONE 'Asia/Jakarta')::date > t.sampai)
    AND NOT EXISTS (SELECT 1 FROM arsip_mentah_batch b WHERE b.periode = h.periode AND b.status = 'published')
    AND NOT EXISTS (SELECT 1 FROM penyelesaian_pengajuan z WHERE z.periode = h.periode AND z.nik = h.nik AND z.tahap = 0 AND z.status <> 'estimasi') END`;

const log = (cte: string, aksi: string) => `INSERT INTO penyelesaian_pengajuan_log (periode, nik, tahap, aksi, alasan, total, oleh)
  SELECT periode, nik, tahap, '${aksi}', $4::text, $3::numeric, $5::text FROM ${cte} RETURNING 1`;

/** `kontrak` = yang dipilih PIC. Sisanya di tahap tengah bulan ikut pengajuan akhir bulan. */
export async function ajukan(periode: string, nik: string, tahap: number, kontrak: string[], total: number) {
  const pilih = [...new Set(kontrak)];
  if (!pilih.length) throw new HttpError(400, "Pilih minimal satu kontrak.");
  const [h] = await q<any>(
    `SELECT COALESCE(sum(h.bayar), 0) AS total, ${SQL_SIAP} AS siap,
            (SELECT status FROM penyelesaian_pengajuan g WHERE g.periode = $1::date AND g.nik = $2 AND g.tahap = $3) AS status
       FROM v_penyelesaian h WHERE h.periode = $1::date AND h.nik = $2 AND h.tahap = $3 GROUP BY h.periode, h.nik, h.tahap`, [periode, nik, tahap]);
  if (!h || Number(h.total) <= 0) throw new HttpError(409, "Tidak ada insentif penyelesaian yang bisa diajukan.");
  if (h.status && h.status !== "estimasi") throw new HttpError(409, "Insentif tahap ini sudah diajukan.");
  if (!h.siap) throw new HttpError(409, tahap
    ? "Pengajuan tahap ini belum dibuka atau sudah ditutup. Kontraknya tetap masuk pengajuan akhir bulan."
    : "Pengajuan akhir bulan dibuka setelah data EOM terbit, insentif dihitung ulang, dan semua tahap sebelumnya sudah diputuskan HO.");
  const r = await q(
    `WITH u AS (
       INSERT INTO penyelesaian_pengajuan (periode, nik, tahap, status, total_diajukan, diajukan_pada)
       SELECT $1::date, $2::text, $6::smallint, 'diajukan', $3::numeric, now()
        WHERE (SELECT sum(bayar) = $3::numeric AND count(*) = $7::int FROM v_penyelesaian
                WHERE periode = $1::date AND nik = $2::text AND tahap = $6::smallint AND bayar > 0 AND agreement_no = ANY($8::text[]))
       ON CONFLICT (periode, nik, tahap) DO UPDATE SET status = 'diajukan', total_diajukan = EXCLUDED.total_diajukan, diajukan_pada = now(), alasan_kembali = NULL
        WHERE penyelesaian_pengajuan.status = 'estimasi'
       RETURNING periode, nik, tahap),
     -- Kontrak tanpa sisa nominal bukan pilihan PIC, jadi tidak ditandai dilepas.
     p AS (UPDATE penyelesaian_hasil h SET dipilih = h.agreement_no = ANY($8::text[]) OR NOT EXISTS (SELECT 1 FROM v_penyelesaian v WHERE v.id = h.id AND v.bayar > 0) FROM u WHERE h.periode = u.periode AND h.nik = u.nik AND h.tahap = u.tahap)
     ${log("u", "diajukan")}`, [periode, nik, total, null, nik, tahap, pilih.length, pilih]);
  if (!r.length) throw new HttpError(409, "Nominalnya baru saja berubah. Muat ulang halaman, lalu periksa lagi.");
}

function bukanSendiri(nik: string, oleh: string) {
  if (nik === oleh) throw new HttpError(403, "Tidak bisa memutuskan insentif milik sendiri.");
}

const sqlSetujui = `WITH u AS (
       UPDATE penyelesaian_pengajuan SET status = 'disetujui', total_disetujui = $3::numeric, disetujui_oleh = $5::text, disetujui_pada = now()
        WHERE periode = $1::date AND nik = $2::text AND tahap = $6::smallint AND status = 'diajukan'
          AND (SELECT sum(bayar) FROM v_penyelesaian WHERE periode = $1::date AND nik = $2::text AND tahap = $6::smallint) = $3::numeric
       RETURNING periode, nik, tahap),
     v AS (
       INSERT INTO penyelesaian_validasi (periode, agreement_no, tahap, keputusan, nik, nominal, oleh)
       SELECT h.periode, h.agreement_no, h.tahap, 'valid', h.nik, h.insentif_akhir, $5::text
         FROM v_penyelesaian h JOIN u ON u.periode = h.periode AND u.nik = h.nik AND u.tahap = h.tahap
        WHERE h.sah AND h.dipilih AND h.insentif_akhir > 0
       ON CONFLICT (periode, agreement_no, tahap) DO UPDATE SET keputusan = 'valid', alasan = NULL, nik = EXCLUDED.nik, nominal = EXCLUDED.nominal, oleh = EXCLUDED.oleh, pada = now())
     ${log("u", "disetujui")}`;

/** Kontrak yang tidak dicentang HO: ditolak, atau ditunda ke pengajuan akhir bulan. */
export type Keluar = { agreement_no: string; cara: "tolak" | "tunda"; alasan: string | null };

/**
 * Menyetujui satu PIC: semua kontrak yang tidak ditolak atau ditunda dicatat valid.
 * `total` = nominal pengajuan sebelum ada yang dikeluarkan.
 * Mengembalikan pesan bila pengajuannya belum bisa langsung disetujui.
 */
export async function setujui(periode: string, nik: string, tahap: number, total: number, oleh: string, keluar: Keluar[] = []): Promise<string | null> {
  bukanSendiri(nik, oleh);
  if (!(total > 0)) throw new HttpError(409, "Semua kontrak ditolak. Kembalikan pengajuan ini.");
  const basi = "Status atau nominalnya baru saja berubah. Muat ulang halaman.";
  if (!keluar.length) {
    const r = await q(sqlSetujui, [periode, nik, total, null, oleh, tahap]);
    if (!r.length) throw new HttpError(409, basi);
    return null;
  }

  const daftar = keluar.map((x) => x.agreement_no);
  if (new Set(daftar).size !== daftar.length) throw new HttpError(400, "Kontrak yang sama terkirim dua kali.");
  if (keluar.some((x) => x.cara === "tolak" && !x.alasan)) throw new HttpError(400, "Alasan penolakan wajib diisi.");
  if (!tahap && keluar.some((x) => x.cara !== "tolak")) throw new HttpError(400, "Pengajuan akhir bulan tidak bisa ditunda. Pilih tolak.");
  const rows = await q<any>(
    `SELECT h.agreement_no, h.bayar, g.status FROM v_penyelesaian h JOIN penyelesaian_pengajuan g ON g.periode = h.periode AND g.nik = h.nik AND g.tahap = h.tahap
      WHERE h.periode = $1::date AND h.nik = $2 AND h.tahap = $3 AND h.bayar > 0`, [periode, nik, tahap]);
  const nominal = new Map(rows.map((x: any) => [x.agreement_no, Number(x.bayar)]));
  if (rows[0]?.status !== "diajukan" || rows.reduce((a: number, x: any) => a + Number(x.bayar), 0) !== total || daftar.some((a) => !nominal.has(a))) throw new HttpError(409, basi);
  const sisa = total - daftar.reduce((a, x) => a + nominal.get(x)!, 0);
  if (sisa <= 0) throw new HttpError(409, "Tidak ada kontrak yang disetujui. Pakai Kembalikan.");
  if (!tahap) await pastikanBisaDihitung(periode);

  const masih = `EXISTS (SELECT 1 FROM penyelesaian_pengajuan g WHERE g.periode = $1::date AND g.nik = $2::text AND g.tahap = ${Math.trunc(tahap)} AND g.status = 'diajukan')`;
  const ubah = keluar.flatMap((x) => [
    x.cara === "tolak"
      ? sql(`INSERT INTO penyelesaian_validasi (periode, agreement_no, tahap, keputusan, alasan, nik, nominal, oleh)
             SELECT h.periode, h.agreement_no, h.tahap, 'tolak', $4::text, h.nik, h.insentif_akhir, $5::text FROM penyelesaian_hasil h
              WHERE h.periode = $1::date AND h.nik = $2::text AND h.agreement_no = $3::text AND h.tahap = ${Math.trunc(tahap)} AND ${masih}
             ON CONFLICT (periode, agreement_no, tahap) DO UPDATE SET keputusan = 'tolak', alasan = EXCLUDED.alasan, nik = EXCLUDED.nik, nominal = EXCLUDED.nominal, oleh = EXCLUDED.oleh, pada = now()`,
          [periode, nik, x.agreement_no, x.alasan, oleh])
      : sql(`UPDATE penyelesaian_hasil h SET dipilih = false WHERE h.periode = $1::date AND h.nik = $2::text AND h.agreement_no = $3::text AND h.tahap = ${Math.trunc(tahap)} AND ${masih}`,
          [periode, nik, x.agreement_no]),
    sql(`INSERT INTO penyelesaian_pengajuan_log (periode, nik, aksi, alasan, oleh, tahap) VALUES ($1::date, $2, $3, $4, $5, $6)`,
      [periode, nik, `${x.cara} kontrak ${x.agreement_no}`, x.alasan, oleh, tahap]),
  ]);

  // Akhir bulan: penolakan mengubah jumlah progresif, jadi totalnya harus dilihat HO lagi sebelum disetujui.
  if (!tahap) {
    await sql.transaction(ubah);
    await hitungPenyelesaian(periode, nik);
    return "Kontrak ditolak dan insentifnya dihitung ulang. Periksa total barunya, lalu setujui.";
  }
  const hasil: any = await sql.transaction([...ubah, sql(sqlSetujui, [periode, nik, sisa, null, oleh, tahap])]);
  if (!hasil[hasil.length - 1]?.length) throw new HttpError(409, basi);
  return null;
}

export async function bayar(periode: string, nik: string, tahap: number, total: number, oleh: string) {
  bukanSendiri(nik, oleh);
  const r = await q(
    `WITH u AS (UPDATE penyelesaian_pengajuan SET status = 'dibayar', dibayar_oleh = $5::text, dibayar_pada = now()
                 WHERE periode = $1::date AND nik = $2::text AND tahap = $6::smallint AND status = 'disetujui' AND total_disetujui = $3::numeric RETURNING periode, nik, tahap)
     ${log("u", "dibayar")}`, [periode, nik, total, null, oleh, tahap]);
  if (!r.length) throw new HttpError(409, "Statusnya baru saja berubah. Muat ulang halaman.");
}

/** Kembali ke estimasi; keputusan valid dicabut, penolakan kontrak tetap. */
export async function kembalikan(periode: string, nik: string, tahap: number, alasan: string | null, oleh: string) {
  bukanSendiri(nik, oleh);
  if (!alasan) throw new HttpError(400, "Alasan pengembalian wajib diisi.");
  const r = await q(
    `WITH u AS (UPDATE penyelesaian_pengajuan SET status = 'estimasi', alasan_kembali = $4::text, total_disetujui = NULL, disetujui_oleh = NULL, disetujui_pada = NULL
                 WHERE periode = $1::date AND nik = $2::text AND tahap = $6::smallint AND status IN ('diajukan', 'disetujui')
                   -- Pengajuan akhir bulan sudah memotong nominal tahap ini.
                   AND NOT (tahap > 0 AND EXISTS (SELECT 1 FROM penyelesaian_pengajuan z WHERE z.periode = $1::date AND z.nik = $2::text AND z.tahap = 0 AND z.status <> 'estimasi'))
                 RETURNING periode, nik, tahap),
     d AS (DELETE FROM penyelesaian_validasi v USING u WHERE v.periode = u.periode AND v.nik = u.nik AND v.tahap = u.tahap AND v.keputusan = 'valid'),
     p AS (UPDATE penyelesaian_hasil h SET dipilih = true FROM u WHERE h.periode = u.periode AND h.nik = u.nik AND h.tahap = u.tahap AND NOT h.dipilih)
     ${log("u", "dikembalikan")}`, [periode, nik, null, alasan, oleh, tahap]);
  if (!r.length) throw new HttpError(409, tahap ? "Tidak bisa dikembalikan: statusnya sudah berubah, atau pengajuan akhir bulannya sudah dikirim." : "Statusnya baru saja berubah. Muat ulang halaman.");
}

/**
 * Menolak (atau membatalkan penolakan) satu kontrak dalam pengajuan. Di akhir
 * bulan jumlah progresif PIC ikut berubah, jadi insentifnya dihitung ulang;
 * tahap tengah bulan bertarif dasar, jadi kontrak lain tidak terpengaruh.
 */
export async function putuskanKontrak(periode: string, nik: string, tahap: number, agreement: string, tolak: boolean, alasan: string | null, oleh: string) {
  bukanSendiri(nik, oleh);
  if (tolak && !alasan) throw new HttpError(400, "Alasan penolakan wajib diisi.");
  if (!tahap) await pastikanBisaDihitung(periode);
  const syarat = `EXISTS (SELECT 1 FROM penyelesaian_pengajuan g WHERE g.periode = $1::date AND g.nik = $2::text AND g.tahap = ${Math.trunc(tahap)} AND g.status = 'diajukan')`;
  const r = tolak
    ? await q(`INSERT INTO penyelesaian_validasi (periode, agreement_no, tahap, keputusan, alasan, nik, nominal, oleh)
               SELECT h.periode, h.agreement_no, h.tahap, 'tolak', $4::text, h.nik, h.insentif_akhir, $5::text FROM penyelesaian_hasil h
                WHERE h.periode = $1::date AND h.nik = $2::text AND h.agreement_no = $3::text AND h.tahap = $6::smallint AND h.dipilih AND h.berhak AND h.insentif_akhir > 0 AND ${syarat}
               ON CONFLICT (periode, agreement_no, tahap) DO UPDATE SET keputusan = 'tolak', alasan = EXCLUDED.alasan, nik = EXCLUDED.nik, nominal = EXCLUDED.nominal, oleh = EXCLUDED.oleh, pada = now()
               RETURNING 1`, [periode, nik, agreement, alasan, oleh, tahap])
    : await q(`DELETE FROM penyelesaian_validasi WHERE periode = $1::date AND nik = $2::text AND agreement_no = $3::text AND keputusan = 'tolak'${tahap ? ` AND tahap = ${Math.trunc(tahap)}` : ""} AND ${syarat} RETURNING 1`, [periode, nik, agreement]);
  if (!r.length) throw new HttpError(409, "Kontrak atau statusnya baru saja berubah. Muat ulang halaman.");
  await q(`INSERT INTO penyelesaian_pengajuan_log (periode, nik, aksi, alasan, oleh, tahap) VALUES ($1::date, $2, $3, $4, $5, $6)`,
    [periode, nik, `${tolak ? "tolak" : "batal tolak"} kontrak ${agreement}`, alasan, oleh, tahap]);
  if (!tahap) await hitungPenyelesaian(periode, nik);
}

/** Daftar pengajuan (PIC × tahap) satu periode untuk layar persetujuan. */
export async function daftarPengajuan(periode: string) {
  return q<any>(
    `SELECT h.nik, h.tahap::int AS tahap, to_char(MAX(t.dari), 'YYYY-MM-DD') AS dari, to_char(MAX(t.sampai), 'YYYY-MM-DD') AS sampai, COALESCE(MAX(u.nama), h.nik) AS nama, MAX(u.jabatan) AS jabatan, MAX(u.cabang) AS cabang, MAX(u.area) AS area,
            count(*) FILTER (WHERE h.bayar > 0)::int AS kontrak,
            COALESCE(sum(h.bayar), 0) AS total, sum(h.lebih) AS lebih,
            COALESCE(MAX(g.status), 'estimasi') AS status, MAX(g.total_diajukan) AS total_diajukan, MAX(g.diajukan_pada) AS diajukan_pada,
            MAX(CASE WHEN g.disetujui_oleh IS NULL THEN NULL ELSE g.disetujui_oleh || COALESCE(' - ' || p.nama, '') END) AS disetujui_oleh, MAX(CASE WHEN g.dibayar_oleh IS NULL THEN NULL ELSE g.dibayar_oleh || COALESCE(' - ' || b.nama, '') END) AS dibayar_oleh, MAX(g.disetujui_pada) AS disetujui_pada, MAX(g.dibayar_pada) AS dibayar_pada, MAX(g.alasan_kembali) AS alasan_kembali
       FROM v_penyelesaian h
       LEFT JOIN app_user u ON u.nik = h.nik
       LEFT JOIN penyelesaian_tahap t ON t.periode = h.periode AND t.tahap = h.tahap
       LEFT JOIN penyelesaian_pengajuan g ON g.periode = h.periode AND g.nik = h.nik AND g.tahap = h.tahap
       LEFT JOIN app_user p ON p.nik = g.disetujui_oleh
       LEFT JOIN app_user b ON b.nik = g.dibayar_oleh
      WHERE h.periode = $1::date AND h.nik IS NOT NULL
      GROUP BY h.nik, h.tahap
     HAVING COALESCE(sum(h.bayar), 0) > 0 OR COALESCE(MAX(g.status), 'estimasi') <> 'estimasi'
      ORDER BY MAX(g.diajukan_pada) NULLS LAST, total DESC`, [periode]);
}

/** Kontrak di dalam pengajuan berstatus tertentu, untuk tabel persetujuan. */
export const kontrakPengajuan = (periode: string, status: StatusPengajuan) => q<any>(
  `SELECT h.nik, h.tahap::int AS tahap, h.agreement_no, h.kategori, h.produk, to_char(h.tanggal, 'YYYY-MM-DD') AS tanggal, h.status_kontrak, h.cash_in, h.osp, h.ovd_awal, h.angke_awal, h.skema,
          h.ral_no, h.ral_status, to_char(h.ral_tanggal, 'YYYY-MM-DD') AS ral_tanggal, h.persen, h.maks, h.insentif_awal, h.rasio_khusus, h.nominal_biaya, h.faktor_biaya, h.tambahan_pd,
          h.porsi, h.insentif_akhir, h.dibayar_awal, h.bayar, h.alasan, ${SQL_BATAS_SP} AS batas_sp, x.tolak AS ditolak
     FROM v_penyelesaian h
     LEFT JOIN penyelesaian_pengajuan g ON g.periode = h.periode AND g.nik = h.nik AND g.tahap = h.tahap
     CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM penyelesaian_validasi v WHERE v.periode = h.periode AND v.agreement_no = h.agreement_no AND v.tahap = h.tahap AND v.keputusan = 'tolak') AS tolak) x
    WHERE h.periode = $1::date AND h.nik IS NOT NULL AND h.dipilih AND COALESCE(g.status, 'estimasi') = $2 AND (h.bayar > 0 OR x.tolak)
    ORDER BY h.nik, h.tahap, h.kategori DESC, h.tanggal, h.agreement_no`, [periode, status]);

export const riwayatPengajuan = (periode: string, nik: string, tahap: number) => q<any>(
  `SELECT l.aksi, l.alasan, l.total, l.pada, CASE WHEN l.oleh IS NULL THEN NULL ELSE l.oleh || COALESCE(' - ' || u.nama, '') END AS nama FROM penyelesaian_pengajuan_log l
     LEFT JOIN app_user u ON u.nik = l.oleh WHERE l.periode = $1::date AND l.nik = $2 AND l.tahap = $3 ORDER BY l.pada DESC LIMIT 50`, [periode, nik, tahap]);

/** Tahap milik PIC yang sudah siap tetapi belum diajukan. */
export const siapDiajukan = (nik: string) => q<{ periode: string; tahap: number; dari: string | null; sampai: string | null; total: string }>(
  `SELECT h.periode, h.tahap::int AS tahap, sum(h.bayar) AS total,
          (SELECT to_char(t.dari, 'YYYY-MM-DD') FROM penyelesaian_tahap t WHERE t.periode = h.periode AND t.tahap = h.tahap) AS dari,
          (SELECT to_char(t.sampai, 'YYYY-MM-DD') FROM penyelesaian_tahap t WHERE t.periode = h.periode AND t.tahap = h.tahap) AS sampai
     FROM v_penyelesaian h
    WHERE h.nik = $1 AND NOT EXISTS (SELECT 1 FROM penyelesaian_pengajuan g WHERE g.periode = h.periode AND g.nik = h.nik AND g.tahap = h.tahap AND g.status <> 'estimasi')
    GROUP BY h.periode, h.nik, h.tahap HAVING sum(h.bayar) > 0 AND ${SQL_SIAP} ORDER BY h.periode, h.tahap`, [nik]);
