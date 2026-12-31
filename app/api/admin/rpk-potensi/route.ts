import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog, q } from "@/lib/db";
import { daftarKelompok } from "@/lib/rpk-db";
import type { KelompokRpk, KolomPotensi, PotensiRpk } from "@/lib/rpk";
import { daftarPosisi, katalogPotensi, periksaPotensi, potensiBersama, ujiPotensi } from "@/lib/rpk-potensi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MENU = "admin_rpk_kolom";

/** Jumlah tiap RPK menurut aturan yang sama. Aturan yang rusak tetap harus bisa dibuka supaya bisa diperbaiki. */
async function hitungTiap(kelompok: KelompokRpk[], potensi: PotensiRpk, kolom: KolomPotensi[]) {
  return Promise.all(kelompok.map((k) => ujiPotensi(k, potensi, kolom)
    .then((hitung) => ({ id: k.id, nama: k.nama, hitung, galat: null }))
    .catch((e) => { if (e instanceof HttpError) return { id: k.id, nama: k.nama, hitung: null, galat: e.message }; throw e; })));
}

export const GET = handler(async () => {
  await requireMenu(MENU);
  const [kelompok, kolom, posisi] = await Promise.all([daftarKelompok(), katalogPotensi(), daftarPosisi()]);
  const potensi = potensiBersama(kelompok, kolom);
  return Response.json({
    kolom, potensi, rpk: await hitungTiap(kelompok, potensi, kolom),
    terakhir: posisi[0] ?? null, kunci: !!process.env.POTENSI_API_KEY, kirim: !!process.env.POTENSI_KIRIM_URL,
  });
});

/** Menyimpan aturan potensi untuk semua RPK; dengan `uji` hanya menghitung. */
export const PUT = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const b = await req.json();
  const [kelompok, kolom] = await Promise.all([daftarKelompok(), katalogPotensi()]);
  const potensi = await periksaPotensi(b.potensi, kolom);
  if (!b.uji) {
    try {
      await q(`UPDATE rpk_kelompok SET potensi = $1::jsonb, diubah_oleh = $2, diubah_pada = now()`, [JSON.stringify(potensi), admin.nik]);
    } catch (e: any) {
      if (e?.code === "42703" || e?.code === "42P01") throw new HttpError(409, "Jalankan dulu db/schema-rpk-potensi-v60.sql di Neon.");
      throw e;
    }
    await auditLog(admin.sub, "rpk_potensi.simpan", kelompok.map((k) => k.nama).join(", "), potensi);
  }
  return Response.json({ potensi, rpk: await hitungTiap(kelompok, potensi, kolom) });
});
