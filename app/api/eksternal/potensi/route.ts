import { handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { barisDatar, kepalaPotensi, potensiKini, potensiPosisi, tokenCocok } from "@/lib/rpk-potensi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Potensi RPK untuk sistem luar. Hanya baca, tanpa detail kontrak.
 *
 * ?rpk=Front &cabang=BSD &dari=2026-12-01 &sampai=2026-12-31
 * &posisi=2026-12-15 (simpanan harian) atau posisi=terakhir
 *
 * Kuncinya hanya diterima lewat header, supaya tidak tercatat di log alamat.
 */
export const GET = handler(async (req) => {
  const kunci = process.env.POTENSI_API_KEY;
  if (!kunci) throw new HttpError(503, "POTENSI_API_KEY belum diset di Environment Variables.");
  if (!tokenCocok(req, kunci)) throw new HttpError(401, "API key tidak cocok.");
  const p = new URL(req.url).searchParams;
  const f = { rpk: p.get("rpk"), cabang: p.get("cabang"), dari: p.get("dari"), sampai: p.get("sampai") };
  for (const t of [f.dari, f.sampai]) if (t && !/^\d{4}-\d{2}-\d{2}$/.test(t)) throw new HttpError(400, "Tanggal harus YYYY-MM-DD.");
  const s = p.get("posisi") ? await potensiPosisi(p.get("posisi")!) : await potensiKini();
  if (f.rpk && !s.hasil.some((h) => h.rpk.nama.toUpperCase() === f.rpk!.trim().toUpperCase() || String(h.rpk.id) === f.rpk)) throw new HttpError(404, `RPK "${f.rpk}" tidak ada.`);
  await auditLog(null, "rpk_potensi.api", undefined, { ...f, posisi: s.posisi });

  // Dialirkan: balasan biasa di Vercel dibatasi 4,5 MB.
  const baris = barisDatar(s, f), enc = new TextEncoder();
  const awal = JSON.stringify(kepalaPotensi(s)).slice(0, -1) + ',"data":[';
  let mulai = true, pertama = true;
  return new Response(new ReadableStream<Uint8Array>({
    pull(k) {
      let t = mulai ? awal : "";
      mulai = false;
      for (let n = 0; n < 500; n++) {
        const { value, done } = baris.next();
        if (done) { k.enqueue(enc.encode(t + "]}")); k.close(); return; }
        t += (pertama ? "" : ",") + JSON.stringify(value);
        pertama = false;
      }
      k.enqueue(enc.encode(t));
    },
  }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
});
