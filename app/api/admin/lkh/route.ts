import { requireMenu, handler } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { tarikLkh } from "@/lib/tarik-lkh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Riwayat tarikan LKH. */
export const GET = handler(async () => {
  await requireMenu("admin_performance");
  const log = await q(`SELECT * FROM lkh_tarik_log ORDER BY id DESC LIMIT 10`);
  return Response.json({ log });
});

/** Tarik LKH sekarang (bulan berjalan). */
export const POST = handler(async () => {
  const s = await requireMenu("admin_performance");
  const hasil = await tarikLkh(`manual:${s.nik}`);
  await auditLog(s.sub, "lkh.tarik", hasil.rym, hasil);
  return Response.json(hasil);
});
