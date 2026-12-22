import { revalidateTag } from "next/cache";
import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { PETA_MENU } from "@/lib/menu";
import { gabungSusunan, grupBawaan, periksaSusunan, ringkasSusunan } from "@/lib/menu-susunan";
import { susunanTerkini } from "@/lib/menu-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async () => {
  await requireMenu("admin_master_menu");
  return Response.json(await susunanTerkini());
});

/** POST { susunan, versi } → simpan seluruh susunan; susunan null = kembali ke bawaan. */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_master_menu");
  const b = await req.json().catch(() => ({}));
  if (b.susunan !== null && !Array.isArray(b.susunan)) throw new HttpError(400, "Susunan menu tidak sah.");
  const kiriman: any[] = b.susunan ?? [];
  for (const e of kiriman) {
    if (e?.jenis === "grup" ? !(grupBawaan(e.kode) || /^g_[a-z0-9]{4,20}$/.test(String(e.kode))) : !PETA_MENU.has(e?.kode)) throw new HttpError(400, "Ada menu yang tidak dikenal.");
  }
  // Diperiksa pada label mentah: gabungSusunan mengisi nama kosong dengan bawaan.
  const kosong = kiriman.some((e) => !String(e.label ?? "").trim() || (e.isi ?? []).some((x: any) => !String(x?.label ?? "").trim()));
  if (kosong) throw new HttpError(400, "Ada menu yang belum diberi nama.");
  const susunan = gabungSusunan(kiriman);
  const salah = periksaSusunan(susunan);
  if (salah) throw new HttpError(400, salah);

  const versi = Number(b.versi) || 0;
  const r = await q(
    `INSERT INTO menu_susunan (id, nilai, versi, diubah_oleh) SELECT 1, $1::jsonb, 1, $2
      WHERE $3::int = 0 OR EXISTS (SELECT 1 FROM menu_susunan)
     ON CONFLICT (id) DO UPDATE SET nilai = EXCLUDED.nilai, versi = menu_susunan.versi + 1, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()
      WHERE menu_susunan.versi = $3::int
     RETURNING versi`, [JSON.stringify(b.susunan === null ? [] : ringkasSusunan(susunan)), s.nik, versi]);
  if (!r.length) throw new HttpError(409, "Susunan menu baru saja diubah orang lain. Muat ulang halaman.");
  revalidateTag("menu");
  await auditLog(s.sub, b.susunan === null ? "menu.reset" : "menu.simpan", "navigasi", b.susunan === null ? {} : { susunan: ringkasSusunan(susunan) });
  return Response.json({ ok: true, ...(await susunanTerkini()) });
});
