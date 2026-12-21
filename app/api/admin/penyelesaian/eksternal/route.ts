import * as XLSX from "xlsx";
import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { normNama } from "@/lib/penyelesaian";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET → daftar collector eksternal (nama PT). */
export const GET = handler(async () => {
  await requireMenu("admin_penyelesaian");
  return Response.json({ eksternal: await q<any>(`SELECT nama, ditambah_pada FROM collector_eksternal ORDER BY nama`) });
});

/**
 * POST → tambah nama. Body JSON { nama: string[] } (tempel, satu per baris)
 * atau formData { file } (kolom pertama tiap baris; baris judul dilewati).
 */
export const POST = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  let nama: string[] = [];
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Berkas belum dipilih.");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
    nama = rows.map((r) => String(r?.[0] ?? "").trim()).filter(Boolean);
    if (nama.length && /nama|vendor|collector/i.test(nama[0])) nama.shift();
  } else {
    const b = await req.json();
    nama = (Array.isArray(b?.nama) ? b.nama : String(b?.nama ?? "").split(/\r?\n/)).map((x: any) => String(x).trim()).filter(Boolean);
  }
  const unik = new Map<string, string>();
  for (const n of nama) { const k = normNama(n); if (k && k.length <= 200) unik.set(k, n); }
  if (!unik.size) throw new HttpError(400, "Tidak ada nama yang bisa ditambahkan.");
  await q(
    `INSERT INTO collector_eksternal (nama_norm, nama, ditambah_oleh)
     SELECT x.k, x.n, $2 FROM jsonb_to_recordset($1::jsonb) AS x(k text, n text)
     ON CONFLICT (nama_norm) DO NOTHING`,
    [JSON.stringify([...unik].map(([k, n]) => ({ k, n }))), s.nik ?? s.sub]);
  await auditLog(s.sub, "penyelesaian.eksternal_tambah", undefined, { jumlah: unik.size });
  return Response.json({ ok: true, ditambah: unik.size });
});

/** DELETE ?nama= */
export const DELETE = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const norm = normNama(new URL(req.url).searchParams.get("nama"));
  if (!norm) throw new HttpError(400, "Nama belum diisi.");
  await q(`DELETE FROM collector_eksternal WHERE nama_norm = $1`, [norm]);
  await auditLog(s.sub, "penyelesaian.eksternal_hapus", norm, {});
  return Response.json({ ok: true });
});
