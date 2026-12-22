import { q } from "./db";
import { HttpError } from "./auth";
import { periodeBerjalan } from "./hitung-indikator";
import { hitungPenyelesaian, pastikanBisaDihitung, SQL_VALIDASI } from "./penyelesaian-hitung";

/**
 * Validasi & persetujuan Insentif Penyelesaian.
 *
 *   estimasi ─ajukan→ diajukan ─setujui→ disetujui ─bayar→ dibayar
 *       ↑________kembalikan (wajib alasan)________|
 *
 * - Keputusan per kontrak hanya bisa diubah saat estimasi.
 * - Sejak diajukan, angka terkunci (hitungPenyelesaian menolak berjalan).
 * - Penyetuju harus orang yang berbeda dari pengaju.
 * - Dibayar bersifat final.
 */
export type StatusPeriode = "estimasi" | "diajukan" | "disetujui" | "dibayar";
const BOLEH: Record<StatusPeriode, StatusPeriode[]> = {
  estimasi: ["diajukan"], diajukan: ["disetujui", "estimasi"], disetujui: ["dibayar", "estimasi"], dibayar: [],
};

export async function statusPeriode(periode: string): Promise<StatusPeriode> {
  const [r] = await q<{ status: StatusPeriode }>(`SELECT status FROM penyelesaian_status WHERE periode = $1::date`, [periode]);
  return r?.status ?? "estimasi";
}

/** Status, siapa/kapan, jumlah per keadaan validasi, dan riwayat perpindahan. */
export async function muatStatus(periode: string) {
  const [[s], hitung, log] = await Promise.all([
    q<any>(`SELECT s.*, COALESCE(a.nama, s.diajukan_oleh) AS diajukan_nama, COALESCE(b.nama, s.disetujui_oleh) AS disetujui_nama,
                   COALESCE(c.nama, s.dibayar_oleh) AS dibayar_nama
              FROM penyelesaian_status s
              LEFT JOIN app_user a ON a.nik = s.diajukan_oleh LEFT JOIN app_user b ON b.nik = s.disetujui_oleh
              LEFT JOIN app_user c ON c.nik = s.dibayar_oleh
             WHERE s.periode = $1::date`, [periode]),
    q<any>(`SELECT ${SQL_VALIDASI} AS k, count(*)::int AS n, COALESCE(sum(h.insentif_akhir), 0) AS total
              FROM penyelesaian_hasil h LEFT JOIN penyelesaian_validasi v ON v.periode = h.periode AND v.agreement_no = h.agreement_no
             WHERE h.periode = $1::date GROUP BY 1`, [periode]),
    q<any>(`SELECT l.dari, l.ke, l.alasan, l.total, l.pada, COALESCE(u.nama, l.oleh) AS nama
              FROM penyelesaian_status_log l LEFT JOIN app_user u ON u.nik = l.oleh
             WHERE l.periode = $1::date ORDER BY l.pada DESC LIMIT 20`, [periode]),
  ]);
  const per = (k: string) => { const r = hitung.find((x: any) => x.k === k); return { n: r?.n ?? 0, total: Number(r?.total ?? 0) }; };
  return {
    status: (s?.status ?? "estimasi") as StatusPeriode, rinci: s ?? null, log,
    berjalan: periode >= periodeBerjalan(),
    jumlah: { menunggu: per("menunggu"), cek_ulang: per("cek_ulang"), valid: per("valid"), ditolak: per("ditolak") },
  };
}

/**
 * Menyimpan keputusan. Nominal yang dilihat pemeriksa ikut dikirim: kontrak
 * yang angkanya sudah bergeser sejak layar dibuka tidak ikut divalidasi.
 */
export async function putuskan(periode: string, keputusan: "valid" | "tolak" | "batal", kontrak: { agreement_no: string; nominal: number }[], alasan: string | null, nik: string) {
  if (await statusPeriode(periode) !== "estimasi") throw new HttpError(409, "Periode ini sudah diajukan. Kembalikan ke Estimasi untuk mengubah validasi.");
  if (!kontrak.length) throw new HttpError(400, "Pilih kontraknya dulu.");
  if (keputusan === "tolak" && !alasan) throw new HttpError(400, "Alasan penolakan wajib diisi.");
  const ag = kontrak.map((k) => String(k.agreement_no));
  const adaTolakan = (await q<any>(`SELECT 1 FROM penyelesaian_validasi WHERE periode = $1::date AND keputusan = 'tolak' AND agreement_no = ANY($2::text[]) LIMIT 1`, [periode, ag])).length > 0;

  // Penolakan mengubah jumlah progresif, jadi tarif kontrak lain ikut dihitung
  // lagi. Diperiksa sebelum menyimpan supaya tidak tersimpan setengah jalan.
  const perluHitung = keputusan === "tolak" || adaTolakan;
  if (perluHitung) await pastikanBisaDihitung(periode);
  let diubah = 0;
  if (keputusan === "batal") {
    diubah = (await q<any>(`DELETE FROM penyelesaian_validasi WHERE periode = $1::date AND agreement_no = ANY($2::text[]) RETURNING 1`, [periode, ag])).length;
  } else {
    diubah = (await q<any>(
      `INSERT INTO penyelesaian_validasi (periode, agreement_no, keputusan, alasan, nik, nominal, oleh)
       SELECT h.periode, h.agreement_no, $2, $3, h.nik, h.insentif_akhir, $4
         FROM penyelesaian_hasil h JOIN jsonb_to_recordset($5::jsonb) AS x(agreement_no text, nominal numeric)
              ON x.agreement_no = h.agreement_no AND x.nominal = h.insentif_akhir
        WHERE h.periode = $1::date AND h.berhak AND h.insentif_akhir > 0
       ON CONFLICT (periode, agreement_no) DO UPDATE SET keputusan = EXCLUDED.keputusan, alasan = EXCLUDED.alasan,
         nik = EXCLUDED.nik, nominal = EXCLUDED.nominal, oleh = EXCLUDED.oleh, pada = now()
       RETURNING 1`, [periode, keputusan, alasan, nik, JSON.stringify(kontrak)])).length;
  }
  let dihitung = false;
  if (diubah && perluHitung) { await hitungPenyelesaian(periode); dihitung = true; }
  return { diubah, dilewati: kontrak.length - diubah, dihitung };
}

/** Memindahkan status periode; pindah hanya bila status awalnya masih sama. */
export async function pindahStatus(periode: string, ke: StatusPeriode, alasan: string | null, nik: string) {
  const kini = await muatStatus(periode);
  const dari = kini.status;
  if (!BOLEH[dari]?.includes(ke)) throw new HttpError(409, `Status ${dari} tidak bisa diubah menjadi ${ke}.`);
  if (ke === "diajukan") {
    if (kini.berjalan) throw new HttpError(409, "Periode masih berjalan. Ajukan setelah tutup bulan supaya angkanya final.");
    const sisa = kini.jumlah.menunggu.n + kini.jumlah.cek_ulang.n;
    if (sisa) throw new HttpError(409, `Masih ada ${sisa} kontrak yang belum divalidasi.`);
    if (!kini.jumlah.valid.n) throw new HttpError(409, "Belum ada kontrak yang valid untuk diajukan.");
  }
  if (ke === "disetujui" && kini.rinci?.diajukan_oleh === nik) throw new HttpError(403, "Penyetuju harus orang yang berbeda dari pengaju.");
  if (ke === "estimasi" && !alasan) throw new HttpError(400, "Alasan pengembalian wajib diisi.");

  const { n, total } = kini.jumlah.valid;
  const isi: Record<StatusPeriode, string> = {
    diajukan: "diajukan_oleh = $3::text, diajukan_pada = now()",
    disetujui: "disetujui_oleh = $3::text, disetujui_pada = now()",
    dibayar: "dibayar_oleh = $3::text, dibayar_pada = now()",
    estimasi: "diajukan_oleh = NULL, diajukan_pada = NULL, disetujui_oleh = NULL, disetujui_pada = NULL",
  };
  await q(`INSERT INTO penyelesaian_status (periode) VALUES ($1::date) ON CONFLICT DO NOTHING`, [periode]);
  // Satu pernyataan: log hanya tertulis bila perpindahannya benar-benar terjadi.
  const r = await q<any>(
    `WITH u AS (UPDATE penyelesaian_status SET status = $2::text, ${isi[ke]}, total = $4::numeric, kontrak = $5::int
                 WHERE periode = $1::date AND status = $6::text RETURNING 1)
     INSERT INTO penyelesaian_status_log (periode, dari, ke, alasan, total, oleh)
     SELECT $1::date, $6::text, $2::text, $7::text, $4::numeric, $3::text FROM u RETURNING 1`, [periode, ke, nik, total, n, dari, alasan]);
  if (!r.length) throw new HttpError(409, "Status baru saja diubah orang lain. Muat ulang halaman.");
}
