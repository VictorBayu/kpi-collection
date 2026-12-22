import { requireMenu, handler, HttpError, type Session } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { menuSesi } from "@/lib/menu";
import { periodeSah } from "@/lib/periode-indikator";
import { TidakBisaDihitung } from "@/lib/penyelesaian-hitung";
import { penyelesaianPic } from "@/lib/penyelesaian-pic";
import { bayar, daftarPengajuan, kembalikan, putuskanKontrak, riwayatPengajuan, setujui } from "@/lib/penyelesaian-validasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Admin boleh melihat; keputusan hanya untuk peran lain yang diberi menu ini. */
const bolehPutus = (s: Session) => s.peran !== "admin" && menuSesi(s.peran, s.menu).includes("admin_persetujuan");

/** GET ?periode= → daftar PIC; &nik= → rincian satu PIC. */
export const GET = handler(async (req: Request) => {
  const s = await requireMenu("admin_persetujuan");
  const u = new URL(req.url);
  const periode = periodeSah(u.searchParams.get("periode"));
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const nik = u.searchParams.get("nik");
  if (nik) {
    const [pic, riwayat] = await Promise.all([penyelesaianPic(nik, periode), riwayatPengajuan(periode, nik)]);
    return Response.json({ pic, riwayat });
  }
  return Response.json({ daftar: await daftarPengajuan(periode), bolehPutus: bolehPutus(s), sayaNik: s.nik });
});

/**
 * POST { periode, aksi: "setujui" | "bayar", pic: [{ nik, total }] }
 * POST { periode, aksi: "kembalikan", nik, alasan }
 * POST { periode, aksi: "tolak" | "batal_tolak", nik, agreement_no, alasan? }
 */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_persetujuan");
  if (!bolehPutus(s)) throw new HttpError(403, "Keputusan hanya bisa dilakukan peran Approval HO.");
  const b = await req.json().catch(() => ({}));
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const alasan = String(b.alasan ?? "").trim().slice(0, 300) || null;
  const nik = String(b.nik ?? "");
  const gagal: { nik: string; pesan: string }[] = [];
  let berhasil = 0;
  try {
    if (b.aksi === "setujui" || b.aksi === "bayar") {
      for (const p of (Array.isArray(b.pic) ? b.pic : []).slice(0, 500)) {
        try { await (b.aksi === "setujui" ? setujui : bayar)(periode, String(p?.nik ?? ""), Number(p?.total) || 0, s.nik); berhasil++; }
        catch (e) { if (!(e instanceof HttpError)) throw e; gagal.push({ nik: String(p?.nik), pesan: e.message }); }
      }
    } else if (b.aksi === "kembalikan") { await kembalikan(periode, nik, alasan, s.nik); berhasil = 1; }
    else if (b.aksi === "tolak" || b.aksi === "batal_tolak") { await putuskanKontrak(periode, nik, String(b.agreement_no ?? ""), b.aksi === "tolak", alasan, s.nik); berhasil = 1; }
    else throw new HttpError(400, "Aksi tidak dikenal.");
  } catch (e) {
    if (e instanceof TidakBisaDihitung) throw new HttpError(409, e.message);
    throw e;
  }
  await auditLog(s.sub, `penyelesaian.${b.aksi}`, periode, { nik: nik || undefined, pic: b.pic, agreement_no: b.agreement_no, alasan, berhasil, gagal });
  return Response.json({ ok: true, berhasil, gagal, daftar: await daftarPengajuan(periode) });
});
