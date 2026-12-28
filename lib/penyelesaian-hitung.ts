import { q, sql } from "./db";
import { sumberUntukPeriode } from "./arsip-mentah";
import { periodeBerjalan } from "./hitung-indikator";
import { RAL_HARI, jendelaRal, lunasMulai, rapikanAlasan, tglGaring } from "./penyelesaian-aturan";
import { muatPencocok } from "./collector";
import { daftarTahap } from "./penyelesaian-tahap";
import { namaTahap, rentangTgl } from "./format";

/**
 * Mesin Insentif Penyelesaian (Tarik & Lunas) — SE KPI Rev 26 bagian B/C/D/E.
 *
 * Alur per periode:
 *  1. Populasi dari LOC periode itu: OD Movement "Lunas", atau unit yang ditarik
 *     DI periode itu — OD Movement Tarik maupun yang sudah Inventory, asalkan
 *     Tanggal Tarik jatuh antara tanggal 1 dan akhir bulan periode.
 *  2. Skema: WO (status_wo_awal terisi) → D; OVD awal bulan ≤ 30 → B; selain itu C.
 *     Angsuran ke awal bulan ≥ 7 → "ge7", 1–6 → "1_6". R4/HE = mobil, R2 = motor.
 *  3. Penerima dari RAL dalam jendela (tgl 1 − ral_hari s.d. EOM): RAL terbaru.
 *     RAL terbaru eksternal → karyawan di RAL internal sebelumnya, porsi sesuai
 *     pengaturan (sementara 50%). Nama + Collection Group → NIK
 *     (lib/collector.ts).
 *  4. Syarat: Lunas wajib status kontrak di daftar (RRD/EXP); biaya Reason
 *     pihak ketiga (mis. Pendampingan) → tidak berhak (E.2k). Klaim asuransi
 *     (E.2h) dan potong funding (E.2i) juga tidak berhak.
 *  5. Jumlah kontrak progresif per PIC × kendaraan (B, C, D ikut dihitung).
 *     Pita = dari total; bila jumlah kategori Angke-nya sendiri belum mencapai
 *     pita itu, tarif Angke ≥7 yang dipakai (E.2a).
 *  6. Lunas: % × nilai pelunasan (Cash In), dibatasi maksimal; pelunasan khusus
 *     dikali rasio Cash In / OSP (E.2j). Tarik: nominal tetap.
 *  7. PD (Collection Score) ≥ ambang → tambahan (B/C).
 *  8. OVD ≥ 121 atau WO dengan biaya (selain Reason yang dikecualikan, mis.
 *     Mobilisasi) → faktor 75/50/40/30% menurut nominal biaya (E.2d).
 *  9. Porsi penerima (100% atau porsi RAL internal) dikenakan terakhir.
 *
 * Hasilnya disimpan per tahap pembayaran. Tahap tengah bulan hanya memuat
 * kontrak yang tanggalnya (Tarik: Tanggal Tarik, Lunas: Tanggal Value Terakhir
 * Bulan Ini) di dalam range dan memakai pita terendah, karena progresif baru
 * dihitung setelah EOM. Tahap 0 (akhir bulan) memuat seluruh kontrak.
 */

export type Setting = {
  porsi_internal_eksternal: number; pd_ambang: number; pd_tambahan: number;
  reason_tidak_dihitung: string[]; reason_gugur: string[];
  litigasi_sebagai_biaya: "biaya" | "budget" | "keduanya" | "tidak";
  ovd_biaya_min: number; status_lunas: string[]; tipe_lunas_khusus: string[];
  /** Pelunasan sebelum tanggal 1 periode tidak dihitung. Bila false, batasnya lunas_mulai. */ lunas_otomatis: boolean;
  lunas_mulai: string;
  /** Start Date RAL dipakai mulai sekian hari sebelum tanggal 1. */ ral_hari: number;
  /** Status di berkas Biaya yang dihitung. */ status_biaya: string[];
  /** Tipe di berkas Litigasi yang dihitung. */ tipe_litigasi: string[];
  /** OVD awal di bawah ini ditandai "cek SP percepatan" (E.2c); 0 = tanpa tanda. */ ovd_sp: number;
};
/** Insentif penyelesaian mulai dihitung sistem sejak 1 Desember 2026. */
const LUNAS_MULAI = "2026-12-01";
const OVD_SP = 15;
/**
 * Batas OVD SP percepatan (E.2c) bila kontrak h perlu dicek, selain itu NULL.
 * Dibaca langsung dari pengaturan, jadi perubahannya berlaku tanpa hitung ulang.
 */
export const SQL_BATAS_SP = `(SELECT b.n FROM (SELECT COALESCE((SELECT (nilai->>'ovd_sp')::int FROM penyelesaian_setting WHERE id = 1), ${OVD_SP}) AS n) b
  WHERE h.berhak AND h.skema = 'B' AND COALESCE(h.ovd_awal, 0) < b.n)`;
type Tarif = { skema: string; kategori: string; angke: string | null; kendaraan: string; batas_min: number | null; batas_max: number | null;
  rasio: string | null; persen: number | null; maks: number | null; nominal: number | null };
type Faktor = { kendaraan: string; biaya_min: number | null; biaya_max: number | null; faktor: number };

const num = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));
const up = (s: any) => String(s ?? "").trim().toUpperCase();

export async function muatSetting(): Promise<Setting> {
  const [r] = await q<any>(`SELECT nilai FROM penyelesaian_setting WHERE id = 1`);
  const v = r.nilai;
  return {
    ...v, lunas_otomatis: v.lunas_otomatis ?? true, lunas_mulai: v.lunas_mulai ?? LUNAS_MULAI, ovd_sp: v.ovd_sp ?? OVD_SP,
    ral_hari: v.ral_hari ?? RAL_HARI, status_biaya: v.status_biaya ?? ["Finish", "Submit"], tipe_litigasi: v.tipe_litigasi ?? ["Biaya", "Budget"],
  };
}
export async function muatTarif() {
  const [tarif, faktor] = await Promise.all([
    q<any>(`SELECT * FROM penyelesaian_tarif ORDER BY skema, kategori, angke NULLS FIRST, kendaraan, urutan`),
    q<any>(`SELECT * FROM penyelesaian_faktor_biaya ORDER BY kendaraan, urutan`),
  ]);
  const n = (r: any) => ({ ...r, batas_min: num(r.batas_min), batas_max: num(r.batas_max), persen: num(r.persen), maks: num(r.maks), nominal: num(r.nominal) });
  return {
    tarif: tarif.map(n) as (Tarif & { id: number; urutan: number })[],
    faktor: faktor.map((r: any) => ({ ...r, biaya_min: num(r.biaya_min), biaya_max: num(r.biaya_max), faktor: Number(r.faktor) })) as (Faktor & { id: number; urutan: number })[],
  };
}

/** Nilai kolom ada di daftar pengaturan (array huruf besar), tanpa melihat kapital dan spasi tepi. */
export const SQL_DIPAKAI = (kolom: string, daftar: string) => `upper(btrim(${kolom})) = ANY(${daftar}::text[])`;

/** "60% - <70%" → 60 */
const batasBawahPd = (s: any) => { const m = /(\d+(?:[.,]\d+)?)\s*%/.exec(String(s ?? "")); return m ? Number(m[1].replace(",", ".")) : null; };
const dalam = (v: number, min: number | null, max: number | null) => (min === null || v >= min) && (max === null || v <= max);
const dalamRp = (v: number, min: number | null, max: number | null) => (min === null || v >= min) && (max === null || v < max);

/** Hari terakhir bulan periode (YYYY-MM-01 → YYYY-MM-28..31). */
const akhirBulan = (periode: string) => { const [y, m] = periode.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

/**
 * Populasi penyelesaian. Unit yang sudah masuk Inventory tetap dihitung sebagai
 * penarikan selama Tanggal Tarik-nya di periode ini; tanggal di luar periode
 * berarti sudah menjadi hak bulan lain.
 */
const SQL_POPULASI = (awal: string, akhir: string) => `(od_movement = 'Lunas' OR (
  (od_movement = 'Tarik' OR od_movement ILIKE 'invent%' OR contract_status_hari = 'INV' OR status_asset_harian ILIKE 'invent%')
  AND tgl_tarik BETWEEN ${awal}::date AND ${akhir}::date))`;

/**
 * Kolom kustom dibaca lewat jsonb: belum tentu ada di LOC WO (disalin saat
 * tarikan WO berikutnya) maupun di arsip EOM lama.
 */
const KOLOM_UNIT = `d.customers_id::text AS cust, to_jsonb(d)->>'norangka' AS rangka, to_jsonb(d)->>'nomesin' AS mesin,
            to_char(d.tgl_cair, 'YYYY-MM-DD') AS tgl_cair`;
const KOLOM_KLAIM = `to_jsonb(d)->>'claimdate' AS klaim, left(to_jsonb(d)->>'tgl_value_akhir_ini', 10) AS tgl_value`;

const nomorUnit = (s: any) => up(s).replace(/[^A-Z0-9]/g, "");
/** Tanggal klaim yang benar-benar terisi; "-" dan tanggal kosong bawaan sistem diabaikan. */
export const tglKlaim = (s: any): string | null => { const t = String(s ?? "").trim(); return !/\d/.test(t) || /^(0001|1900)-/.test(t) ? null : t.slice(0, 10); };

export type Unit = { ag: string; cust: string | null; rangka: string | null; mesin: string | null; tgl_cair: string | null };
/**
 * Potong funding: unit yang sama (customer + nomor rangka + nomor mesin) muncul
 * lagi sebagai kontrak lain yang cair di periode ini. Urutan rangka/mesin
 * diabaikan karena API mengisi keduanya terbalik pada kontrak baru. Bila hanya
 * salah satu nomor yang sama, hasilnya "mirip": diperiksa orang, tidak digugurkan.
 */
export function pencariFunding(cair: Unit[]) {
  const per = new Map<string, (Unit & { r: string; m: string })[]>();
  for (const c of cair) {
    const r = nomorUnit(c.rangka), m = nomorUnit(c.mesin);
    if (!c.cust || !r || !m) continue;
    if (!per.has(c.cust)) per.set(c.cust, []);
    per.get(c.cust)!.push({ ...c, r, m });
  }
  return (k: Unit): { jenis: "sama" | "mirip"; kontrak: string; tgl: string } | null => {
    const r = nomorUnit(k.rangka), m = nomorUnit(k.mesin);
    if (!k.cust || !r || !m) return null;
    let mirip: Unit | null = null;
    for (const c of per.get(k.cust) ?? []) {
      if (c.ag === k.ag || (k.tgl_cair && c.tgl_cair! < k.tgl_cair)) continue;
      if ((c.r === r && c.m === m) || (c.r === m && c.m === r)) return { jenis: "sama", kontrak: c.ag, tgl: c.tgl_cair! };
      if ([r, m].includes(c.r) || [r, m].includes(c.m)) mirip = c;
    }
    return mirip ? { jenis: "mirip", kontrak: mirip.ag, tgl: mirip.tgl_cair! } : null;
  };
}

/** Perhitungan ditolak karena keadaan periode, bukan gangguan server. */
export class TidakBisaDihitung extends Error {}

/**
 * Data hidup selalu berisi bulan berjalan. Memakainya untuk bulan lampau akan
 * memasukkan pelunasan bulan lain, jadi bulan lampau wajib lewat arsip EOM.
 */
export async function pastikanBisaDihitung(periode: string) {
  const [r] = await q<any>(
    `SELECT EXISTS (SELECT 1 FROM arsip_mentah_batch WHERE periode = $1::date AND status = 'published') AS arsip`, [periode]);
  if (!r?.arsip && periode !== periodeBerjalan()) throw new TidakBisaDihitung("Data EOM periode ini belum diterbitkan di Arsip Data Mentah, jadi belum bisa dihitung ulang.");
}

export type HasilHitung = { kontrak: number; berhak: number; total: number; pic: number; catatan: string[] };

/**
 * PIC yang sudah mengajukan terkunci: angkanya sedang atau sudah diputuskan HO,
 * jadi hitung ulang melewati mereka. `bukaNik` membuka satu PIC, dipakai saat
 * HO menolak salah satu kontrak pengajuan akhir bulan.
 */
const SQL_TERKUNCI = (b: string, buka: string) => `EXISTS (SELECT 1 FROM penyelesaian_pengajuan g
  WHERE g.periode = $1::date AND g.nik = ${b}.nik AND g.tahap = ${b}.tahap AND g.status <> 'estimasi' AND NOT (g.tahap = 0 AND g.nik IS NOT DISTINCT FROM ${buka}::text))`;

export async function hitungPenyelesaian(periode: string, bukaNik: string | null = null): Promise<HasilHitung> {
  const [st, { tarif, faktor }] = await Promise.all([muatSetting(), muatTarif()]);
  const { dari, sampai } = jendelaRal(periode, st.ral_hari);
  const mulaiLunas = lunasMulai(periode, st);
  const catatan: string[] = [];
  const eom = akhirBulan(periode);

  await pastikanBisaDihitung(periode);

  // 1. Populasi LOC (data hidup atau arsip EOM periode itu).
  const sumber = await sumberUntukPeriode(periode);
  const params: unknown[] = [];
  const dariSql = sumber.ekspresiDari(params);
  const pAwal = `$${params.push(periode)}`, pAkhir = `$${params.push(eom)}`;
  const loc: any[] = await q<any>(
    `SELECT norm_agreement(agreement_no::text) AS ag, product, od_movement, contract_status_hari,
            ovd_awal_bulan, angke_awal_bulan, NULLIF(cash_in::text, '')::numeric AS cash_in,
            outstanding_principal, collectionscore, tipe_lunas, status_wo_awal, to_char(tgl_tarik, 'YYYY-MM-DD') AS tgl_tarik,
            ${KOLOM_UNIT}, ${KOLOM_KLAIM}
       FROM ${dariSql} d
      WHERE ${SQL_POPULASI(pAwal, pAkhir)}`, params);
  if (!loc.length) catatan.push("Tidak ada kontrak Tarik/Lunas di data LOC periode ini.");

  // Kontrak yang cair di periode ini, pembanding potong funding (E.2i).
  const pCair: unknown[] = [];
  const cairSql = sumber.ekspresiDari(pCair);
  const cAwal = `$${pCair.push(periode)}`, cAkhir = `$${pCair.push(eom)}`;
  const cair = await q<Unit>(
    `SELECT norm_agreement(d.agreement_no::text) AS ag, ${KOLOM_UNIT} FROM ${cairSql} d
      WHERE d.tgl_cair BETWEEN ${cAwal}::date AND ${cAkhir}::date`, pCair);
  if (!cair.some((c) => nomorUnit(c.rangka) && nomorUnit(c.mesin))) catatan.push("Tidak ada kontrak cair periode ini yang memuat Nomor Rangka dan Nomor Mesin — potong funding belum terperiksa.");
  const funding = pencariFunding(cair);

  // Kontrak WO dari LOC khusus WO (tab WO di Data API) → skema D. Arsip EOM
  // belum memuat WO, jadi untuk bulan yang sudah diarsipkan dipakai kontrak WO
  // dari hitungan terakhir periode itu — kalau tidak, skema D hilang.
  if (!sumber.arsip) {
    const wo = await q<any>(
      `SELECT norm_agreement(agreement_no::text) AS ag, product, od_movement, contract_status_hari,
              ovd_awal_bulan, angke_awal_bulan, NULLIF(cash_in::text, '')::numeric AS cash_in,
              outstanding_principal, collectionscore, tipe_lunas, COALESCE(status_wo_awal, 'WO') AS status_wo_awal,
              to_char(tgl_tarik, 'YYYY-MM-DD') AS tgl_tarik, ${KOLOM_UNIT}, ${KOLOM_KLAIM}
         FROM data_mentah_wo d WHERE ${SQL_POPULASI("$1", "$2")}`, [periode, eom]);
    const [{ ada }] = await q<any>(`SELECT EXISTS (SELECT 1 FROM data_mentah_wo) AS ada`);
    if (!ada) catatan.push("Data LOC WO belum ditarik (Data API › WO) — skema D belum terhitung.");
    else if (!wo.length) catatan.push("LOC WO tidak memuat penyelesaian (Tarik/Inventory di periode ini, atau Lunas).");
    const sudah = new Set(wo.map((w: any) => w.ag));
    loc.splice(0, loc.length, ...loc.filter((d: any) => !sudah.has(d.ag)), ...wo);
  } else {
    const wo = await q<any>(
      `SELECT agreement_no AS ag, produk AS product, od_movement, status_kontrak AS contract_status_hari,
              ovd_awal AS ovd_awal_bulan, angke_awal AS angke_awal_bulan, cash_in, osp AS outstanding_principal,
              collection_score AS collectionscore, NULL AS tipe_lunas, 'WO' AS status_wo_awal, to_char(tgl_tarik, 'YYYY-MM-DD') AS tgl_tarik,
              tgl_klaim AS klaim, funding_kontrak, funding_tgl, to_char(tanggal, 'YYYY-MM-DD') AS tgl_value
         FROM penyelesaian_hasil WHERE periode = $1::date AND tahap = 0 AND skema = 'D' AND od_movement IS NOT NULL`, [periode]);
    const sudah = new Set(loc.map((d: any) => d.ag));
    const tambah = wo.filter((w: any) => !sudah.has(w.ag));
    loc.push(...tambah);
    catatan.push(tambah.length ? `${tambah.length} kontrak WO memakai data hitungan terakhir periode ini.` : "Arsip EOM tidak memuat WO — skema D belum terhitung.");
  }

  // 2. Data unggahan aktif periode ini.
  const unggah = async (j: string) => (await q<any>(`SELECT id FROM penyelesaian_unggah WHERE jenis = $1 AND periode = $2::date AND aktif`, [j, periode]))[0]?.id ?? null;
  const [idRal, idBiaya, idLit] = await Promise.all([unggah("ral"), unggah("biaya"), unggah("litigasi")]);
  if (!idRal) catatan.push("Data RAL periode ini belum diunggah — penerima tidak bisa ditentukan.");
  const ral = idRal ? await q<any>(
    `SELECT agreement_no AS ag, collector_name, collection_group AS cg, norm_nama(collector_name) AS nn, upper(ral_type) AS tipe, upper(ral_status) AS status, to_char(start_date, 'YYYY-MM-DD') AS start_date, ral_no
       FROM penyelesaian_ral WHERE unggah_id = $1 AND start_date BETWEEN $2::date AND $3::date
      ORDER BY penyelesaian_ral.agreement_no, penyelesaian_ral.start_date DESC, ral_no DESC`, [idRal, dari, sampai]) : [];
  const biaya = idBiaya ? await q<any>(
    `SELECT agreement_no AS ag, tipe_biaya, reason, amount FROM penyelesaian_biaya
      WHERE unggah_id = $1 AND ${SQL_DIPAKAI("status", "$2")}`, [idBiaya, st.status_biaya.map(up)]) : [];
  const lit = idLit ? await q<any>(
    `SELECT agreement_no AS ag, tipe, total_amount FROM penyelesaian_litigasi WHERE unggah_id = $1 AND ${SQL_DIPAKAI("tipe", "$2")}`, [idLit, st.tipe_litigasi.map(up)]) : [];

  // 3. Nama → NIK.
  const [pencocok, eks, tolakan] = await Promise.all([
    muatPencocok(),
    q<any>(`SELECT nama_norm FROM collector_eksternal`),
    // Kontrak yang ditolak saat validasi keluar dari hitungan, termasuk dari
    // jumlah progresif — kalau tidak, ia tetap menaikkan tarif kontrak lain.
    q<any>(`SELECT agreement_no, alasan FROM penyelesaian_validasi WHERE periode = $1::date AND keputusan = 'tolak'`, [periode]),
  ]);
  const mTolak = new Map<string, string | null>(tolakan.map((r: any) => [r.agreement_no, r.alasan]));
  const sEks = new Set(eks.map((r: any) => r.nama_norm));
  const nikDari = (r: any): { nik: string | null; alasan: string | null } => {
    if (!r.nn) return { nik: null, alasan: "nama collector kosong" };
    const { nik, calon } = pencocok.cocokkan(r.collector_name, r.cg);
    if (nik) return { nik, alasan: null };
    return { nik: null, alasan: calon.length > 1 ? `nama collector "${r.nn}" dipakai ${calon.length} karyawan dan tidak bisa dipastikan dari ${r.cg ?? "cabangnya"} — petakan di Data Penyelesaian` : `nama collector "${r.nn}" belum dikenali — petakan di Data Penyelesaian` };
  };
  const ralPer = new Map<string, any[]>();
  for (const r of ral) { if (!ralPer.has(r.ag)) ralPer.set(r.ag, []); ralPer.get(r.ag)!.push(r); }
  const biayaPer = new Map<string, any[]>();
  for (const b of biaya) { if (!biayaPer.has(b.ag)) biayaPer.set(b.ag, []); biayaPer.get(b.ag)!.push(b); }
  const litPer = new Map<string, { biaya: number; budget: number; semua: number }>();
  for (const l of lit) { const v = litPer.get(l.ag) ?? { biaya: 0, budget: 0, semua: 0 }, rp = Number(l.total_amount) || 0; v.semua += rp; if (up(l.tipe) === "BIAYA") v.biaya += rp; else if (up(l.tipe) === "BUDGET") v.budget += rp; litPer.set(l.ag, v); }

  const reasonGugur = new Set(st.reason_gugur.map(up));
  const reasonLewat = new Set(st.reason_tidak_dihitung.map(up));
  const statusLunas = new Set(st.status_lunas.map(up));
  const khusus = new Set(st.tipe_lunas_khusus.map(up));

  // 4. Bentuk baris per kontrak (belum bertarif).
  type Baris = Record<string, any>;
  const baris: Baris[] = loc.map((d) => {
    const b: Baris = {
      agreement_no: d.ag, produk: d.product, kategori: d.od_movement === "Lunas" ? "lunas" : "tarik",
      tgl_tarik: d.od_movement === "Lunas" ? null : d.tgl_tarik, od_movement: d.od_movement, status_kontrak: d.contract_status_hari,
      ovd_awal: num(d.ovd_awal_bulan), angke_awal: num(d.angke_awal_bulan), cash_in: num(d.cash_in), osp: num(d.outstanding_principal),
      collection_score: d.collectionscore, kendaraan: ["R4", "HE", "HET"].includes(up(d.product)) ? "mobil" : "motor",
      berhak: true, alasan: [] as string[], porsi: 100, tipe_lunas: d.tipe_lunas,
    };
    b.tahap = 0; b.tanggal = b.kategori === "tarik" ? d.tgl_tarik : d.tgl_value;
    b.skema = d.status_wo_awal ? "D" : (b.ovd_awal ?? 0) <= 30 ? "B" : "C";
    b.angke = (b.angke_awal ?? 0) >= 7 ? "ge7" : "1_6";
    const tolak = (t: string) => { b.berhak = false; b.alasan.push(t); };

    if (b.kategori === "lunas" && !statusLunas.has(up(d.contract_status_hari))) tolak(`status kontrak ${d.contract_status_hari ?? "kosong"} bukan ${st.status_lunas.join("/")}`);

    if (b.kategori === "lunas" && b.tanggal && b.tanggal < mulaiLunas) tolak(`Pelunasan < ${tglGaring(mulaiLunas)}`);

    b.tgl_klaim = tglKlaim(d.klaim);
    if (b.tgl_klaim) tolak("Kontrak Klaim Asuransi");
    const f = d.funding_kontrak ? { jenis: "sama", kontrak: d.funding_kontrak, tgl: d.funding_tgl } : funding(d);
    if (f?.jenis === "sama") { b.funding_kontrak = f.kontrak; b.funding_tgl = f.tgl; tolak("Kontrak Potong Funding"); }
    else if (f) b.alasan.push(`catatan: cek potong funding, nomor rangka/mesin mirip kontrak baru ${f.kontrak}`);

    // Penerima dari RAL.
    const rs = ralPer.get(b.agreement_no) ?? [];
    const isEks = (r: any) => r.tipe === "EXTERNAL" || sEks.has(r.nn);
    if (!rs.length) tolak("Tidak ada RAL dalam periode perhitungan");
    else {
      const terakhir = rs[0];
      let pakai = terakhir;
      if (isEks(terakhir)) {
        const intl = rs.find((r) => !isEks(r));
        if (!intl) { pakai = null; tolak("Hanya RAL eksternal — tidak ada RAL internal"); }
        else { pakai = intl; b.porsi = st.porsi_internal_eksternal; b.peran_penerima = "internal_porsi"; }
      } else b.peran_penerima = "internal";
      if (pakai) {
        b.nama_collector = pakai.collector_name;
        b.ral_no = pakai.ral_no; b.ral_status = pakai.status; b.ral_tanggal = pakai.start_date;
        const { nik, alasan } = nikDari(pakai);
        b.nik = nik;
        if (!nik) tolak(alasan!);
        if (b.kategori === "tarik" && !["REPOSSESSED", "ACTIVE"].includes(pakai.status)) b.alasan.push(`catatan: status RAL ${pakai.status}`);
      }
    }

    // Biaya & litigasi.
    let nominalBiaya = 0;
    for (const x of biayaPer.get(b.agreement_no) ?? []) {
      const rsn = up(x.reason === "-" ? "" : x.reason);
      if (reasonGugur.has(rsn)) { tolak(`Biaya Pihak Ketiga (${x.reason})`); continue; }
      if (reasonLewat.has(rsn)) continue;
      nominalBiaya += Number(x.amount) || 0;
    }
    const l = litPer.get(b.agreement_no);
    if (l && st.litigasi_sebagai_biaya !== "tidak") {
      nominalBiaya += st.litigasi_sebagai_biaya === "biaya" ? l.biaya : st.litigasi_sebagai_biaya === "budget" ? l.budget : l.semua;
    }
    b.nominal_biaya = nominalBiaya;
    return b;
  });

  // Tahap tengah bulan disalin sebelum tarif dihitung. Penolakan HO di tahap itu
  // dibaca dari penyelesaian_validasi, tidak mengubah tarif kontrak lain. Setelah
  // EOM terbit, tahap yang belum diajukan dilebur ke akhir bulan.
  const tahapan = sumber.arsip ? [] : await daftarTahap(periode);
  const tengah = tahapan.flatMap((t) => baris.filter((b) => b.tanggal && b.tanggal >= t.dari && b.tanggal <= t.sampai)
    .map((b): Baris => ({ ...b, tahap: t.tahap, alasan: [...b.alasan] })));
  for (const b of baris) if (mTolak.has(b.agreement_no)) { b.berhak = false; b.alasan.push(`ditolak saat validasi: ${mTolak.get(b.agreement_no) ?? "tanpa keterangan"}`); }

  // 5. Progresif per NIK × kendaraan (hanya kontrak yang lolos syarat).
  const kunci = (b: Baris, a?: string) => `${b.nik}|${b.kendaraan}${a ? "|" + a : ""}`;
  const jml = new Map<string, number>();
  for (const b of baris) if (b.berhak && b.nik) {
    jml.set(kunci(b), (jml.get(kunci(b)) ?? 0) + 1);
    if (b.skema !== "D") jml.set(kunci(b, b.skema + b.angke), (jml.get(kunci(b, b.skema + b.angke)) ?? 0) + 1);
  }
  const cariBC = (skema: string, angke: string, kend: string, kat: string, n: number) =>
    tarif.find((t) => t.skema === skema && t.angke === angke && t.kendaraan === kend && t.kategori === kat && dalam(n, t.batas_min, t.batas_max));
  const label = (t: Tarif | undefined) => (t ? `${t.batas_min ?? 0}${t.batas_max === null ? "+" : t.batas_max === t.batas_min ? "" : "–" + t.batas_max}` : "—");

  // 6–9. Tarif dan nominal.
  for (const b of [...baris, ...tengah]) {
    if (!b.berhak || !b.nik) { b.insentif_akhir = 0; continue; }
    b.jml_progresif = b.tahap ? null : jml.get(kunci(b)) ?? 0;
    let t: Tarif | undefined;
    if (b.skema === "D") {
      const rec = b.cash_in ?? 0;
      if (b.kategori === "tarik") t = tarif.find((x) => x.skema === "D" && x.kategori === "tarik" && x.kendaraan === b.kendaraan && dalamRp(rec, x.batas_min, x.batas_max));
      else {
        const r = b.osp ? rec / b.osp : 1;
        const ras = r > 1 ? "gt_osp" : r >= 0.5 ? "ge50" : "lt50";
        t = tarif.find((x) => x.skema === "D" && x.kategori === "lunas" && x.kendaraan === b.kendaraan && x.rasio === ras && dalamRp(rec, x.batas_min, x.batas_max));
      }
      b.band = t ? `recovery ${t.batas_min === null ? "<" : "≥"} ${((t.batas_min ?? t.batas_max)! / 1e6).toLocaleString("id-ID")} jt${t.rasio ? " · " + t.rasio : ""}` : "—";
    } else {
      const n = b.tahap ? 1 : b.jml_progresif;
      const pitaTotal = cariBC(b.skema, "ge7", b.kendaraan, b.kategori, n);
      const nSendiri = b.tahap ? 1 : jml.get(kunci(b, b.skema + b.angke)) ?? 0;
      const pitaSendiri = cariBC(b.skema, b.angke, b.kendaraan, b.kategori, nSendiri);
      // E.2a: pita dari total; Angke 1–6 hanya dipakai bila kategorinya sendiri mencapai pita yang sama.
      if (b.angke === "1_6" && pitaSendiri && pitaTotal && label(pitaSendiri) === label(pitaTotal)) { t = pitaSendiri; b.tarif_dipakai = `${b.skema} Angke 1–6`; }
      else { t = pitaTotal; b.tarif_dipakai = `${b.skema} Angke ≥7${b.angke === "1_6" ? " (E.2a)" : ""}`; }
      b.band = label(t);
    }
    if (!t) { b.berhak = false; b.alasan.push("tarif tidak ditemukan untuk kombinasi ini"); b.insentif_akhir = 0; continue; }
    b.tarif_dipakai ??= `${b.skema} ${b.kategori}`;
    b.persen = t.persen; b.maks = t.maks;
    if (b.kategori === "tarik") { b.dasar = null; b.insentif_awal = t.nominal ?? 0; }
    else {
      b.dasar = b.cash_in ?? 0;
      if (!b.cash_in) b.alasan.push("catatan: Cash In kosong");
      const v = ((t.persen ?? 0) / 100) * (b.cash_in ?? 0);
      b.insentif_awal = t.maks !== null ? Math.min(v, t.maks) : v;
    }
    let nilai = b.insentif_awal;
    if (b.kategori === "lunas" && b.skema !== "D" && b.osp && khusus.has(up(b.tipe_lunas))) {
      b.rasio_khusus = Math.min(1, (b.cash_in ?? 0) / b.osp);
      nilai *= b.rasio_khusus;
    }
    // Faktor biaya (121 UP & WO).
    if (b.nominal_biaya > 0 && (b.skema === "D" || (b.ovd_awal ?? 0) >= st.ovd_biaya_min)) {
      const f = faktor.find((x) => x.kendaraan === b.kendaraan && (x.biaya_min === null || b.nominal_biaya > x.biaya_min) && (x.biaya_max === null || b.nominal_biaya <= x.biaya_max));
      b.faktor_biaya = f ? f.faktor : 100;
      nilai *= b.faktor_biaya / 100;
    }
    // PD tambahan (B/C).
    const pd = batasBawahPd(b.collection_score);
    b.tambahan_pd = b.skema !== "D" && pd !== null && pd >= st.pd_ambang ? st.pd_tambahan : 0;
    nilai += b.tambahan_pd;
    b.insentif_akhir = Math.round(nilai * (b.porsi / 100));
  }

  // Simpan (ganti hasil periode ini).
  const kol = ["agreement_no", "nik", "nama_collector", "peran_penerima", "kategori", "skema", "angke", "kendaraan", "produk", "ovd_awal", "angke_awal",
    "cash_in", "osp", "collection_score", "jml_progresif", "band", "tarif_dipakai", "dasar", "persen", "maks", "insentif_awal", "rasio_khusus",
    "tambahan_pd", "nominal_biaya", "faktor_biaya", "porsi", "insentif_akhir", "berhak", "alasan",
    "tgl_tarik", "od_movement", "status_kontrak", "ral_no", "ral_status", "ral_tanggal", "tgl_klaim", "funding_kontrak", "funding_tgl", "tahap", "tanggal", "dipilih"];
  const tipe: Record<string, string> = { ovd_awal: "int", angke_awal: "int", jml_progresif: "int", berhak: "boolean", tgl_tarik: "date", ral_tanggal: "date", tahap: "smallint", tanggal: "date", dipilih: "boolean" };
  const angka = new Set(["cash_in", "osp", "dasar", "persen", "maks", "insentif_awal", "rasio_khusus", "tambahan_pd", "nominal_biaya", "faktor_biaya", "porsi", "insentif_akhir"]);
  // Penolakan HO menghitung ulang pengajuan akhir bulan; pilihan kontrak PIC-nya dipertahankan.
  const lepas = new Set(bukaNik ? (await q<any>(`SELECT agreement_no FROM penyelesaian_hasil WHERE periode = $1::date AND tahap = 0 AND nik = $2 AND NOT dipilih`, [periode, bukaNik])).map((r: any) => r.agreement_no) : []);
  for (const b of baris) b.dipilih = !lepas.has(b.agreement_no);
  for (const b of tengah) b.dipilih = true;
  const data = [...baris, ...tengah].map((b) => Object.fromEntries(kol.map((k) => [k, k === "alasan" ? rapikanAlasan(b.alasan.join("; ")) : b[k] ?? null])));
  const [{ n: terkunci }] = await q<any>(`SELECT count(*)::int AS n FROM penyelesaian_pengajuan WHERE periode = $1::date AND status <> 'estimasi' AND NOT (tahap = 0 AND nik IS NOT DISTINCT FROM $2::text)`, [periode, bukaNik]);
  if (terkunci) catatan.push(`${terkunci} pengajuan yang sudah dikirim tidak diubah.`);
  for (const t of tahapan) {
    const isi = tengah.filter((b) => b.tahap === t.tahap && b.berhak && b.insentif_akhir > 0);
    catatan.push(`${namaTahap(t.tahap)} (${rentangTgl(t.dari, t.sampai)}): ${isi.length} kontrak, Rp${isi.reduce((a, b) => a + b.insentif_akhir, 0).toLocaleString("id-ID")}.`);
  }
  await sql.transaction([
    sql(`DELETE FROM penyelesaian_hasil h WHERE h.periode = $1::date AND NOT ${SQL_TERKUNCI("h", "$2")}`, [periode, bukaNik]),
    sql(`INSERT INTO penyelesaian_hasil (periode, ${kol.join(", ")})
         SELECT $1::date, ${kol.map((k) => "x." + k).join(", ")}
           FROM jsonb_to_recordset($2::jsonb) AS x(${kol.map((k) => `${k} ${tipe[k] ?? (angka.has(k) ? "numeric" : "text")}`).join(", ")})
          WHERE NOT ${SQL_TERKUNCI("x", "$3")}
            AND NOT EXISTS (SELECT 1 FROM penyelesaian_hasil a WHERE a.periode = $1::date AND a.agreement_no = x.agreement_no AND a.tahap = x.tahap)
            -- Tanggal bisa bergeser antar-tarikan; kontrak yang sudah diajukan di satu tahap tidak masuk tahap lain.
            AND NOT (x.tahap > 0 AND EXISTS (SELECT 1 FROM penyelesaian_hasil a JOIN penyelesaian_pengajuan g ON g.periode = a.periode AND g.nik = a.nik AND g.tahap = a.tahap AND g.status <> 'estimasi'
                                              WHERE a.periode = $1::date AND a.agreement_no = x.agreement_no AND a.dipilih AND a.tahap > 0 AND a.tahap <> x.tahap))`,
        [periode, JSON.stringify(data), bukaNik]),
  ]);
  // Sudah disetujui di tengah bulan, tetapi gugur, mengecil, atau hilang di data EOM.
  if (sumber.arsip) {
    const [x] = await q<any>(
      `SELECT count(*)::int AS n, COALESCE(sum(CASE WHEN h.id IS NULL THEN m.insentif_akhir ELSE h.lebih END), 0) AS rp
         FROM penyelesaian_hasil m
         JOIN penyelesaian_pengajuan g ON g.periode = m.periode AND g.nik = m.nik AND g.tahap = m.tahap AND g.status IN ('disetujui', 'dibayar')
         LEFT JOIN v_penyelesaian h ON h.periode = m.periode AND h.agreement_no = m.agreement_no AND h.tahap = 0
        WHERE m.periode = $1::date AND m.tahap > 0 AND m.berhak AND m.dipilih AND m.insentif_akhir > 0 AND (h.id IS NULL OR h.lebih > 0)
          AND NOT EXISTS (SELECT 1 FROM penyelesaian_validasi t WHERE t.periode = m.periode AND t.agreement_no = m.agreement_no AND t.tahap = m.tahap AND t.keputusan = 'tolak')`, [periode]);
    if (x?.n) catatan.push(`${x.n} kontrak kelebihan bayar Rp${Number(x.rp).toLocaleString("id-ID")} dari tahap tengah bulan; tidak dipotong otomatis.`);
  }
  const berhak = baris.filter((b) => b.berhak && b.insentif_akhir > 0);
  return {
    kontrak: baris.length, berhak: berhak.length, total: berhak.reduce((a, b) => a + b.insentif_akhir, 0),
    pic: new Set(berhak.map((b) => b.nik)).size, catatan,
  };
}

/**
 * Dipanggil setelah data ditarik, supaya tahap pembayaran terbuka sendiri dan
 * angkanya mengikuti data terbaru. Kegagalannya tidak boleh menggagalkan tarikan.
 */
export async function hitungPenyelesaianOtomatis() {
  try {
    const h = await hitungPenyelesaian(periodeBerjalan());
    return { berhak: h.berhak, total: h.total, pic: h.pic };
  } catch (e: any) {
    console.error("Hitung ulang penyelesaian otomatis gagal:", e);
    return { galat: String(e?.message ?? e) };
  }
}

/**
 * Status validasi efektif satu kontrak. Keputusan "valid" hanya berlaku untuk
 * nik & nominal yang dipotret; bila hasil hitung bergeser → cek_ulang.
 */
export const SQL_VALIDASI = `CASE
  WHEN v.keputusan = 'tolak' THEN 'ditolak'
  WHEN NOT h.berhak OR h.insentif_akhir <= 0 THEN 'tidak_berhak'
  WHEN v.keputusan IS NULL THEN 'menunggu'
  WHEN v.nominal = h.insentif_akhir AND v.nik = h.nik THEN 'valid'
  ELSE 'cek_ulang' END`;

/** Keputusan HO untuk satu baris hasil h. Penolakan di tahap tengah bulan ikut berlaku di akhir bulan. */
export const JOIN_VALIDASI = `LEFT JOIN LATERAL (SELECT * FROM penyelesaian_validasi z WHERE z.periode = h.periode AND z.agreement_no = h.agreement_no
  AND (z.tahap = h.tahap OR (h.tahap = 0 AND z.keputusan = 'tolak')) ORDER BY (z.keputusan = 'tolak') DESC, z.pada DESC LIMIT 1) v ON true`;

/** Rekap & rincian hasil untuk layar/ekspor. */
export async function muatHasil(periode: string) {
  const [rekap, rinci] = await Promise.all([
    q<any>(`SELECT h.nik, COALESCE(MAX(u.nama), MAX(h.nama_collector)) AS nama, MAX(u.jabatan) AS jabatan, MAX(u.cabang) AS cabang,
                   count(*) FILTER (WHERE h.insentif_akhir > 0)::int AS kontrak,
                   count(*) FILTER (WHERE h.kategori = 'tarik')::int AS tarik,
                   count(*) FILTER (WHERE h.kategori = 'lunas')::int AS lunas,
                   COALESCE(MAX(g.status), 'estimasi') AS status,
                   COALESCE(sum(h.insentif_akhir), 0) AS total
              FROM penyelesaian_hasil h
              LEFT JOIN app_user u ON u.nik = h.nik
              LEFT JOIN penyelesaian_pengajuan g ON g.periode = h.periode AND g.nik = h.nik AND g.tahap = 0
             WHERE h.periode = $1::date AND h.tahap = 0 AND h.nik IS NOT NULL AND h.berhak
             GROUP BY h.nik HAVING sum(h.insentif_akhir) > 0 ORDER BY total DESC`, [periode]),
    q<any>(`SELECT h.*, to_char(h.tgl_tarik, 'YYYY-MM-DD') AS tgl_tarik, to_char(h.ral_tanggal, 'YYYY-MM-DD') AS ral_tanggal,
                   to_char(h.tanggal, 'YYYY-MM-DD') AS tanggal, m.tahap::int AS tahap_ke, m.insentif_akhir AS tahap_nominal, COALESCE(mg.status, 'estimasi') AS tahap_status,
                   u.nama AS nama_karyawan, ${SQL_BATAS_SP} AS batas_sp, ${SQL_VALIDASI} AS validasi, v.alasan AS alasan_validasi, v.pada AS validasi_pada,
                   v.nominal AS nominal_validasi, CASE WHEN v.oleh IS NULL THEN NULL ELSE v.oleh || COALESCE(' - ' || p.nama, '') END AS validasi_oleh
              FROM v_penyelesaian h
              LEFT JOIN app_user u ON u.nik = h.nik
              LEFT JOIN penyelesaian_hasil m ON m.periode = h.periode AND m.agreement_no = h.agreement_no AND m.tahap > 0
              LEFT JOIN penyelesaian_pengajuan mg ON mg.periode = m.periode AND mg.nik = m.nik AND mg.tahap = m.tahap
              ${JOIN_VALIDASI}
              LEFT JOIN app_user p ON p.nik = v.oleh
             WHERE h.periode = $1::date AND h.tahap = 0 ORDER BY h.berhak DESC, h.insentif_akhir DESC, h.agreement_no`, [periode]),
  ]);
  const [info] = await q<any>(`SELECT max(dihitung_pada) AS dihitung_pada FROM penyelesaian_hasil WHERE periode = $1::date`, [periode]);
  for (const r of rinci) r.alasan = rapikanAlasan(r.alasan);
  return { rekap, rinci, dihitungPada: info?.dihitung_pada ?? null };
}
