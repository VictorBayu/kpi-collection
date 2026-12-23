import * as XLSX from "xlsx";
import { q, sql } from "./db";

/**
 * Data Penyelesaian (Tarik & Lunas) — unggahan RAL, Biaya, Litigasi.
 *
 * Aturan saring per periode (SE KPI Rev 26, keputusan Victor 21 Des 2026):
 *   RAL      Start Date dari (tgl 1 periode − 17 hari) s.d. akhir bulan periode.
 *            Satu RAL terbaru per kontrak dipakai penerima insentif.
 *   Biaya    Status Finish atau Submit.
 *   Litigasi Tipe Biaya atau Budget — dua angka terpisah per kontrak.
 * Kunci semua data: Agreement No tanpa nol di depan (norm_agreement).
 */

export type Jenis = "ral" | "biaya" | "litigasi";
type Tipe = "teks" | "angka" | "tanggal";
type Kolom = { db: string; label: string; alias: string[]; tipe: Tipe; wajib?: boolean };

const K = (db: string, label: string, alias: string[], tipe: Tipe = "teks", wajib = false): Kolom => ({ db, label, alias, tipe, wajib });

export const KOLOM: Record<Jenis, Kolom[]> = {
  ral: [
    K("agreement_no", "Agreement No", ["agreementno", "nokontrak"], "teks", true),
    K("ral_no", "RAL No", ["ralno"]),
    K("office_name", "Office Name", ["officename", "cabang", "branch"]),
    K("collection_group", "Collection Group", ["collectiongroup"]),
    K("collector_name", "Collector Name", ["collectorname", "namacollector"], "teks", true),
    K("vendor_name", "Vendor Name", ["vendorname"]),
    K("ral_type", "RAL Type", ["raltype"], "teks", true),
    K("ral_status", "RAL Status", ["ralstatus"], "teks", true),
    K("start_date", "Start Date", ["startdate", "tanggalral"], "tanggal", true),
    K("asset_name", "Asset Name", ["assetname"]),
  ],
  biaya: [
    K("agreement_no", "Agreement No", ["agreementno", "nokontrak"], "teks", true),
    K("tipe_biaya", "Tipe Biaya", ["tipebiaya"], "teks", true),
    K("status", "Status", ["status"], "teks", true),
    K("no_transaksi", "No Transaksi", ["notransaksi"]),
    K("subject", "Subject", ["subject"]),
    K("product_code", "Product Code", ["productcode", "produk"]),
    K("status_kontrak", "Status Kontrak", ["statuskontrak"]),
    K("collector_id", "Collector ID", ["collectorid"]),
    K("collector_name", "Collector Name", ["collectorname"]),
    K("amount_before_tax", "Amount Before Tax", ["amountbeforetax"], "angka"),
    K("amount_tax", "Amount Tax", ["amounttax"], "angka"),
    K("amount", "Amount", ["amount"], "angka", true),
    K("tanggal_invoice", "Tanggal Invoice", ["tanggalinvoice"], "tanggal"),
    K("request_date", "Request Date", ["requestdate"], "tanggal"),
    K("branch", "Branch", ["branch"]),
    K("reason", "Reason", ["reason"]),
    K("issue", "Issue", ["issue"]),
  ],
  litigasi: [
    K("agreement_no", "Agreement No", ["agreementno", "nokontrak"], "teks", true),
    K("tipe", "Tipe", ["tipe"], "teks", true),
    K("status", "Status", ["status"]),
    K("request_pengajuan", "Request Pengajuan", ["requestpengajuan"]),
    K("tanggal_request", "Tanggal Request", ["tanggalrequest"], "tanggal"),
    K("total_amount", "Total Amount", ["totalamount"], "angka", true),
    K("jumlah_budget", "Jumlah Budget", ["jumlahbudget"], "angka"),
    K("branch", "Branch", ["branch"]),
  ],
};

export const LABEL_JENIS: Record<Jenis, string> = { ral: "RAL", biaya: "Biaya", litigasi: "Litigasi" };
const kunciHeader = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const normNama = (s: unknown) => String(s ?? "").toUpperCase().trim().replace(/\s+/g, " ") || null;
export const normAgreement = (v: unknown) => {
  if (v === null || v === undefined) return null;
  const t = (typeof v === "number" ? v.toFixed(0) : String(v)).trim().replace(/\.0+$/, "").replace(/^0+/, "");
  return t && /^\d+$/.test(t) ? t : null;
};

function keTanggal(v: unknown): string | null {
  if (v === null || v === undefined || v === "" || v === "-") return null;
  if (v instanceof Date && !isNaN(+v)) {
    // xlsx cellDates memberi tanggal lokal tengah malam; ambil komponen lokalnya.
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  }
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}` : null;
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);           // dd/mm/yyyy
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
function keAngka(v: unknown): number | null {
  if (v === null || v === undefined || v === "" || v === "-") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/[^\d,.\-]/g, "");
  if (!s) return null;
  // "1.500.000" atau "1,500,000" atau "1500000.5"
  const bersih = /^-?\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, "") : s.replace(/,/g, "");
  const n = Number(bersih);
  return Number.isFinite(n) ? n : null;
}

export type HasilBaca = { baris: Record<string, any>[]; galat: string[]; kolomHilang: string[]; dilewati: number; sheet: string };

/** Baca berkas Excel satu jenis; header dicocokkan lewat nama (urutan bebas). */
export function bacaBerkas(buf: ArrayBuffer, jenis: Jenis): HasilBaca {
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const defs = KOLOM[jenis];
  // Pilih sheet pertama yang memuat kolom Agreement No.
  for (const nama of wb.SheetNames) {
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[nama], { header: 1, raw: true, defval: null });
    const iHead = rows.findIndex((r) => r?.some((c) => kunciHeader(c) === "agreementno"));
    if (iHead < 0) continue;
    const head = rows[iHead].map(kunciHeader);
    const posisi = defs.map((d) => head.findIndex((h) => d.alias.includes(h)));
    const kolomHilang = defs.filter((d, i) => d.wajib && posisi[i] < 0).map((d) => d.label);
    const baris: Record<string, any>[] = [];
    const galat: string[] = [];
    let dilewati = 0;
    for (let r = iHead + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.every((c) => c === null || c === "")) continue;
      const o: Record<string, any> = {};
      defs.forEach((d, i) => {
        const v = posisi[i] >= 0 ? row[posisi[i]] : null;
        o[d.db] = d.db === "agreement_no" ? normAgreement(v)
          : d.tipe === "angka" ? keAngka(v) : d.tipe === "tanggal" ? keTanggal(v)
          : v === null || v === undefined || String(v).trim() === "" || String(v).trim() === "-" ? null : String(v).trim();
      });
      if (!o.agreement_no) { dilewati++; if (galat.length < 20) galat.push(`Baris ${r + 1}: Agreement No kosong/tidak valid — dilewati.`); continue; }
      if (jenis === "ral" && !o.start_date && galat.length < 20) galat.push(`Baris ${r + 1}: Start Date tidak terbaca.`);
      baris.push(o);
    }
    return { baris, galat, kolomHilang, dilewati, sheet: nama };
  }
  throw new Error("Kolom “Agreement No” tidak ditemukan di sheet mana pun.");
}

/** Simpan unggahan: nonaktifkan unggahan lama jenis+periode, tulis baris baru — satu transaksi. */
export async function simpanUnggahan(jenis: Jenis, periode: string, namaBerkas: string, baris: Record<string, any>[], oleh: string) {
  const defs = KOLOM[jenis];
  const tabel = `penyelesaian_${jenis}`;
  const kol = defs.map((d) => d.db);
  const tipeSql = (t: Tipe) => (t === "angka" ? "numeric" : t === "tanggal" ? "date" : "text");
  const rec = defs.map((d) => `${d.db} ${tipeSql(d.tipe)}`).join(", ");
  await sql.transaction([
    sql(`UPDATE penyelesaian_unggah SET aktif = false WHERE jenis = $1 AND periode = $2::date AND aktif`, [jenis, periode]),
    sql(`WITH u AS (
           INSERT INTO penyelesaian_unggah (jenis, periode, nama_berkas, jumlah_baris, diunggah_oleh)
           VALUES ($1, $2::date, $3, $4, $5) RETURNING id)
         INSERT INTO ${tabel} (unggah_id, ${kol.join(", ")})
         SELECT (SELECT id FROM u), ${kol.map((c) => "x." + c).join(", ")}
           FROM jsonb_to_recordset($6::jsonb) AS x(${rec})`,
        [jenis, periode, namaBerkas, baris.length, oleh, JSON.stringify(baris)]),
  ]);
}

/** Jendela tanggal RAL untuk sebuah periode (YYYY-MM-01). */
export function jendelaRal(periode: string) {
  const [y, m] = periode.split("-").map(Number);
  const awal = new Date(Date.UTC(y, m - 1, 1) - 17 * 86400000);
  const akhir = new Date(Date.UTC(y, m, 0));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { dari: iso(awal), sampai: iso(akhir) };
}

const UNGGAH_AKTIF = (j: Jenis) => `(SELECT id FROM penyelesaian_unggah WHERE jenis = '${j}' AND periode = $1::date AND aktif)`;

/** Ringkasan per jenis untuk layar. */
export async function ringkasPeriode(periode: string) {
  const { dari, sampai } = jendelaRal(periode);
  const [unggah, ral, biaya, lit] = await Promise.all([
    q<any>(`SELECT u.jenis, u.nama_berkas, u.jumlah_baris, u.diunggah_pada, COALESCE(a.nama, u.diunggah_oleh) AS oleh
              FROM penyelesaian_unggah u LEFT JOIN LATERAL (SELECT nama FROM app_user WHERE nik = u.diunggah_oleh LIMIT 1) a ON true
             WHERE u.periode = $1::date AND u.aktif`, [periode]),
    q<any>(`SELECT count(*)::int AS baris,
                   count(*) FILTER (WHERE start_date BETWEEN $2::date AND $3::date)::int AS dalam_jendela,
                   count(DISTINCT agreement_no) FILTER (WHERE start_date BETWEEN $2::date AND $3::date)::int AS kontrak,
                   count(*) FILTER (WHERE start_date IS NULL)::int AS tanpa_tanggal,
                   min(start_date) AS min_tgl, max(start_date) AS max_tgl
              FROM penyelesaian_ral WHERE unggah_id = ${UNGGAH_AKTIF("ral")}`, [periode, dari, sampai]),
    q<any>(`SELECT count(*)::int AS baris,
                   count(*) FILTER (WHERE status IN ('Finish','Submit'))::int AS terpakai,
                   count(DISTINCT agreement_no) FILTER (WHERE status IN ('Finish','Submit'))::int AS kontrak,
                   COALESCE(sum(amount) FILTER (WHERE status IN ('Finish','Submit')), 0) AS nominal,
                   (SELECT COALESCE(json_object_agg(st, n), '{}') FROM (
                      SELECT COALESCE(status, '(kosong)') AS st, count(*) AS n FROM penyelesaian_biaya
                       WHERE unggah_id = ${UNGGAH_AKTIF("biaya")} GROUP BY 1) z) AS per_status
              FROM penyelesaian_biaya WHERE unggah_id = ${UNGGAH_AKTIF("biaya")}`, [periode]),
    q<any>(`SELECT count(*)::int AS baris,
                   count(*) FILTER (WHERE tipe IN ('Biaya','Budget'))::int AS terpakai,
                   count(DISTINCT agreement_no) FILTER (WHERE tipe IN ('Biaya','Budget'))::int AS kontrak,
                   COALESCE(sum(total_amount) FILTER (WHERE tipe = 'Biaya'), 0) AS nominal_biaya,
                   COALESCE(sum(total_amount) FILTER (WHERE tipe = 'Budget'), 0) AS nominal_budget
              FROM penyelesaian_litigasi WHERE unggah_id = ${UNGGAH_AKTIF("litigasi")}`, [periode]),
  ]);
  const u = (j: string) => unggah.find((x) => x.jenis === j) ?? null;
  return {
    jendela: { dari, sampai },
    ral: { unggah: u("ral"), ...ral[0] },
    biaya: { unggah: u("biaya"), ...biaya[0] },
    litigasi: { unggah: u("litigasi"), ...lit[0] },
  };
}

/**
 * Pencocokan nama collector RAL (jendela periode) ke NIK.
 * Urutan: pemetaan manual (collector_peta) → daftar eksternal → nama unik di
 * Pengguna & Akses. Yang tidak tuntas dikembalikan sebagai notifikasi.
 */
export async function cekNamaCollector(periode: string) {
  const { dari, sampai } = jendelaRal(periode);
  const rows = await q<any>(
    `WITH r AS (
       SELECT norm_nama(collector_name) AS nama_norm, min(collector_name) AS nama,
              bool_or(upper(ral_type) = 'EXTERNAL') AS ada_eksternal,
              bool_or(upper(ral_type) <> 'EXTERNAL') AS ada_internal,
              count(DISTINCT agreement_no)::int AS kontrak,
              string_agg(DISTINCT vendor_name, ', ') AS vendor
         FROM penyelesaian_ral
        WHERE unggah_id = ${UNGGAH_AKTIF("ral")} AND start_date BETWEEN $2::date AND $3::date
          AND norm_nama(collector_name) IS NOT NULL
        GROUP BY 1
     ),
     u AS (
       SELECT norm_nama(nama) AS nama_norm,
              json_agg(json_build_object('nik', nik, 'nama', nama, 'jabatan', jabatan, 'cabang', cabang) ORDER BY nik) AS calon,
              count(DISTINCT nik)::int AS jml
         FROM app_user WHERE norm_nama(nama) IN (SELECT nama_norm FROM r) GROUP BY 1
     )
     SELECT r.*, p.nik AS nik_peta, pu.nama AS nama_peta, (e.nama_norm IS NOT NULL) AS eksternal_terdaftar,
            u.calon, COALESCE(u.jml, 0) AS jml_calon
       FROM r
       LEFT JOIN collector_peta p ON p.nama_norm = r.nama_norm
       LEFT JOIN LATERAL (SELECT nama FROM app_user WHERE nik = p.nik LIMIT 1) pu ON true
       LEFT JOIN collector_eksternal e ON e.nama_norm = r.nama_norm
       LEFT JOIN u ON u.nama_norm = r.nama_norm
      ORDER BY r.kontrak DESC, r.nama`, [periode, dari, sampai]);
  const hasil = rows.map((r) => {
    let status: "dipetakan" | "cocok" | "eksternal" | "ganda" | "tidak_dikenal" | "eksternal_baru";
    if (r.nik_peta) status = "dipetakan";
    else if (r.eksternal_terdaftar) status = "eksternal";
    else if (r.jml_calon === 1) status = "cocok";
    else if (r.jml_calon > 1) status = "ganda";
    else if (r.ada_eksternal && !r.ada_internal) status = "eksternal_baru";
    else status = "tidak_dikenal";
    return {
      namaNorm: r.nama_norm, nama: r.nama, vendor: r.vendor as string | null, kontrak: r.kontrak, adaEksternal: r.ada_eksternal, adaInternal: r.ada_internal,
      status, nik: r.nik_peta ?? (r.jml_calon === 1 ? r.calon[0].nik : null), namaPeta: r.nama_peta,
      calon: (r.calon ?? []) as { nik: string; nama: string; jabatan: string | null; cabang: string | null }[],
    };
  });
  return {
    nama: hasil,
    ringkas: {
      total: hasil.length,
      beres: hasil.filter((x) => ["dipetakan", "cocok", "eksternal"].includes(x.status)).length,
      perlu: hasil.filter((x) => ["ganda", "tidak_dikenal", "eksternal_baru"].includes(x.status)).length,
    },
  };
}
