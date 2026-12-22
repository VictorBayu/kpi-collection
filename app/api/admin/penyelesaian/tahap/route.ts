import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { periodeSah } from "@/lib/periode-indikator";
import { hitungPenyelesaian, TidakBisaDihitung } from "@/lib/penyelesaian-hitung";
import { ringkasTahap, simpanTahap } from "@/lib/penyelesaian-tahap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET ?periode= → range pembayaran tengah bulan beserta isinya. */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_penyelesaian");
  const periode = periodeSah(new URL(req.url).searchParams.get("periode"));
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  return Response.json({ tahap: await ringkasTahap(periode) });
});

/** PUT { periode, tahap: [{ tahap?, dari, sampai }] } → simpan lalu hitung ulang. */
export const PUT = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const b = await req.json().catch(() => ({}));
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  await simpanTahap(periode, Array.isArray(b.tahap) ? b.tahap : [], s.nik);
  await auditLog(s.sub, "penyelesaian.tahap", periode, { tahap: b.tahap });
  // Range sudah tersimpan; gagal menghitung cukup diberitahukan.
  const catatan = await hitungPenyelesaian(periode).then(() => null, (e) => { if (e instanceof TidakBisaDihitung) return e.message; throw e; });
  return Response.json({ ok: true, catatan, tahap: await ringkasTahap(periode) });
});
