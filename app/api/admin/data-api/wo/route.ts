import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { tarikSemua } from "@/lib/tarik-api";
import { hitungPenyelesaianOtomatis } from "@/lib/penyelesaian-hitung";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** GET → ringkasan tabel WO, riwayat tarikan, contoh baris. */
export const GET = handler(async () => {
  await requireMenu("admin_data_api");
  const [ringkas, riwayat, contoh, perMovement] = await Promise.all([
    q<any>(`SELECT COUNT(*)::int AS baris, MAX(ditarik_pada) AS terakhir,
                   COUNT(DISTINCT branch_id)::int AS cabang_terisi, COUNT(DISTINCT agreement_no)::int AS kontrak
              FROM data_mentah_wo`),
    q<any>(`SELECT id, mulai, selesai, berhasil, tanggal_loc, cabang_diminta, cabang_sukses, cabang_gagal,
                   jumlah_baris, durasi_ms, pesan, dipicu_oleh
              FROM tarik_status_wo ORDER BY mulai DESC LIMIT 20`),
    q<any>(`SELECT d.agreement_no, d.branch_id, c.cabang, d.product, d.od_movement, d.status_wo_awal, d.status_wo_harian,
                   d.ovd_awal_bulan, d.outstanding_principal, d.cash_in, d.contract_status_hari, d.executor_name
              FROM data_mentah_wo d LEFT JOIN cabang_api c ON c.branch_id = d.branch_id
             ORDER BY d.branch_id, d.agreement_no LIMIT 50`),
    q<any>(`SELECT COALESCE(od_movement, '(kosong)') AS od_movement, COUNT(*)::int AS n
              FROM data_mentah_wo GROUP BY 1 ORDER BY 2 DESC`),
  ]);
  return Response.json({ ringkas: ringkas[0] ?? {}, riwayat, contoh, perMovement });
});

/** POST → tarik WO sekarang (semua cabang aktif). */
export const POST = handler(async () => {
  const s = await requireMenu("admin_data_api");
  const tarik = await tarikSemua("manual", "wo");
  await auditLog(s.sub, "data_api.tarik_wo", undefined, { berhasil: tarik.berhasil, baris: tarik.jumlahBaris });
  if (tarik.berhasil) await hitungPenyelesaianOtomatis();
  return Response.json({ tarik });
});

/** DELETE ?riwayat=1 → bersihkan riwayat (yang terakhir disisakan). */
export const DELETE = handler(async (req: Request) => {
  const s = await requireMenu("admin_data_api");
  if (new URL(req.url).searchParams.get("riwayat") !== "1") throw new HttpError(400, "Permintaan tidak dikenali.");
  const hasil = await q<{ id: number }>(
    `DELETE FROM tarik_status_wo WHERE id <> (SELECT id FROM tarik_status_wo ORDER BY mulai DESC LIMIT 1) RETURNING id`);
  await auditLog(s.sub, "tarik_status_wo.bersihkan", undefined, { dihapus: hasil.length });
  return Response.json({ ok: true, dihapus: hasil.length });
});
