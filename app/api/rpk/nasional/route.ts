import { handler, HttpError } from "@/lib/auth";
import { aksesRpk } from "@/lib/rpk-db";
import { daftarPosisi, potensiKini, potensiPosisi } from "@/lib/rpk-potensi";
import { awalRiwayat, bacaPosisi, riwayatKontrak } from "@/lib/rpk-riwayat";
import { halamanNasional, nilaiNasional, ringkasNasional } from "@/lib/rpk-nasional";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST dipakai karena filternya bisa panjang; tidak ada data yang diubah. */
export const POST = handler(async (req) => {
  if (!(await aksesRpk()).nasional) throw new HttpError(403, "NIK Anda belum diberi akses RPK Nasional.");
  const b = await req.json().catch(() => ({}));
  if (b.ringkas) {
    const [cabang, awal] = await Promise.all([ringkasNasional(b.kelompok, b.posisi), awalRiwayat()]);
    return Response.json({ cabang, awal });
  }
  if (b.riwayat) return Response.json(await riwayatKontrak(String(b.riwayat), bacaPosisi(b.posisi)));
  if (b.potensi) {
    const [isi, posisi] = await Promise.all([b.posisi ? potensiPosisi(String(b.posisi)) : potensiKini(), daftarPosisi()]);
    return Response.json({ ...isi, daftar: posisi.map((p) => p.posisi) });
  }
  if (b.nilai) return Response.json(await nilaiNasional(b, String(b.nilai)));
  return Response.json(await halamanNasional(b));
});
