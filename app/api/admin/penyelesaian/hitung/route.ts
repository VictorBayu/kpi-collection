import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { periodeSah } from "@/lib/periode-indikator";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { hitungPenyelesaian, muatHasil, TidakBisaDihitung } from "@/lib/penyelesaian-hitung";
import { muatStatus } from "@/lib/penyelesaian-validasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET ?periode= → rekap per PIC + rincian per kontrak. */
export const GET = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const periode = periodeSah(new URL(req.url).searchParams.get("periode")) ?? periodeBerjalan();
  const [isi, status] = await Promise.all([muatHasil(periode), muatStatus(periode)]);
  return Response.json({ ...isi, status, sayaNik: s.nik });
});

/** POST { periode } → hitung ulang insentif penyelesaian periode itu. */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const b = await req.json().catch(() => ({}));
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const hasil = await hitungPenyelesaian(periode, s.nik ?? s.sub).catch((e) => {
    throw e instanceof TidakBisaDihitung ? new HttpError(409, e.message) : e;
  });
  await auditLog(s.sub, "penyelesaian.hitung", periode, hasil);
  return Response.json({ ok: true, hasil, ...(await muatHasil(periode)), status: await muatStatus(periode), sayaNik: s.nik });
});
