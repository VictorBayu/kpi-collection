import { requireMenu, handler, HttpError } from "@/lib/auth";
import { auditLog } from "@/lib/db";
import { periodeSah } from "@/lib/periode-indikator";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { bacaBerkas, simpanUnggahan, ringkasPeriode, cekNamaCollector, LABEL_JENIS, type Jenis } from "@/lib/penyelesaian";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET ?periode= → ringkasan tiga data + notifikasi nama collector. */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_penyelesaian");
  const periode = periodeSah(new URL(req.url).searchParams.get("periode")) ?? periodeBerjalan();
  const [ringkas, nama] = await Promise.all([ringkasPeriode(periode), cekNamaCollector(periode)]);
  return Response.json({ periode, ringkas, nama });
});

/** POST formData { jenis, periode, file } → menggantikan unggahan aktif jenis+periode. */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const fd = await req.formData();
  const jenis = String(fd.get("jenis") ?? "") as Jenis;
  if (!["ral", "biaya", "litigasi"].includes(jenis)) throw new HttpError(400, "Jenis data tidak dikenal.");
  const periode = periodeSah(fd.get("periode"));
  if (!periode) throw new HttpError(400, "Periode tidak sah.");
  const file = fd.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Berkas belum dipilih.");
  if (file.size > 10 * 1024 * 1024) throw new HttpError(400, "Berkas terlalu besar (maks. 10 MB).");

  let hasil;
  try { hasil = bacaBerkas(await file.arrayBuffer(), jenis); }
  catch (e) { throw new HttpError(400, e instanceof Error ? e.message : "Berkas tidak terbaca."); }
  if (hasil.kolomHilang.length) {
    throw new HttpError(400, `Berkas ${LABEL_JENIS[jenis]} tidak memuat kolom wajib: ${hasil.kolomHilang.join(", ")}. Pastikan baris judul kolom tidak diubah.`);
  }
  if (!hasil.baris.length) throw new HttpError(400, "Tidak ada baris data yang terbaca.");

  await simpanUnggahan(jenis, periode, file.name, hasil.baris, s.nik ?? s.sub);
  await auditLog(s.sub, "penyelesaian.unggah", `${jenis}:${periode}`, { berkas: file.name, baris: hasil.baris.length, dilewati: hasil.dilewati });

  const [ringkas, nama] = await Promise.all([ringkasPeriode(periode), cekNamaCollector(periode)]);
  return Response.json({ ok: true, baris: hasil.baris.length, dilewati: hasil.dilewati, galat: hasil.galat, ringkas, nama });
});
