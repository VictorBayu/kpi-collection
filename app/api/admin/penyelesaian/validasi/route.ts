import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { periodeSah } from "@/lib/periode-indikator";
import { muatHasil, TidakBisaDihitung } from "@/lib/penyelesaian-hitung";
import { muatStatus, pindahStatus, putuskan, type StatusPeriode } from "@/lib/penyelesaian-validasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST { periode, aksi: "putuskan", keputusan, kontrak: [{agreement_no, nominal}], alasan? }
 * POST { periode, aksi: "status", ke, alasan? }
 */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const b = await req.json().catch(() => ({}));
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const alasan = String(b.alasan ?? "").trim().slice(0, 300) || null;
  let hasil: any = null;
  try {
    if (b.aksi === "putuskan") {
      if (!["valid", "tolak", "batal"].includes(b.keputusan)) throw new HttpError(400, "Keputusan tidak dikenal.");
      const kontrak = (Array.isArray(b.kontrak) ? b.kontrak : []).slice(0, 5000)
        .map((k: any) => ({ agreement_no: String(k?.agreement_no ?? ""), nominal: Number(k?.nominal) || 0 }));
      hasil = await putuskan(periode, b.keputusan, kontrak, alasan, s.nik);
      await auditLog(s.sub, `penyelesaian.${b.keputusan}`, periode, { ...hasil, alasan, kontrak: kontrak.slice(0, 200).map((k: any) => k.agreement_no) });
    } else if (b.aksi === "status") {
      if (!["estimasi", "diajukan", "disetujui", "dibayar"].includes(b.ke)) throw new HttpError(400, "Status tidak dikenal.");
      await pindahStatus(periode, b.ke as StatusPeriode, alasan, s.nik);
      await auditLog(s.sub, "penyelesaian.status", periode, { ke: b.ke, alasan });
    } else throw new HttpError(400, "Aksi tidak dikenal.");
  } catch (e) {
    if (e instanceof TidakBisaDihitung) throw new HttpError(409, e.message);
    throw e;
  }
  const [isi, status] = await Promise.all([muatHasil(periode), muatStatus(periode)]);
  return Response.json({ ok: true, hasil, ...isi, status, sayaNik: s.nik });
});
