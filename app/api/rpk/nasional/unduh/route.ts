import { handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { alirkanExcel, TIPE_XLSX } from "@/lib/excel-rpk";
import { aksesRpk } from "@/lib/rpk-db";
import { unduhanNasional } from "@/lib/rpk-nasional";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Excel berisi semua kontrak yang lolos filter di layar, bukan hanya halamannya. */
export const POST = handler(async (req) => {
  const a = await aksesRpk();
  if (!a.nasional) throw new HttpError(403, "NIK Anda belum diberi akses RPK Nasional.");
  const m = await req.json().catch(() => ({}));
  const { jumlah, ...x } = await unduhanNasional(m);
  if (!jumlah) throw new HttpError(400, "Tidak ada kontrak untuk diunduh.");
  await auditLog(a.id, "rpk_nasional.unduh", undefined, { jumlah, status: m.status ?? "terisi", kelompok: m.kelompok ?? null, posisi: m.posisi ?? null });
  return new Response(alirkanExcel({ nama: "RPK Nasional", ...x }), { headers: { "content-type": TIPE_XLSX, "cache-control": "no-store" } });
});
