import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { DIAGRAM, validasiKonfig } from "@/lib/diagram-katalog";
import { muatKonfigDiagram } from "@/lib/diagram-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET → konfigurasi semua diagram (bawaan + tersimpan). */
export const GET = handler(async () => {
  await requireMenu("admin_diagram");
  return Response.json({ konfig: await muatKonfigDiagram() });
});

/** POST {kode, judul, deskripsi, tampil, urutan, konfigurasi} → simpan satu diagram. */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_diagram");
  const b = await req.json();
  const d = DIAGRAM.find((x) => x.kode === b?.kode);
  if (!d) throw new HttpError(400, "Diagram tidak dikenal.");
  let konfigurasi: any;
  try { konfigurasi = validasiKonfig(d.kode, b.konfigurasi ?? {}); }
  catch (e: any) { throw new HttpError(400, e.message); }
  const judul = String(b.judul ?? "").trim().slice(0, 120) || null;
  const deskripsi = String(b.deskripsi ?? "").trim().slice(0, 400) || null;
  const urutan = Number.isFinite(Number(b.urutan)) ? Math.round(Number(b.urutan)) : null;
  await q(
    `INSERT INTO diagram_setting (kode, judul, deskripsi, tampil, urutan, konfigurasi, diubah_oleh, diubah_pada)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
     ON CONFLICT (kode) DO UPDATE SET judul = EXCLUDED.judul, deskripsi = EXCLUDED.deskripsi, tampil = EXCLUDED.tampil,
       urutan = EXCLUDED.urutan, konfigurasi = EXCLUDED.konfigurasi, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`,
    [d.kode, judul, deskripsi, b.tampil !== false, urutan, JSON.stringify(konfigurasi), s.nik]);
  await auditLog(s.sub, "diagram.simpan", d.kode, { judul, tampil: b.tampil !== false, urutan, konfigurasi });
  return Response.json({ ok: true, konfig: await muatKonfigDiagram() });
});

/** DELETE ?kode= → kembalikan diagram ke bawaan kode. */
export const DELETE = handler(async (req: Request) => {
  const s = await requireMenu("admin_diagram");
  const kode = new URL(req.url).searchParams.get("kode");
  if (!kode || !DIAGRAM.some((x) => x.kode === kode)) throw new HttpError(400, "Diagram tidak dikenal.");
  await q(`DELETE FROM diagram_setting WHERE kode = $1`, [kode]);
  await auditLog(s.sub, "diagram.reset", kode, {});
  return Response.json({ ok: true, konfig: await muatKonfigDiagram() });
});
