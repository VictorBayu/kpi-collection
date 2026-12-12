import { readSession, handler, HttpError } from "@/lib/auth";
import { menuSesi } from "@/lib/menu";
import { regularityDetail, cakupanArea, areaPerNik } from "@/lib/performance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Rincian kontrak di balik satu sel Regularity (LKH). */
export const GET = handler(async (req: Request) => {
  const s = await readSession();
  if (!s) throw new HttpError(401, "Sesi berakhir. Masuk kembali untuk melanjutkan.");
  const menu = s.peran === "admin" ? [] : menuSesi(s.peran, s.menu);
  if (s.peran !== "admin" && !["admin_performance", "admin_kpi", "admin_harian"].some((m) => menu.includes(m))) {
    throw new HttpError(403, "Anda tidak punya akses ke halaman ini.");
  }
  const u = new URL(req.url).searchParams;
  const periode = u.get("periode") ?? "";
  const nik = u.get("nik") ?? "";
  const kat = u.get("kat");
  const w = Number(u.get("w"));
  if (!/^\d{4}-\d{2}-01$/.test(periode) || !nik || (kat !== "TT" && kat !== "SA") || ![1, 2, 3, 4].includes(w)) {
    throw new HttpError(400, "Parameter tidak lengkap.");
  }
  const lingkup = await cakupanArea(s.nik, s.peran);
  if (!lingkup.nasional && (await areaPerNik())[nik] !== lingkup.area) throw new HttpError(403, "PIC ini di luar area Anda.");
  return Response.json(await regularityDetail(periode, nik, kat, w));
});
