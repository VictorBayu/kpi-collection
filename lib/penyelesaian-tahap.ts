import { q, sql } from "./db";
import { HttpError } from "./auth";
import { rentangTgl, namaTahap } from "./format";

/**
 * Tahap pembayaran Insentif Penyelesaian di tengah bulan: range tanggal per
 * periode. Akhir bulan (tahap 0) tidak didaftarkan karena selalu ada.
 */
export type Tahap = { tahap: number; dari: string; sampai: string };
export const daftarTahap = (periode: string) => q<Tahap>(
  `SELECT tahap::int AS tahap, to_char(dari, 'YYYY-MM-DD') AS dari, to_char(sampai, 'YYYY-MM-DD') AS sampai
     FROM penyelesaian_tahap WHERE periode = $1::date ORDER BY dari`, [periode]);

/** Tahap beserta isinya, untuk layar pengaturan. */
export const ringkasTahap = (periode: string) => q<Tahap & { kontrak: number; total: string; pic: number; diproses: number; dihitung: string | null }>(
  `SELECT t.tahap::int AS tahap, to_char(t.dari, 'YYYY-MM-DD') AS dari, to_char(t.sampai, 'YYYY-MM-DD') AS sampai,
          count(h.id) FILTER (WHERE h.bayar > 0)::int AS kontrak, COALESCE(sum(h.bayar), 0) AS total,
          count(DISTINCT h.nik) FILTER (WHERE h.bayar > 0)::int AS pic,
          (SELECT count(*)::int FROM penyelesaian_pengajuan g WHERE g.periode = t.periode AND g.tahap = t.tahap AND g.status <> 'estimasi') AS diproses,
          to_char(min(h.dihitung_pada) AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS dihitung
     FROM penyelesaian_tahap t LEFT JOIN v_penyelesaian h ON h.periode = t.periode AND h.tahap = t.tahap
    WHERE t.periode = $1::date GROUP BY t.periode, t.tahap, t.dari, t.sampai ORDER BY t.dari`, [periode]);

const POLA = /^\d{4}-\d{2}-\d{2}$/;

/** Mengganti seluruh range satu periode. Range yang sudah ada pengajuannya terkunci. */
export async function simpanTahap(periode: string, isi: { tahap?: number | null; dari: string; sampai: string }[], oleh: string) {
  const [y, m] = periode.split("-").map(Number);
  const eom = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const baru = isi.map((x) => ({ tahap: Number(x?.tahap) || null, dari: String(x?.dari ?? ""), sampai: String(x?.sampai ?? "") })).sort((a, b) => a.dari.localeCompare(b.dari));
  if (baru.length > 5) throw new HttpError(400, "Maksimal 5 tahap dalam satu bulan.");
  baru.forEach((x, i) => {
    if (!POLA.test(x.dari) || !POLA.test(x.sampai)) throw new HttpError(400, "Tanggal awal dan akhir wajib diisi.");
    if (x.dari < periode || x.sampai > eom) throw new HttpError(400, "Tanggal harus berada di dalam bulan periode.");
    if (x.sampai < x.dari) throw new HttpError(400, "Tanggal akhir tidak boleh sebelum tanggal awal.");
    if (x.sampai === eom) throw new HttpError(400, "Tanggal terakhir bulan sudah masuk pengajuan akhir bulan. Pilih tanggal sebelumnya.");
    if (i && x.dari <= baru[i - 1].sampai) throw new HttpError(400, `Range ${rentangTgl(x.dari, x.sampai)} bertumpuk dengan ${rentangTgl(baru[i - 1].dari, baru[i - 1].sampai)}.`);
  });
  const [lama, dipakai, [arsip], [maks]] = await Promise.all([
    daftarTahap(periode),
    q<{ tahap: number }>(`SELECT DISTINCT tahap::int AS tahap FROM penyelesaian_pengajuan WHERE periode = $1::date AND tahap > 0 AND status <> 'estimasi'`, [periode]),
    q<any>(`SELECT EXISTS (SELECT 1 FROM arsip_mentah_batch WHERE periode = $1::date AND status = 'published') AS ada`, [periode]),
    q<any>(`SELECT GREATEST(COALESCE((SELECT max(tahap) FROM penyelesaian_tahap WHERE periode = $1::date), 0), COALESCE((SELECT max(tahap) FROM penyelesaian_pengajuan WHERE periode = $1::date), 0))::int AS n`, [periode]),
  ]);
  if (arsip.ada) throw new HttpError(409, "Data EOM periode ini sudah terbit, jadi range tengah bulan tidak bisa diubah lagi.");
  for (const d of dipakai) {
    const a = lama.find((x) => x.tahap === d.tahap), b = baru.find((x) => x.tahap === d.tahap);
    if (a && (!b || a.dari !== b.dari || a.sampai !== b.sampai)) throw new HttpError(409, `${namaTahap(a.tahap)} (${rentangTgl(a.dari, a.sampai)}) sudah ada pengajuannya, jadi tidak bisa diubah.`);
  }
  let n = maks.n;
  const kenal = new Set(lama.map((x) => x.tahap));
  const akhir = baru.map((x) => ({ ...x, tahap: x.tahap && kenal.has(x.tahap) ? x.tahap : ++n }));
  if (new Set(akhir.map((x) => x.tahap)).size !== akhir.length) throw new HttpError(400, "Tahap yang sama terkirim dua kali. Muat ulang halaman.");
  // Hasil lama tahap yang berubah dibuang supaya tidak bisa diajukan dengan range yang sudah tidak berlaku.
  await sql.transaction([
    sql(`DELETE FROM penyelesaian_hasil h WHERE h.periode = $1::date AND h.tahap > 0
          AND NOT EXISTS (SELECT 1 FROM penyelesaian_pengajuan g WHERE g.periode = h.periode AND g.nik = h.nik AND g.tahap = h.tahap AND g.status <> 'estimasi')`, [periode]),
    sql(`DELETE FROM penyelesaian_tahap WHERE periode = $1::date`, [periode]),
    ...akhir.map((x) => sql(`INSERT INTO penyelesaian_tahap (periode, tahap, dari, sampai, diubah_oleh) VALUES ($1::date, $2, $3::date, $4::date, $5)`, [periode, x.tahap, x.dari, x.sampai, oleh])),
  ]);
}
