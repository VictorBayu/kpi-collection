import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog, q } from "@/lib/db";
import { daftarKelompok } from "@/lib/rpk-db";
import { daftarPosisi, katalogPotensi, periksaPotensi, potensiBawaan, ujiPotensi } from "@/lib/rpk-potensi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MENU = "admin_rpk_kolom";

export const GET = handler(async () => {
  await requireMenu(MENU);
  const [kelompok, kolom, posisi] = await Promise.all([daftarKelompok(), katalogPotensi(), daftarPosisi()]);
  return Response.json({
    kolom, terakhir: posisi[0] ?? null, kunci: !!process.env.POTENSI_API_KEY, kirim: !!process.env.POTENSI_KIRIM_URL,
    kelompok: await Promise.all(kelompok.map(async (k) => {
      const potensi = k.potensi ?? potensiBawaan(kolom);
      // Aturan yang rusak tetap harus bisa dibuka supaya bisa diperbaiki.
      const x = await ujiPotensi(k, potensi, kolom).then((hitung) => ({ hitung, galat: null })).catch((e) => { if (e instanceof HttpError) return { hitung: null, galat: e.message }; throw e; });
      return { id: k.id, nama: k.nama, potensi, ...x };
    })),
  });
});

/** Menyimpan aturan potensi satu RPK; dengan `uji` hanya menghitung. */
export const PUT = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const b = await req.json();
  const [kelompok, kolom] = await Promise.all([daftarKelompok(), katalogPotensi()]);
  const k = kelompok.find((x) => x.id === Number(b.id));
  if (!k) throw new HttpError(404, "RPK ini sudah dihapus. Muat ulang halaman.");
  const potensi = await periksaPotensi(b.potensi, kolom);
  if (!b.uji) {
    try {
      await q(`UPDATE rpk_kelompok SET potensi = $2::jsonb, diubah_oleh = $3, diubah_pada = now() WHERE id = $1`, [k.id, JSON.stringify(potensi), admin.nik]);
    } catch (e: any) {
      if (e?.code === "42703" || e?.code === "42P01") throw new HttpError(409, "Jalankan dulu db/schema-rpk-potensi-v60.sql di Neon.");
      throw e;
    }
    await auditLog(admin.sub, "rpk_potensi.simpan", k.nama, potensi);
  }
  return Response.json({ potensi, hitung: await ujiPotensi(k, potensi, kolom) });
});
