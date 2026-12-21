import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { normNama } from "@/lib/penyelesaian";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?cari= → pencarian pengguna (NIK/nama) untuk dipetakan. */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_penyelesaian");
  const cari = (new URL(req.url).searchParams.get("cari") ?? "").trim();
  if (cari.length < 2) return Response.json({ pengguna: [] });
  const rows = await q<any>(
    `SELECT nik, nama, jabatan, cabang FROM app_user
      WHERE nik ILIKE $1 || '%' OR nama ILIKE '%' || $1 || '%'
      ORDER BY (nik = $1) DESC, nama LIMIT 12`, [cari]);
  return Response.json({ pengguna: rows });
});

/** POST { nama, nik } → petakan nama collector ke NIK (diingat lintas periode). */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const b = await req.json();
  const nama = String(b?.nama ?? "").trim();
  const norm = normNama(nama);
  const nik = String(b?.nik ?? "").trim();
  if (!norm || !nik) throw new HttpError(400, "Nama dan NIK wajib diisi.");
  const [u] = await q<any>(`SELECT nik FROM app_user WHERE nik = $1`, [nik]);
  if (!u) throw new HttpError(400, `NIK ${nik} tidak terdaftar di Pengguna & Akses.`);
  await q(
    `INSERT INTO collector_peta (nama_norm, nama, nik, diubah_oleh) VALUES ($1, $2, $3, $4)
     ON CONFLICT (nama_norm) DO UPDATE SET nik = EXCLUDED.nik, nama = EXCLUDED.nama, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`,
    [norm, nama, nik, s.nik ?? s.sub]);
  // Nama yang dipetakan ke karyawan bukan collector eksternal.
  await q(`DELETE FROM collector_eksternal WHERE nama_norm = $1`, [norm]);
  await auditLog(s.sub, "penyelesaian.peta", norm, { nik });
  return Response.json({ ok: true });
});

/** DELETE ?nama= → hapus pemetaan (kembali dicocokkan otomatis). */
export const DELETE = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const norm = normNama(new URL(req.url).searchParams.get("nama"));
  if (!norm) throw new HttpError(400, "Nama belum diisi.");
  await q(`DELETE FROM collector_peta WHERE nama_norm = $1`, [norm]);
  await auditLog(s.sub, "penyelesaian.peta_hapus", norm, {});
  return Response.json({ ok: true });
});
