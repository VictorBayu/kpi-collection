import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { toISODate } from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TGL = /^\d{4}-\d{2}-\d{2}$/;

/** Pengaturan kebijakan: tanggal Half Month per periode & penanda karyawan. */
export const GET = handler(async () => {
  await requireMenu("admin_kebijakan");
  const [hm, penanda] = await Promise.all([
    q<any>(`SELECT periode, tgl_half_month, catatan, diubah_oleh, diubah_pada
              FROM periode_setting ORDER BY periode DESC`),
    q<any>(`SELECT p.id, p.nik, u.nama, u.jabatan, u.cabang, p.jenis, p.tanggal, p.keterangan,
                   p.dibuat_oleh, p.dibuat_pada
              FROM karyawan_penanda p LEFT JOIN app_user u ON u.nik = p.nik
             ORDER BY p.dibuat_pada DESC`),
  ]);
  return Response.json({
    halfMonth: hm.map((r: any) => ({ ...r, periode: toISODate(r.periode), tgl_half_month: r.tgl_half_month ? toISODate(r.tgl_half_month) : null })),
    penanda: penanda.map((r: any) => ({ ...r, tanggal: toISODate(r.tanggal) })),
  });
});

export const POST = handler(async (req) => {
  const s = await requireMenu("admin_kebijakan");
  const b = await req.json();

  if (b.aksi === "half_month") {
    const tgl = String(b.tgl ?? "");
    if (!TGL.test(tgl)) throw new HttpError(400, "Tanggal Half Month tidak valid.");
    const periode = tgl.slice(0, 8) + "01";
    await q(
      `INSERT INTO periode_setting (periode, tgl_half_month, catatan, diubah_oleh, diubah_pada)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (periode) DO UPDATE SET tgl_half_month = EXCLUDED.tgl_half_month,
         catatan = EXCLUDED.catatan, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`,
      [periode, tgl, b.catatan ?? null, s.nik]);
    await auditLog(s.sub, "kebijakan.half_month", periode, { tgl });
    return Response.json({ ok: true });
  }

  if (b.aksi === "penanda") {
    const nik = String(b.nik ?? "").trim();
    const jenis = String(b.jenis ?? "");
    const tanggal = String(b.tanggal ?? "");
    if (!nik) throw new HttpError(400, "NIK wajib diisi.");
    if (!["okaru", "resign_fraud"].includes(jenis)) throw new HttpError(400, "Jenis penanda tidak dikenal.");
    if (!TGL.test(tanggal)) throw new HttpError(400, "Tanggal tidak valid.");
    const ada = await q(`SELECT 1 FROM app_user WHERE nik = $1`, [nik]);
    if (!ada.length) throw new HttpError(400, `NIK ${nik} tidak terdaftar di Pengguna.`);
    await q(
      `INSERT INTO karyawan_penanda (nik, jenis, tanggal, keterangan, dibuat_oleh)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (nik, jenis) DO UPDATE SET tanggal = EXCLUDED.tanggal,
         keterangan = EXCLUDED.keterangan, dibuat_oleh = EXCLUDED.dibuat_oleh, dibuat_pada = now()`,
      [nik, jenis, tanggal, b.keterangan ?? null, s.nik]);
    await auditLog(s.sub, "kebijakan.penanda", nik, { jenis, tanggal });
    return Response.json({ ok: true });
  }

  throw new HttpError(400, "Aksi tidak dikenal.");
});

export const DELETE = handler(async (req) => {
  const s = await requireMenu("admin_kebijakan");
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const periode = url.searchParams.get("periode");
  if (id) {
    await q(`DELETE FROM karyawan_penanda WHERE id = $1`, [id]);
    await auditLog(s.sub, "kebijakan.penanda_hapus", id);
  } else if (periode && TGL.test(periode)) {
    await q(`DELETE FROM periode_setting WHERE periode = $1`, [periode]);
    await auditLog(s.sub, "kebijakan.half_month_hapus", periode);
  } else throw new HttpError(400, "Parameter tidak lengkap.");
  return Response.json({ ok: true });
});
