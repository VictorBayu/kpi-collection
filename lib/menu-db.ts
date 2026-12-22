import { unstable_cache } from "next/cache";
import { q } from "./db";
import { gabungSusunan, type EntriSusunan } from "./menu-susunan";

/**
 * Susunan navigasi tersimpan. Di-cache karena dibaca di setiap halaman;
 * disegarkan lewat revalidateTag("menu") saat Master Menu disimpan.
 */
const baca = unstable_cache(async () => {
  const [r] = await q<{ nilai: unknown }>(`SELECT nilai FROM menu_susunan WHERE id = 1`);
  return r?.nilai ?? null;
}, ["menu-susunan"], { tags: ["menu"], revalidate: 300 });

/** Navigasi tidak boleh ikut mati bila database bermasalah: jatuh ke bawaan. */
export async function muatSusunan(): Promise<EntriSusunan[]> {
  return gabungSusunan(await baca().catch(() => null));
}

/** Langsung dari database, untuk layar Master Menu. */
export async function susunanTerkini() {
  const [r] = await q<any>(
    `SELECT m.nilai, m.versi, m.diubah_pada, m.diubah_oleh || COALESCE(' - ' || u.nama, '') AS oleh
       FROM menu_susunan m LEFT JOIN app_user u ON u.nik = m.diubah_oleh WHERE m.id = 1`);
  return { susunan: gabungSusunan(r?.nilai), versi: Number(r?.versi ?? 0),
    diubahPada: r?.diubah_pada ? new Date(r.diubah_pada).toISOString() : null, oleh: (r?.oleh ?? null) as string | null };
}
