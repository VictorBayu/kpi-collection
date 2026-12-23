import { requireMenu, handler, HttpError, type Session } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { menuSesi } from "@/lib/menu";
import { periodeSah } from "@/lib/periode-indikator";
import { TidakBisaDihitung } from "@/lib/penyelesaian-hitung";
import { penyelesaianPic } from "@/lib/penyelesaian-pic";
import { bayar, daftarPengajuan, kembalikan, kontrakPengajuan, putuskanKontrak, riwayatPengajuan, setujui, type Keluar } from "@/lib/penyelesaian-validasi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Admin (superadmin) dan peran yang diberi menu ini boleh memutuskan. */
const bolehPutus = (s: Session) => s.peran === "admin" || menuSesi(s.peran, s.menu).includes("admin_persetujuan");

const bacaTahap = (v: unknown) => {
  const t = Number(v ?? 0);
  if (!Number.isInteger(t) || t < 0 || t > 99) throw new HttpError(400, "Tahap tidak sah.");
  return t;
};

/** GET ?periode= → daftar pengajuan; &kontrak=<status> → kontraknya; &nik=&tahap= → rincian satu pengajuan. */
export const GET = handler(async (req: Request) => {
  const s = await requireMenu("admin_persetujuan");
  const u = new URL(req.url);
  const periode = periodeSah(u.searchParams.get("periode"));
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const status = u.searchParams.get("kontrak");
  if (status) {
    if (status !== "estimasi" && status !== "diajukan" && status !== "disetujui" && status !== "dibayar") throw new HttpError(400, "Status tidak dikenal.");
    return Response.json({ kontrak: await kontrakPengajuan(periode, status) });
  }
  const nik = u.searchParams.get("nik");
  if (nik) {
    const tahap = bacaTahap(u.searchParams.get("tahap"));
    const [pic, riwayat] = await Promise.all([penyelesaianPic(nik, periode, tahap), riwayatPengajuan(periode, nik, tahap)]);
    return Response.json({ pic, riwayat });
  }
  return Response.json({ daftar: await daftarPengajuan(periode), bolehPutus: bolehPutus(s), sayaNik: s.nik });
});

/**
 * POST { periode, aksi: "setujui" | "bayar", pic: [{ nik, tahap, total, keluar?: [{ agreement_no, cara, alasan }] }] }
 * POST { periode, aksi: "kembalikan", nik, tahap, alasan }
 * POST { periode, aksi: "tolak" | "batal_tolak", nik, tahap, agreement_no, alasan? }
 */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_persetujuan");
  if (!bolehPutus(s)) throw new HttpError(403, "Peran Anda hanya bisa melihat pengajuan.");
  const b = await req.json().catch(() => ({}));
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const alasan = String(b.alasan ?? "").trim().slice(0, 300) || null;
  const nik = String(b.nik ?? "");
  const tahap = bacaTahap(b.tahap);
  const gagal: { nik: string; pesan: string }[] = [];
  let berhasil = 0;
  try {
    if (b.aksi === "setujui" || b.aksi === "bayar") {
      for (const p of (Array.isArray(b.pic) ? b.pic : []).slice(0, 500)) {
        const isian = [periode, String(p?.nik ?? ""), bacaTahap(p?.tahap), Number(p?.total) || 0, s.nik] as const;
        const keluar: Keluar[] = (Array.isArray(p?.keluar) ? p.keluar : []).slice(0, 500).map((x: any) => ({
          agreement_no: String(x?.agreement_no ?? ""), cara: x?.cara === "tunda" ? "tunda" : "tolak", alasan: String(x?.alasan ?? "").trim().slice(0, 300) || null }));
        try {
          const belum = b.aksi === "setujui" ? await setujui(...isian, keluar) : (await bayar(...isian), null);
          if (belum) gagal.push({ nik: isian[1], pesan: belum }); else berhasil++;
        }
        catch (e) { if (!(e instanceof HttpError)) throw e; gagal.push({ nik: String(p?.nik), pesan: e.message }); }
      }
    } else if (b.aksi === "kembalikan") { await kembalikan(periode, nik, tahap, alasan, s.nik); berhasil = 1; }
    else if (b.aksi === "tolak" || b.aksi === "batal_tolak") { await putuskanKontrak(periode, nik, tahap, String(b.agreement_no ?? ""), b.aksi === "tolak", alasan, s.nik); berhasil = 1; }
    else throw new HttpError(400, "Aksi tidak dikenal.");
  } catch (e) {
    if (e instanceof TidakBisaDihitung) throw new HttpError(409, e.message);
    throw e;
  }
  await auditLog(s.sub, `penyelesaian.${b.aksi}`, periode, { nik: nik || undefined, tahap, pic: b.pic, agreement_no: b.agreement_no, alasan, berhasil, gagal });
  return Response.json({ ok: true, berhasil, gagal, daftar: await daftarPengajuan(periode) });
});
