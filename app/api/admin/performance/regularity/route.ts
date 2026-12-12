import { requireMenu, handler, HttpError } from "@/lib/auth";
import { regularityDetail } from "@/lib/performance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Rincian kontrak di balik satu sel Regularity (LKH). */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_performance");
  const u = new URL(req.url).searchParams;
  const periode = u.get("periode") ?? "";
  const nik = u.get("nik") ?? "";
  const kat = u.get("kat");
  const w = Number(u.get("w"));
  if (!/^\d{4}-\d{2}-01$/.test(periode) || !nik || (kat !== "TT" && kat !== "SA") || ![1, 2, 3, 4].includes(w)) {
    throw new HttpError(400, "Parameter tidak lengkap.");
  }
  return Response.json(await regularityDetail(periode, nik, kat, w));
});
