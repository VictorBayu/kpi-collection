import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { periodeSah } from "@/lib/periode-indikator";
import { periodeBerjalan, hitungSemuaIndikator } from "@/lib/hitung-indikator";
import { muatTarget, simpanTarget } from "@/lib/target-indikator-db";
import { bersihkanPita, bersihkanNominal, jenisTarget } from "@/lib/target-indikator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** GET ?periode=YYYY-MM-01 → semua target pendaftaran di periode itu. */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_target_indikator");
  const periode = periodeSah(new URL(req.url).searchParams.get("periode")) ?? periodeBerjalan();
  return Response.json({ periode, target: await muatTarget(periode) });
});

/**
 * POST { periode, alasan, hitungUlang, perubahan: [{ targetId, isi: Pita[]|Nominal[] }] }
 * Menulis ke indikator_pita / indikator_nominal — tabel yang sama dengan
 * Create Indicator — dan mencatat riwayat tiap pendaftaran yang berubah.
 */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_target_indikator");
  const b = await req.json();
  const periode = periodeSah(b?.periode);
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const alasan = String(b?.alasan ?? "").trim();
  if (alasan.length < 5) throw new HttpError(400, "Tuliskan alasan perubahan (minimal 5 karakter) — dipakai untuk riwayat.");
  const perubahan: any[] = Array.isArray(b?.perubahan) ? b.perubahan : [];
  if (!perubahan.length) throw new HttpError(400, "Tidak ada target yang diubah.");
  if (perubahan.length > 200) throw new HttpError(400, "Terlalu banyak target sekaligus (maks. 200).");

  // Validasi semua dulu; satu yang salah menggagalkan seluruh kiriman.
  const daftar = await muatTarget(periode);
  const siap = perubahan.map((p) => {
    const t = daftar.find((x) => x.id === p?.targetId);
    if (!t) throw new HttpError(409, "Ada target yang sudah berubah susunannya (mungkin disimpan ulang dari Create Indicator). Muat ulang halaman.");
    if (t.sumber === "target_tier") throw new HttpError(400, `${t.indikator} · ${t.alias} ${t.produk}: target diambil dari Target Tier.`);
    const label = `${t.indikator} · ${t.alias} ${t.produk}`;
    try {
      const isi = jenisTarget(t.peran) === "pita"
        ? bersihkanPita(Array.isArray(p.isi) ? p.isi : [], label)
        : bersihkanNominal(Array.isArray(p.isi) ? p.isi : [], label);
      return { t, isi };
    } catch (e: any) { throw new HttpError(400, e.message); }
  });

  const oleh = s.nik ?? s.sub;
  let berubah = 0;
  for (const { t, isi } of siap) {
    try { if ((await simpanTarget(t.id, isi as any, alasan, oleh)).berubah) berubah++; }
    catch (e: any) { throw new HttpError(400, e.message); }
  }
  await auditLog(s.sub, "target_indikator.ubah", periode, { berubah, target: siap.map((x) => `${x.t.indikator}|${x.t.alias}|${x.t.produk}`), alasan });

  let hitung: any = null;
  if (b?.hitungUlang && berubah) hitung = await hitungSemuaIndikator(periode).catch((e) => ({ galat: String(e?.message ?? e) }));
  return Response.json({ ok: true, berubah, hitung, target: await muatTarget(periode) });
});
