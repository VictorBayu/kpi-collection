/**
 * Penarikan LKH (Laporan Kunjungan Harian) dari API Collar.
 * Endpoint: getreportlkh?BranchID={kode}&RYM={YYYYMM}, per cabang.
 * Baris disimpan per ActivityCode (upsert), sehingga tarikan berulang
 * dalam sebulan hanya memperbarui/menambah aktivitas.
 */
import { q } from "./db";
import { alamatBawaan, denganParam } from "./api-bawaan";
import { tanggalHariIni } from "./tarik-api";

const SEKALIGUS = 4;
const COBA_ULANG = 2;

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
const teks = (v: any) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" || s === "-" || s === "null" ? null : s;
};
const tgl = (v: any) => {
  const s = teks(v);
  if (!s || s.startsWith("0000") || s.startsWith("0001")) return null;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const waktu = (v: any) => {
  const s = teks(v);
  if (!s || s.startsWith("0000") || s.startsWith("0001")) return null;
  return /^\d{4}-\d{2}-\d{2}T/.test(s) ? s : null;
};
const angka = (v: any) => {
  const s = teks(v);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** "20260562 - FRENKY HAREFA" -> NIK 20260562. */
const nikDari = (v: any) => {
  const m = /^\s*(\d{5,})/.exec(String(v ?? ""));
  return m ? m[1] : null;
};

async function ambil(asal: string, branchId: string, rym: string): Promise<any[]> {
  const url = denganParam(asal, { BranchID: branchId, RYM: rym });
  let galat: unknown = null;
  for (let c = 0; c <= COBA_ULANG; c++) {
    if (c) await tidur(800 * c);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      return Array.isArray(j?.data) ? j.data : [];
    } catch (e) { galat = e; }
  }
  throw new Error(`Cabang ${branchId}: ${galat instanceof Error ? galat.message : String(galat)}`);
}

function ubah(r: any, rym: string, branchId: string) {
  return {
    activity_code: teks(r.ActivityCode) ?? `${teks(r.TransNo)}|${teks(r.TanggalAktifitas)}`,
    trans_no: teks(r.TransNo), rym, branch_id: teks(r.BranchID) ?? branchId,
    agreement_no: teks(r.AgreementNo), nik: nikDari(r.NamaCollector), nama_collector: teks(r.NamaCollector),
    jabatan: teks(r.Jabatan), product: teks(r.Product),
    due_date: tgl(r.DueDate), tgl_kunjungan: tgl(r.TglKunjungan), tanggal_aktifitas: waktu(r.TanggalAktifitas),
    tipe_aktifitas: teks(r.TipeAktifitas), hasil_aktifitas: teks(r.HasilAktifitas),
    interaksi_by: teks(r.InteraksiBy), case_category: teks(r.CaseCategory),
    tgl_bayar: tgl(r.TglBayar), tgl_upload: tgl(r.TglUpload), ptp_date: tgl(r.PtpDate),
    nominal_bayar: angka(r.NominalBayar), ovd_days: angka(r.OvdDays), bucket_ovd: angka(r.BucketOvd),
    outstanding_principal: angka(r.OutstandingPrincipal), installment_amount: angka(r.InstallmentAmount),
  };
}

const KOLOM = `activity_code text, trans_no text, rym text, branch_id text, agreement_no text, nik text,
  nama_collector text, jabatan text, product text, due_date date, tgl_kunjungan date,
  tanggal_aktifitas timestamptz, tipe_aktifitas text, hasil_aktifitas text, interaksi_by text,
  case_category text, tgl_bayar date, tgl_upload date, ptp_date date, nominal_bayar numeric,
  ovd_days integer, bucket_ovd integer, outstanding_principal numeric, installment_amount numeric`;
const NAMA = KOLOM.split(",").map((k) => k.trim().split(/\s+/)[0]);

async function simpan(baris: any[]) {
  for (let i = 0; i < baris.length; i += 500) {
    const potong = baris.slice(i, i + 500);
    await q(
      `INSERT INTO lkh_aktivitas (${NAMA.join(", ")}, ditarik_pada)
       SELECT DISTINCT ON (activity_code) ${NAMA.join(", ")}, now()
         FROM jsonb_to_recordset($1::jsonb) AS x(${KOLOM})
       ON CONFLICT (activity_code) DO UPDATE SET
         ${NAMA.filter((n) => n !== "activity_code").map((n) => `${n} = EXCLUDED.${n}`).join(", ")},
         ditarik_pada = now()`,
      [JSON.stringify(potong)]);
  }
}

/** Tarik LKH semua cabang aktif untuk bulan berjalan (atau rym tertentu). */
export async function tarikLkh(pemicu: string, rym?: string) {
  const bulan = rym ?? tanggalHariIni().slice(0, 7).replace("-", "");
  const [log] = await q<{ id: number }>(
    `INSERT INTO lkh_tarik_log (rym, pemicu) VALUES ($1, $2) RETURNING id`, [bulan, pemicu]);
  const cabang = (await q<{ branch_id: string }>(
    `SELECT DISTINCT branch_id FROM cabang_api WHERE aktif ORDER BY branch_id`)).map((c) => c.branch_id);

  const asal = await alamatBawaan("lkh");
  let total = 0; const gagal: string[] = [];
  for (let i = 0; i < cabang.length; i += SEKALIGUS) {
    await Promise.all(cabang.slice(i, i + SEKALIGUS).map(async (b) => {
      try {
        const data = await ambil(asal, b, bulan);
        const baris = data.map((r) => ubah(r, bulan, b));
        await simpan(baris);
        total += baris.length;
      } catch (e) {
        gagal.push(e instanceof Error ? e.message : String(e));
      }
    }));
  }
  await q(
    `UPDATE lkh_tarik_log SET selesai = now(), jumlah_baris = $2, cabang_gagal = $3, pesan = $4 WHERE id = $1`,
    [log.id, total, gagal, gagal.length ? `${gagal.length} cabang gagal` : null]);
  return { rym: bulan, jumlahBaris: total, cabangDiminta: cabang.length, cabangGagal: gagal };
}
