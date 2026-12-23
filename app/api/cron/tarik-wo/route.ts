import { tarikSemua } from "@/lib/tarik-api";
import { hitungPenyelesaianOtomatis } from "@/lib/penyelesaian-hitung";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Penarikan terjadwal LOC khusus WO (show_wo_only=true) ke data_mentah_wo.
 * Pola sama dengan /api/cron/tarik: dipanggil cron-job.org dengan CRON_SECRET.
 * KPI tidak dihitung ulang; Insentif Penyelesaian (skema D memakai data WO) dihitung ulang.
 */
export async function GET(req: Request) {
  const rahasia = process.env.CRON_SECRET;
  if (!rahasia) return Response.json({ error: "CRON_SECRET belum diset di Environment Variables." }, { status: 500 });
  const url = new URL(req.url);
  const dibawa = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("token") ?? "";
  if (dibawa !== rahasia) return Response.json({ error: "Token tidak cocok." }, { status: 401 });
  const tarik = await tarikSemua("cron", "wo");
  // 200 walau gagal: layanan cron sering mematikan jadwal yang terus menerima 500.
  const penyelesaian = tarik.berhasil ? await hitungPenyelesaianOtomatis() : null;
  return Response.json({ tahap: tarik.berhasil ? "selesai" : "tarik", ...tarik, penyelesaian });
}
