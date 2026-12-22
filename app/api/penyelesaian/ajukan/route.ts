import { readSession, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { periodeSah } from "@/lib/periode-indikator";
import { ajukan } from "@/lib/penyelesaian-validasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST { periode, total } → PIC mengajukan insentifnya sendiri (NIK dari sesi). */
export const POST = handler(async (req: Request) => {
  const s = await readSession();
  if (!s) throw new HttpError(401, "Sesi berakhir. Masuk kembali untuk melanjutkan.");
  const b = await req.json().catch(() => ({}));
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  await ajukan(periode, s.nik, Number(b.total) || 0);
  await auditLog(s.sub, "penyelesaian.ajukan", periode, { total: b.total });
  return Response.json({ ok: true });
});
