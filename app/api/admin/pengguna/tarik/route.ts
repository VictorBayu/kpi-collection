import { requireAdmin, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { tarikKaryawan } from "@/lib/tarik-karyawan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Menambah karyawan dari API sebagai akun tanpa login. */
export const POST = handler(async () => {
  const admin = await requireAdmin();
  const h = await tarikKaryawan();
  if (!h.berhasil) throw new HttpError(502, h.pesan ?? "Tarikan gagal.");
  await auditLog(admin.sub, "tarik_karyawan", `${h.baru} akun`, { karyawan: h.karyawan, baru: h.baru, dilewati: h.dilewati.length });
  return Response.json(h);
});
