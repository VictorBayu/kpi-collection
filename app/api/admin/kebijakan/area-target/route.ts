import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { toISODate } from "@/lib/format";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { buatTemplate, simpanFile } from "@/lib/area-target";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?template=1 -> unduh template; tanpa parameter -> daftar data. */
export const GET = handler(async (req) => {
  await requireMenu("admin_kebijakan");
  const url = new URL(req.url);
  if (url.searchParams.get("template")) {
    const periode = periodeBerjalan();
    const buf = await buatTemplate(periode);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="template-target-area-${periode.slice(0, 7)}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  const rows = await q<any>(`SELECT * FROM area_target ORDER BY periode DESC, area, produk`);
  return Response.json({ baris: rows.map((r: any) => ({ ...r, periode: toISODate(r.periode) })) });
});

export const POST = handler(async (req) => {
  const s = await requireMenu("admin_kebijakan");
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Berkas tidak ditemukan.");
  let hasil;
  try { hasil = await simpanFile(await file.arrayBuffer(), s.nik); }
  catch (e) { throw new HttpError(400, e instanceof Error ? e.message : String(e)); }
  await auditLog(s.sub, "kebijakan.area_target_unggah", file.name, hasil);
  return Response.json(hasil);
});
