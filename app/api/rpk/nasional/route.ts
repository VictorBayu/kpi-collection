import { handler, HttpError } from "@/lib/auth";
import { aksesRpk } from "@/lib/rpk-db";
import { halamanNasional, nilaiNasional, ringkasNasional } from "@/lib/rpk-nasional";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST dipakai karena filternya bisa panjang; tidak ada data yang diubah. */
export const POST = handler(async (req) => {
  if (!(await aksesRpk()).nasional) throw new HttpError(403, "NIK Anda belum diberi akses RPK Nasional.");
  const b = await req.json().catch(() => ({}));
  if (b.ringkas) return Response.json({ cabang: await ringkasNasional(b.kelompok) });
  if (b.nilai) return Response.json(await nilaiNasional(b, String(b.nilai)));
  return Response.json(await halamanNasional(b));
});
