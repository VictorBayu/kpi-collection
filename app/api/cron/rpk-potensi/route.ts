import { handler, HttpError } from "@/lib/auth";
import { rawatRiwayat } from "@/lib/rpk-riwayat";
import { barisDatar, kepalaPotensi, simpanPotensi, tokenCocok } from "@/lib/rpk-potensi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Dijalankan jadwal Vercel (vercel.json › schedules): menyimpan rekap
 * potensi hari ini, lalu mengirimnya ke sistem luar bila POTENSI_KIRIM_URL
 * diisi. Sekaligus merawat riwayat isian. Aman dijalankan ulang; simpanan di hari yang sama digantikan.
 */
export const GET = handler(async (req) => {
  const rahasia = process.env.CRON_SECRET;
  if (!rahasia) throw new HttpError(500, "CRON_SECRET belum diset di Environment Variables.");
  if (!tokenCocok(req, rahasia)) throw new HttpError(401, "Token tidak cocok.");

  // Gagal merawat riwayat tidak boleh menahan rekap potensi.
  const riwayat = await rawatRiwayat().catch((e) => { console.error("Perawatan riwayat RPK gagal:", e); return "gagal"; });
  const s = await simpanPotensi();
  const data = [...barisDatar(s)];
  const hasil = { posisi: s.posisi, baris: data.length, riwayat };

  const tujuan = process.env.POTENSI_KIRIM_URL;
  if (!tujuan) return Response.json({ ...hasil, kirim: "tidak diatur" });
  if (!/^https:\/\//i.test(tujuan)) throw new HttpError(500, "POTENSI_KIRIM_URL harus diawali https://.");
  const kunci = process.env.POTENSI_KIRIM_KEY;
  const r = await fetch(tujuan, {
    method: "POST", signal: AbortSignal.timeout(60000), redirect: "error",
    headers: { "content-type": "application/json", ...(kunci ? { authorization: `Bearer ${kunci}` } : {}) },
    body: JSON.stringify({ ...kepalaPotensi(s), data }),
  }).catch((e) => { console.error("Kirim potensi gagal:", e); return null; });
  // Simpanannya sudah aman; status gagal membuat kegagalan kirim terlihat di riwayat jadwal.
  if (!r?.ok) throw new HttpError(502, `Rekap tersimpan, tetapi sistem tujuan ${r ? `membalas ${r.status}` : "tidak bisa dihubungi"}.`);
  return Response.json({ ...hasil, kirim: "berhasil" });
});
