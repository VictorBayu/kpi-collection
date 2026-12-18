import { readSession, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { menuSesi } from "@/lib/menu";
import { tarikLkh } from "@/lib/tarik-lkh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Boleh diakses dari menu Data API (tab LKH) atau Performance Review. */
async function izin() {
  const s = await readSession();
  if (!s) throw new HttpError(401, "Sesi berakhir. Masuk kembali untuk melanjutkan.");
  if (s.peran === "admin") return s;
  const m = menuSesi(s.peran, s.menu);
  if (!m.includes("admin_data_api") && !m.includes("admin_performance")) {
    throw new HttpError(403, "Anda tidak punya akses ke halaman ini.");
  }
  return s;
}

const PER = 50;

/**
 * GET            → riwayat tarikan + ringkasan bulan (rym, default bulan terbaru yang ada).
 * GET ?data=1    → baris LKH berhalaman, filter: rym, cabang (branch_id), q, hal.
 */
export const GET = handler(async (req: Request) => {
  await izin();
  const u = new URL(req.url).searchParams;
  const bulanAda = (await q<{ rym: string }>(`SELECT DISTINCT rym FROM lkh_aktivitas ORDER BY rym DESC`)).map((r) => r.rym);
  const rym = u.get("rym") && bulanAda.includes(u.get("rym")!) ? u.get("rym")! : bulanAda[0] ?? null;

  if (u.get("data")) {
    const cabang = u.get("cabang") || null;
    const cari = (u.get("q") ?? "").trim();
    const hal = Math.max(0, Number(u.get("hal") ?? 0) || 0);
    const syarat = `l.rym = $1 AND ($2::text IS NULL OR l.branch_id = $2)
      AND ($3 = '' OR l.agreement_no ILIKE '%'||$3||'%' OR l.nama_collector ILIKE '%'||$3||'%'
           OR l.nik = $3 OR l.hasil_aktifitas ILIKE '%'||$3||'%')`;
    const [baris, [{ total }]] = await Promise.all([
      q(`SELECT l.activity_code, l.trans_no, l.branch_id, c.cabang, l.agreement_no, l.nik, l.nama_collector, l.jabatan,
                l.product, l.due_date, l.tanggal_aktifitas, l.tipe_aktifitas, l.hasil_aktifitas, l.interaksi_by,
                l.case_category, l.tgl_bayar, l.ptp_date, l.nominal_bayar, l.ovd_days, l.bucket_ovd,
                l.outstanding_principal, l.installment_amount
           FROM lkh_aktivitas l LEFT JOIN cabang_api c ON c.branch_id = l.branch_id
          WHERE ${syarat}
          ORDER BY l.tanggal_aktifitas DESC NULLS LAST, l.activity_code
          LIMIT ${PER} OFFSET $4`, [rym, cabang, cari, hal * PER]),
      q<{ total: number }>(`SELECT count(*)::int AS total FROM lkh_aktivitas l WHERE ${syarat}`, [rym, cabang, cari]),
    ]);
    return Response.json({ rym, baris, total, per: PER });
  }

  const [log, ringkas, cabang] = await Promise.all([
    q(`SELECT * FROM lkh_tarik_log ORDER BY id DESC LIMIT 20`),
    rym ? q(`SELECT count(*)::int AS aktivitas, count(DISTINCT agreement_no)::int AS kontrak,
                    count(DISTINCT nik)::int AS pic, count(DISTINCT branch_id)::int AS cabang,
                    count(*) FILTER (WHERE tipe_aktifitas ILIKE 'visit%')::int AS visit,
                    max(ditarik_pada) AS terakhir
               FROM lkh_aktivitas WHERE rym = $1`, [rym]) : Promise.resolve([null]),
    q(`SELECT branch_id, cabang FROM cabang_api WHERE aktif ORDER BY cabang`),
  ]);
  return Response.json({ rym, bulanAda, log, ringkas: ringkas[0], cabang });
});

/** Tarik LKH sekarang (bulan berjalan, atau ?rym=YYYYMM). */
export const POST = handler(async (req: Request) => {
  const s = await izin();
  const rym = new URL(req.url).searchParams.get("rym") ?? undefined;
  if (rym && !/^\d{6}$/.test(rym)) throw new HttpError(400, "Format rym harus YYYYMM.");
  const hasil = await tarikLkh(`manual:${s.nik}`, rym);
  await auditLog(s.sub, "lkh.tarik", hasil.rym, hasil);
  return Response.json(hasil);
});

/**
 * Bersihkan riwayat penarikan LKH (?riwayat=1) — cara yang sama dengan riwayat LOC:
 * catatan terakhir disisakan agar halaman tidak kosong. Hanya tabel log yang
 * disentuh; data aktivitas LKH tidak ikut terhapus.
 */
export const DELETE = handler(async (req: Request) => {
  const s = await izin();
  if (new URL(req.url).searchParams.get("riwayat") !== "1") throw new HttpError(400, "Permintaan tidak dikenali.");
  const hasil = await q<{ id: number }>(
    `DELETE FROM lkh_tarik_log
      WHERE id <> (SELECT id FROM lkh_tarik_log ORDER BY mulai DESC LIMIT 1)
      RETURNING id`);
  await auditLog(s.sub, "lkh_tarik_log.bersihkan", undefined, { dihapus: hasil.length });
  return Response.json({ ok: true, dihapus: hasil.length });
});
