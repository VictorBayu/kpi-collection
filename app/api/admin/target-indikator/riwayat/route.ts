import { requireMenu, handler } from "@/lib/auth";
import { periodeSah } from "@/lib/periode-indikator";
import { muatRiwayat } from "@/lib/target-indikator-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?periode=YYYY-MM-01 | semua */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_target_indikator");
  const p = new URL(req.url).searchParams.get("periode");
  return Response.json({ riwayat: await muatRiwayat(p === "semua" ? null : periodeSah(p)) });
});
