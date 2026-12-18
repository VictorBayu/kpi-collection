import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { toISODate } from "@/lib/format";
import { periodeBerjalan } from "@/lib/hitung-indikator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** KPI final per NIK & produk — sama dengan CTE kpi_produk di mesin insentif. */
const KPI_PRODUK = `
  kpi_produk AS (
    SELECT nik, produk,
           SUM(skor_terbobot) * 100 /
             GREATEST(100, COALESCE(SUM(bobot) FILTER (WHERE skor_terbobot IS NOT NULL), 0)) AS kpi
      FROM kpi_row
     WHERE sumber = 'api' AND periode = $1::date AND COALESCE(peran, 'kpi') IN ('kpi','reguler')
     GROUP BY nik, produk
  )`;

/** NIK yang memenuhi kondisi satu aturan — sama dengan CTE aturan_hit di mesin insentif. */
const NIK_HIT = `
  SELECT kp.nik FROM kpi_produk kp GROUP BY kp.nik
  HAVING CASE a.kondisi
           WHEN 'produk_kurang' THEN COALESCE(bool_or(kp.produk = a.produk AND kp.kpi < a.ambang_kpi), false)
           ELSE COUNT(*) >= a.min_produk AND bool_and(kp.kpi >= a.ambang_kpi)
         END`;

const KONDISI = ["produk_kurang", "semua_produk_lolos"];

/**
 * GET                       → daftar aturan + dampak periode (orang, nominal).
 * GET ?detail=<id>&periode= → rincian per PIC: KPI per produk, nominal dasar, besar efek.
 */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_kebijakan");
  const u = new URL(req.url).searchParams;
  const periode = /^\d{4}-\d{2}-01$/.test(u.get("periode") ?? "") ? u.get("periode")! : periodeBerjalan();

  const detail = u.get("detail");
  if (detail) {
    const baris = await q<any>(
      `WITH ${KPI_PRODUK}
       SELECT h.nik, i.nama, i.jabatan, i.cabang,
              (SELECT string_agg(k.produk || ' ' || ROUND(k.kpi, 2), ' · ' ORDER BY k.produk) FROM kpi_produk k WHERE k.nik = h.nik) AS kpi_produk,
              SUM(i.nominal_dasar) AS nominal_dasar,
              ROUND(SUM(i.nominal_dasar) * a.persen / 100) AS efek
         FROM aturan_kebijakan a
         JOIN LATERAL (${NIK_HIT}) h ON true
         JOIN (SELECT ir.nik, au.nama, ir.jabatan, ir.cabang, ir.nominal_dasar FROM insentif_row ir
                 LEFT JOIN app_user au ON au.nik = ir.nik
                WHERE ir.sumber = 'api' AND ir.periode = $1::date) i
           ON i.nik = h.nik AND norm_jabatan(i.jabatan) LIKE a.jabatan_pola
        WHERE a.id = $2
        GROUP BY h.nik, i.nama, i.jabatan, i.cabang, a.persen
        ORDER BY i.cabang, i.nama`, [periode, detail]);
    return Response.json({ periode, baris });
  }

  const aturan = await q<any>(
    `WITH ${KPI_PRODUK}
     SELECT a.*,
            (SELECT COUNT(DISTINCT i.nik) FROM insentif_row i
               JOIN LATERAL (${NIK_HIT}) h ON h.nik = i.nik
              WHERE i.sumber = 'api' AND i.periode = $1::date AND norm_jabatan(i.jabatan) LIKE a.jabatan_pola)::int AS orang,
            (SELECT ROUND(COALESCE(SUM(i.nominal_dasar), 0) * a.persen / 100) FROM insentif_row i
               JOIN LATERAL (${NIK_HIT}) h ON h.nik = i.nik
              WHERE i.sumber = 'api' AND i.periode = $1::date AND norm_jabatan(i.jabatan) LIKE a.jabatan_pola) AS total
       FROM aturan_kebijakan a ORDER BY a.jenis DESC, a.nama`, [periode]);
  const produk = await q<any>(`SELECT kode, nama FROM produk_master ORDER BY kode`).catch(() => []);
  return Response.json({
    periode,
    aturan: aturan.map((a: any) => ({
      ...a, persen: Number(a.persen), ambang_kpi: Number(a.ambang_kpi), total: a.total === null ? 0 : Number(a.total),
      berlaku_mulai: toISODate(a.berlaku_mulai), berlaku_sampai: a.berlaku_sampai ? toISODate(a.berlaku_sampai) : null,
    })),
    produk,
  });
});

function bersih(b: any) {
  const nama = String(b.nama ?? "").trim();
  const jenis = String(b.jenis ?? "");
  const persen = Number(b.persen);
  const pola = String(b.jabatan_pola ?? "").trim().toUpperCase();
  const kondisi = String(b.kondisi ?? "");
  const produk = String(b.produk ?? "").trim().toUpperCase() || null;
  const ambang = Number(b.ambang_kpi ?? 3);
  const minProduk = Math.max(1, Math.round(Number(b.min_produk ?? 1)));
  const mulai = String(b.berlaku_mulai ?? "");
  const sampai = b.berlaku_sampai ? String(b.berlaku_sampai) : null;
  if (nama.length < 3) throw new HttpError(400, "Nama aturan belum diisi.");
  if (!["reward", "penalty"].includes(jenis)) throw new HttpError(400, "Jenis harus reward atau penalty.");
  if (!Number.isFinite(persen) || persen <= 0 || persen > 100) throw new HttpError(400, "Persen harus antara 0 dan 100.");
  if (!pola || !/^[A-Z0-9 %_]+$/.test(pola)) throw new HttpError(400, "Pola jabatan hanya huruf, angka, spasi, dan % (mis. %MIX).");
  if (!KONDISI.includes(kondisi)) throw new HttpError(400, "Kondisi tidak dikenal.");
  if (kondisi === "produk_kurang" && !produk) throw new HttpError(400, "Kondisi 'produk kurang' butuh kode produk.");
  if (!Number.isFinite(ambang) || ambang < 0 || ambang > 5) throw new HttpError(400, "Ambang KPI harus antara 0 dan 5.");
  if (!/^\d{4}-\d{2}-01$/.test(mulai)) throw new HttpError(400, "Berlaku mulai harus tanggal 1 sebuah bulan.");
  if (sampai && !/^\d{4}-\d{2}-01$/.test(sampai)) throw new HttpError(400, "Berlaku sampai harus tanggal 1 sebuah bulan.");
  if (sampai && sampai < mulai) throw new HttpError(400, "Berlaku sampai tidak boleh sebelum berlaku mulai.");
  return { nama, jenis, persen, pola, kondisi, produk: kondisi === "produk_kurang" ? produk : null,
           ambang, minProduk: kondisi === "semua_produk_lolos" ? minProduk : 1, mulai, sampai,
           aktif: b.aktif !== false, keterangan: b.keterangan ? String(b.keterangan).trim() : null };
}

export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_kebijakan");
  const b = await req.json();
  const v = bersih(b);
  if (b.id) {
    await q(
      `UPDATE aturan_kebijakan SET nama=$2, jenis=$3, persen=$4, jabatan_pola=$5, kondisi=$6, produk=$7, ambang_kpi=$8,
              min_produk=$9, berlaku_mulai=$10, berlaku_sampai=$11, aktif=$12, keterangan=$13, diubah_oleh=$14, diubah_pada=now()
        WHERE id=$1`,
      [b.id, v.nama, v.jenis, v.persen, v.pola, v.kondisi, v.produk, v.ambang, v.minProduk, v.mulai, v.sampai, v.aktif, v.keterangan, s.nik]);
    await auditLog(s.sub, "kebijakan.aturan_ubah", b.id, v);
  } else {
    const [r] = await q<any>(
      `INSERT INTO aturan_kebijakan (nama, jenis, persen, jabatan_pola, kondisi, produk, ambang_kpi, min_produk, berlaku_mulai, berlaku_sampai, aktif, keterangan, diubah_oleh)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [v.nama, v.jenis, v.persen, v.pola, v.kondisi, v.produk, v.ambang, v.minProduk, v.mulai, v.sampai, v.aktif, v.keterangan, s.nik]);
    await auditLog(s.sub, "kebijakan.aturan_baru", r.id, v);
  }
  return Response.json({ ok: true });
});

export const DELETE = handler(async (req: Request) => {
  const s = await requireMenu("admin_kebijakan");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Parameter tidak lengkap.");
  await q(`DELETE FROM aturan_kebijakan WHERE id = $1`, [id]);
  await auditLog(s.sub, "kebijakan.aturan_hapus", id);
  return Response.json({ ok: true });
});
