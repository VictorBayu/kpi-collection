import { q } from "./db";
import { HttpError } from "./auth";
import { hitungPenyelesaian, pastikanBisaDihitung } from "./penyelesaian-hitung";

/**
 * Pengajuan & persetujuan Insentif Penyelesaian, per PIC per periode.
 *
 *   estimasi ─PIC mengajukan→ diajukan ─HO menyetujui→ disetujui ─HO→ dibayar
 *       ↑______________HO mengembalikan (wajib alasan)______|
 *
 * - PIC hanya mengajukan miliknya sendiri, setelah data EOM periode itu terbit
 *   dan insentifnya dihitung ulang dari data tersebut.
 * - HO tidak bisa memutuskan insentif miliknya sendiri.
 * - Total yang dilihat orang ikut dikirim; bila sudah bergeser, ditolak.
 */
export type StatusPengajuan = "estimasi" | "diajukan" | "disetujui" | "dibayar";

/** Kesiapan mengajukan untuk (h.periode, h.nik): dihitung setelah EOM terbit. */
export const SQL_SIAP = `EXISTS (SELECT 1 FROM arsip_mentah_batch b WHERE b.periode = h.periode AND b.status = 'published'
  AND b.diterbitkan_pada <= min(h.dihitung_pada))`;

const log = (cte: string, aksi: string) => `INSERT INTO penyelesaian_pengajuan_log (periode, nik, aksi, alasan, total, oleh)
  SELECT periode, nik, '${aksi}', $4::text, $3::numeric, $5::text FROM ${cte} RETURNING 1`;

export async function ajukan(periode: string, nik: string, total: number) {
  const [h] = await q<any>(
    `SELECT COALESCE(sum(h.insentif_akhir) FILTER (WHERE h.berhak), 0) AS total, ${SQL_SIAP} AS siap,
            (SELECT status FROM penyelesaian_pengajuan g WHERE g.periode = $1::date AND g.nik = $2) AS status
       FROM penyelesaian_hasil h WHERE h.periode = $1::date AND h.nik = $2 GROUP BY h.periode, h.nik`, [periode, nik]);
  if (!h || Number(h.total) <= 0) throw new HttpError(409, "Tidak ada insentif penyelesaian yang bisa diajukan.");
  if (h.status && h.status !== "estimasi") throw new HttpError(409, "Insentif periode ini sudah diajukan.");
  if (!h.siap) throw new HttpError(409, "Pengajuan dibuka setelah data akhir bulan diterbitkan dan insentif dihitung ulang.");
  const r = await q(
    `WITH u AS (
       INSERT INTO penyelesaian_pengajuan (periode, nik, status, total_diajukan, diajukan_pada)
       SELECT $1::date, $2::text, 'diajukan', $3::numeric, now()
        WHERE (SELECT sum(insentif_akhir) FROM penyelesaian_hasil WHERE periode = $1::date AND nik = $2::text AND berhak) = $3::numeric
       ON CONFLICT (periode, nik) DO UPDATE SET status = 'diajukan', total_diajukan = EXCLUDED.total_diajukan, diajukan_pada = now(), alasan_kembali = NULL
        WHERE penyelesaian_pengajuan.status = 'estimasi'
       RETURNING periode, nik)
     ${log("u", "diajukan")}`, [periode, nik, total, null, nik]);
  if (!r.length) throw new HttpError(409, "Nominalnya baru saja berubah. Muat ulang halaman, lalu periksa lagi.");
}

function bukanSendiri(nik: string, oleh: string) {
  if (nik === oleh) throw new HttpError(403, "Tidak bisa memutuskan insentif milik sendiri.");
}

/** Menyetujui satu PIC: semua kontrak yang tidak ditolak dicatat valid. */
export async function setujui(periode: string, nik: string, total: number, oleh: string) {
  bukanSendiri(nik, oleh);
  if (!(total > 0)) throw new HttpError(409, "Semua kontrak ditolak. Kembalikan pengajuan ini.");
  const r = await q(
    `WITH u AS (
       UPDATE penyelesaian_pengajuan SET status = 'disetujui', total_disetujui = $3::numeric, disetujui_oleh = $5::text, disetujui_pada = now()
        WHERE periode = $1::date AND nik = $2::text AND status = 'diajukan'
          AND (SELECT sum(insentif_akhir) FROM penyelesaian_hasil WHERE periode = $1::date AND nik = $2::text AND berhak) = $3::numeric
       RETURNING periode, nik),
     v AS (
       INSERT INTO penyelesaian_validasi (periode, agreement_no, keputusan, nik, nominal, oleh)
       SELECT h.periode, h.agreement_no, 'valid', h.nik, h.insentif_akhir, $5::text
         FROM penyelesaian_hasil h JOIN u ON u.periode = h.periode AND u.nik = h.nik
        WHERE h.berhak AND h.insentif_akhir > 0
       ON CONFLICT (periode, agreement_no) DO UPDATE SET keputusan = 'valid', alasan = NULL, nik = EXCLUDED.nik, nominal = EXCLUDED.nominal, oleh = EXCLUDED.oleh, pada = now())
     ${log("u", "disetujui")}`, [periode, nik, total, null, oleh]);
  if (!r.length) throw new HttpError(409, "Status atau nominalnya baru saja berubah. Muat ulang halaman.");
}

export async function bayar(periode: string, nik: string, total: number, oleh: string) {
  bukanSendiri(nik, oleh);
  const r = await q(
    `WITH u AS (UPDATE penyelesaian_pengajuan SET status = 'dibayar', dibayar_oleh = $5::text, dibayar_pada = now()
                 WHERE periode = $1::date AND nik = $2::text AND status = 'disetujui' AND total_disetujui = $3::numeric RETURNING periode, nik)
     ${log("u", "dibayar")}`, [periode, nik, total, null, oleh]);
  if (!r.length) throw new HttpError(409, "Statusnya baru saja berubah. Muat ulang halaman.");
}

/** Kembali ke estimasi; keputusan valid dicabut, penolakan kontrak tetap. */
export async function kembalikan(periode: string, nik: string, alasan: string | null, oleh: string) {
  bukanSendiri(nik, oleh);
  if (!alasan) throw new HttpError(400, "Alasan pengembalian wajib diisi.");
  const r = await q(
    `WITH u AS (UPDATE penyelesaian_pengajuan SET status = 'estimasi', alasan_kembali = $4::text, total_disetujui = NULL, disetujui_oleh = NULL, disetujui_pada = NULL
                 WHERE periode = $1::date AND nik = $2::text AND status IN ('diajukan', 'disetujui') RETURNING periode, nik),
     d AS (DELETE FROM penyelesaian_validasi v USING u WHERE v.periode = u.periode AND v.nik = u.nik AND v.keputusan = 'valid')
     ${log("u", "dikembalikan")}`, [periode, nik, null, alasan, oleh]);
  if (!r.length) throw new HttpError(409, "Statusnya baru saja berubah. Muat ulang halaman.");
}

/**
 * Menolak (atau membatalkan penolakan) satu kontrak dalam pengajuan. Jumlah
 * progresif PIC ikut berubah, jadi insentifnya dihitung ulang.
 */
export async function putuskanKontrak(periode: string, nik: string, agreement: string, tolak: boolean, alasan: string | null, oleh: string) {
  bukanSendiri(nik, oleh);
  if (tolak && !alasan) throw new HttpError(400, "Alasan penolakan wajib diisi.");
  await pastikanBisaDihitung(periode);
  const syarat = `EXISTS (SELECT 1 FROM penyelesaian_pengajuan g WHERE g.periode = $1::date AND g.nik = $2::text AND g.status = 'diajukan')`;
  const r = tolak
    ? await q(`INSERT INTO penyelesaian_validasi (periode, agreement_no, keputusan, alasan, nik, nominal, oleh)
               SELECT h.periode, h.agreement_no, 'tolak', $4::text, h.nik, h.insentif_akhir, $5::text FROM penyelesaian_hasil h
                WHERE h.periode = $1::date AND h.nik = $2::text AND h.agreement_no = $3::text AND h.berhak AND h.insentif_akhir > 0 AND ${syarat}
               ON CONFLICT (periode, agreement_no) DO UPDATE SET keputusan = 'tolak', alasan = EXCLUDED.alasan, nik = EXCLUDED.nik, nominal = EXCLUDED.nominal, oleh = EXCLUDED.oleh, pada = now()
               RETURNING 1`, [periode, nik, agreement, alasan, oleh])
    : await q(`DELETE FROM penyelesaian_validasi WHERE periode = $1::date AND nik = $2::text AND agreement_no = $3::text AND keputusan = 'tolak' AND ${syarat} RETURNING 1`, [periode, nik, agreement]);
  if (!r.length) throw new HttpError(409, "Kontrak atau statusnya baru saja berubah. Muat ulang halaman.");
  await q(`INSERT INTO penyelesaian_pengajuan_log (periode, nik, aksi, alasan, oleh) VALUES ($1::date, $2, $3, $4, $5)`,
    [periode, nik, `${tolak ? "tolak" : "batal tolak"} kontrak ${agreement}`, alasan, oleh]);
  await hitungPenyelesaian(periode, nik);
}

/** Daftar PIC satu periode untuk layar persetujuan. */
export async function daftarPengajuan(periode: string) {
  return q<any>(
    `SELECT h.nik, COALESCE(MAX(u.nama), h.nik) AS nama, MAX(u.jabatan) AS jabatan, MAX(u.cabang) AS cabang, MAX(u.area) AS area,
            count(*) FILTER (WHERE h.berhak AND h.insentif_akhir > 0)::int AS kontrak,
            COALESCE(sum(h.insentif_akhir) FILTER (WHERE h.berhak), 0) AS total,
            COALESCE(MAX(g.status), 'estimasi') AS status, MAX(g.total_diajukan) AS total_diajukan, MAX(g.diajukan_pada) AS diajukan_pada,
            MAX(CASE WHEN g.disetujui_oleh IS NULL THEN NULL ELSE g.disetujui_oleh || COALESCE(' - ' || p.nama, '') END) AS disetujui_oleh, MAX(CASE WHEN g.dibayar_oleh IS NULL THEN NULL ELSE g.dibayar_oleh || COALESCE(' - ' || b.nama, '') END) AS dibayar_oleh, MAX(g.disetujui_pada) AS disetujui_pada, MAX(g.dibayar_pada) AS dibayar_pada, MAX(g.alasan_kembali) AS alasan_kembali
       FROM penyelesaian_hasil h
       LEFT JOIN app_user u ON u.nik = h.nik
       LEFT JOIN penyelesaian_pengajuan g ON g.periode = h.periode AND g.nik = h.nik
       LEFT JOIN app_user p ON p.nik = g.disetujui_oleh
       LEFT JOIN app_user b ON b.nik = g.dibayar_oleh
      WHERE h.periode = $1::date AND h.nik IS NOT NULL
      GROUP BY h.nik
     HAVING COALESCE(sum(h.insentif_akhir), 0) > 0 OR COALESCE(MAX(g.status), 'estimasi') <> 'estimasi'
      ORDER BY MAX(g.diajukan_pada) NULLS LAST, total DESC`, [periode]);
}

export const riwayatPengajuan = (periode: string, nik: string) => q<any>(
  `SELECT l.aksi, l.alasan, l.total, l.pada, CASE WHEN l.oleh IS NULL THEN NULL ELSE l.oleh || COALESCE(' - ' || u.nama, '') END AS nama FROM penyelesaian_pengajuan_log l
     LEFT JOIN app_user u ON u.nik = l.oleh WHERE l.periode = $1::date AND l.nik = $2 ORDER BY l.pada DESC LIMIT 50`, [periode, nik]);

/** Periode milik PIC yang sudah siap tetapi belum diajukan. */
export const siapDiajukan = (nik: string) => q<{ periode: string; total: string }>(
  `SELECT h.periode, sum(h.insentif_akhir) FILTER (WHERE h.berhak) AS total FROM penyelesaian_hasil h
    WHERE h.nik = $1 AND NOT EXISTS (SELECT 1 FROM penyelesaian_pengajuan g WHERE g.periode = h.periode AND g.nik = h.nik AND g.status <> 'estimasi')
    GROUP BY h.periode, h.nik HAVING sum(h.insentif_akhir) FILTER (WHERE h.berhak) > 0 AND ${SQL_SIAP} ORDER BY h.periode`, [nik]);
