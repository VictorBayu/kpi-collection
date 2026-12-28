import * as XLSX from "xlsx";
import { q, sql } from "./db";
import { muatPencocok, type Karyawan } from "./collector";
import { jendelaRal } from "./penyelesaian-aturan";
import { SQL_DIPAKAI, muatSetting } from "./penyelesaian-hitung";

/**
 * Data Penyelesaian (Tarik & Lunas) — unggahan RAL, Biaya, Litigasi.
 *
 * Aturan saring per periode, nilainya dari Tarif & Pengaturan › Sumber data:
 *   RAL      Start Date dari (tgl 1 periode − ral_hari) s.d. akhir bulan periode.
 *            Satu RAL terbaru per kontrak dipakai penerima insentif.
 *   Biaya    Status di status_biaya.
 *   Litigasi Tipe di tipe_litigasi, nominal terpisah per tipe.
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

const UNGGAH_AKTIF = (j: Jenis) => `(SELECT id FROM penyelesaian_unggah WHERE jenis = '${j}' AND periode = $1::date AND aktif)`;

/** Ringkasan per jenis untuk layar. */
export async function ringkasPeriode(periode: string) {
  const st = await muatSetting();
  const { dari, sampai } = jendelaRal(periode, st.ral_hari);
  const besar = (l: string[]) => l.map((x) => x.trim().toUpperCase());
  const biayaDipakai = SQL_DIPAKAI("status", "$2"), litDipakai = SQL_DIPAKAI("tipe", "$2");
  const [unggah, ral, biaya, lit] = await Promise.all([
    q<any>(`SELECT u.jenis, u.nama_berkas, u.jumlah_baris, u.diunggah_pada, COALESCE(a.nama, u.diunggah_oleh) AS oleh
              FROM penyelesaian_unggah u LEFT JOIN LATERAL (SELECT nama FROM app_user WHERE nik = u.diunggah_oleh LIMIT 1) a ON true
             WHERE u.periode = $1::date AND u.aktif`, [periode]),
    q<any>(`SELECT count(*)::int AS baris,
                   count(*) FILTER (WHERE start_date BETWEEN $2::date AND $3::date)::int AS dalam_jendela,
                   count(DISTINCT agreement_no) FILTER (WHERE start_date BETWEEN $2::date AND $3::date)::int AS kontrak,
                   count(*) FILTER (WHERE start_date IS NULL)::int AS tanpa_tanggal,
                   to_char(min(start_date), 'YYYY-MM-DD') AS min_tgl, to_char(max(start_date), 'YYYY-MM-DD') AS max_tgl
              FROM penyelesaian_ral WHERE unggah_id = ${UNGGAH_AKTIF("ral")}`, [periode, dari, sampai]),
    q<any>(`SELECT count(*)::int AS baris,
                   count(*) FILTER (WHERE ${biayaDipakai})::int AS terpakai,
                   count(DISTINCT agreement_no) FILTER (WHERE ${biayaDipakai})::int AS kontrak,
                   COALESCE(sum(amount) FILTER (WHERE ${biayaDipakai}), 0) AS nominal,
                   (SELECT COALESCE(json_object_agg(st, n), '{}') FROM (
                      SELECT COALESCE(status, '(kosong)') AS st, count(*) AS n FROM penyelesaian_biaya
                       WHERE unggah_id = ${UNGGAH_AKTIF("biaya")} GROUP BY 1) z) AS per_status
              FROM penyelesaian_biaya WHERE unggah_id = ${UNGGAH_AKTIF("biaya")}`, [periode, besar(st.status_biaya)]),
    q<any>(`SELECT count(*)::int AS baris,
                   count(*) FILTER (WHERE ${litDipakai})::int AS terpakai,
                   count(DISTINCT agreement_no) FILTER (WHERE ${litDipakai})::int AS kontrak,
                   (SELECT COALESCE(json_object_agg(t, rp), '{}') FROM (
                      SELECT upper(btrim(tipe)) AS t, sum(COALESCE(total_amount, 0)) AS rp FROM penyelesaian_litigasi
                       WHERE unggah_id = ${UNGGAH_AKTIF("litigasi")} AND ${litDipakai} GROUP BY 1) z) AS per_tipe
              FROM penyelesaian_litigasi WHERE unggah_id = ${UNGGAH_AKTIF("litigasi")}`, [periode, besar(st.tipe_litigasi)]),
  ]);
  const u = (j: string) => unggah.find((x) => x.jenis === j) ?? null;
  return {
    jendela: { dari, sampai }, dipakai: { status_biaya: st.status_biaya, tipe_litigasi: st.tipe_litigasi },
    ral: { unggah: u("ral"), ...ral[0] },
    biaya: { unggah: u("biaya"), ...biaya[0] },
    litigasi: { unggah: u("litigasi"), ...lit[0] },
  };
}

export type StatusNama = "dipetakan" | "cocok" | "cabang" | "eksternal" | "ganda" | "tidak_dikenal" | "eksternal_baru";
const PERLU: StatusNama[] = ["ganda", "tidak_dikenal", "eksternal_baru"];

/**
 * Status tiap nama collector RAL (jendela periode), memakai aturan yang sama
 * dengan mesin hitung (lib/collector.ts). Nama yang dipakai beberapa karyawan
 * diputuskan per cabang, jadi satu nama bisa punya lebih dari satu penerima.
 */
export async function cekNamaCollector(periode: string) {
  const { dari, sampai } = jendelaRal(periode, (await muatSetting()).ral_hari);
  const [rows, eks, cocok] = await Promise.all([
    q<any>(
      `SELECT norm_nama(collector_name) AS nama_norm, min(collector_name) AS nama, collection_group AS cg,
              bool_or(upper(ral_type) = 'EXTERNAL') AS ada_eksternal, bool_or(upper(ral_type) <> 'EXTERNAL') AS ada_internal,
              array_agg(DISTINCT agreement_no) AS kontrak, string_agg(DISTINCT vendor_name, ', ') AS vendor
         FROM penyelesaian_ral
        WHERE unggah_id = ${UNGGAH_AKTIF("ral")} AND start_date BETWEEN $2::date AND $3::date AND norm_nama(collector_name) IS NOT NULL
        GROUP BY 1, 3`, [periode, dari, sampai]),
    q<any>(`SELECT nama_norm FROM collector_eksternal`),
    muatPencocok(),
  ]);
  const terdaftar = new Set(eks.map((e) => e.nama_norm));
  const perNama = new Map<string, any[]>();
  for (const x of rows) perNama.set(x.nama_norm, [...(perNama.get(x.nama_norm) ?? []), x]);

  const jumlah = (l: any[]) => new Set(l.flatMap((x) => x.kontrak)).size;
  const hasil = [...perNama].map(([namaNorm, isi]) => {
    const nama: string = isi[0].nama;
    const tiap = isi.map((x) => ({ x, c: cocok.cocokkan(nama, x.cg) }));
    const buntu = tiap.filter((t) => !t.c.nik).map((t) => t.x);
    const adaEksternal = isi.some((x) => x.ada_eksternal), adaInternal = isi.some((x) => x.ada_internal);
    const status: StatusNama = terdaftar.has(namaNorm) ? "eksternal"
      : !buntu.length ? tiap.some((t) => t.c.cara === "peta") ? "dipetakan" : tiap.some((t) => t.c.cara === "cabang") ? "cabang" : "cocok"
      : tiap[0].c.calon.length > 1 ? "ganda" : adaEksternal && !adaInternal ? "eksternal_baru" : "tidak_dikenal";
    const penerima = new Map<string, any[]>();
    for (const t of tiap) if (t.c.nik) penerima.set(t.c.nik, [...(penerima.get(t.c.nik) ?? []), t.x]);
    const cabang = isi.map((x) => String(x.cg ?? "").replace(/^CG[_ ]+/i, "")).filter(Boolean).sort();
    const perlu = PERLU.includes(status);
    return {
      namaNorm, nama, status, cabang, adaEksternal, adaInternal,
      vendor: [...new Set(isi.map((x) => x.vendor).filter(Boolean))].join(", ") || null,
      kontrak: jumlah(isi), kontrakPerlu: perlu ? jumlah(buntu) : 0,
      penerima: status === "eksternal" ? [] : [...penerima].map(([nik, l]) => ({ ...(cocok.karyawan(nik) ?? { nik, nama: nik, jabatan: null, cabang: null }), kontrak: jumlah(l) })),
      calon: tiap[0].c.calon as Karyawan[],
      saran: status === "tidak_dikenal" ? cocok.saran(nama, isi.map((x) => x.cg)) : null,
    };
  }).sort((a, b) => b.kontrak - a.kontrak || a.nama.localeCompare(b.nama));
  const perlu = hasil.filter((x) => PERLU.includes(x.status));
  return { nama: hasil, ringkas: { total: hasil.length, beres: hasil.length - perlu.length, perlu: perlu.length, kontrakPerlu: perlu.reduce((a, x) => a + x.kontrakPerlu, 0) } };
}
