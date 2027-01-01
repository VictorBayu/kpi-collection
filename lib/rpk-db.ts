import { q } from "./db";
import { HttpError, readSession } from "./auth";
import { petaSusunan } from "./menu-susunan";
import { muatSusunan } from "./menu-db";
import { potonganSyarat } from "./rumus";
import { AMBANG_PD, kebutuhanPenanda, TAMPILAN_BAWAAN, warnaSah, type SetelanTampilan } from "./rpk-penanda";
import { hariIniJakarta, gabungTata, kebutuhan, KUNCI_RPK, OPERATOR_RPK, type AturanRpk, type KelompokRpk, type KolomLoc, type KolomRpk, type Sel, type SetelanRiwayat, type TipeRpk } from "./rpk";

/** RPK diisi Atasan berjabatan BCH (BCH F, BCH FE, BCH ME, termasuk MIX). */
export const jabatanRpk = (jabatan: string | null | undefined) => /^BCH\b/i.test((jabatan ?? "").trim());

export type AksesRpk = { id: string; nik: string; nama: string; jabatan: string | null; bolehIsi: boolean; nasional: boolean; cabang: string | null; pilihan: string[] };

/** NIK yang didaftarkan admin untuk melihat RPK semua cabang. */
export async function nikNasional(nik: string): Promise<boolean> {
  try {
    return (await q(`SELECT 1 FROM rpk_nasional WHERE nik = $1`, [nik])).length > 0;
  } catch (e: any) {
    // Migrasi v57 belum dijalankan: login dan pengisian cabang tetap harus jalan.
    if (e?.code === "42P01") return false;
    throw e;
  }
}

/** Apakah menu RPK muncul bagi pengguna ini. */
export const menuRpk = async (u: { nik: string; peran: string; jabatan: string | null }) =>
  u.peran === "admin" || (u.peran === "atasan" && jabatanRpk(u.jabatan)) || nikNasional(u.nik);

/**
 * Hak membuka RPK, selalu dibaca dari database: cabang dan jabatan bisa
 * berubah sesudah login. BCH mengisi cabangnya sendiri. NIK nasional dan
 * admin melihat semua cabang tanpa bisa mengubah. BCH yang juga NIK nasional
 * mendapat keduanya.
 */
export async function aksesRpk(): Promise<AksesRpk> {
  const s = await readSession();
  if (!s) throw new HttpError(401, "Sesi berakhir. Masuk kembali untuk melanjutkan.");
  const [u] = await q<any>(
    `SELECT nik, nama, peran, jabatan, norm_wilayah(cabang) AS cabang FROM app_user WHERE id = $1 AND aktif AND suspended_at IS NULL`, [s.sub]);
  const bolehIsi = u?.peran === "atasan" && jabatanRpk(u.jabatan);
  const nasional = !!u && (u.peran === "admin" || await nikNasional(u.nik));
  if (!bolehIsi && !nasional) throw new HttpError(403, "Menu ini hanya untuk BCH cabang dan NIK yang diberi akses nasional.");
  if (petaSusunan(await muatSusunan()).get("rpk")?.aktif === false) throw new HttpError(403, "Menu ini sedang dinonaktifkan.");
  if (bolehIsi) return { id: s.sub, nik: u.nik, nama: u.nama, jabatan: u.jabatan, bolehIsi, nasional, cabang: u.cabang, pilihan: [] };
  const c = await q<{ cabang: string }>(
    `SELECT DISTINCT norm_wilayah(cabang) AS cabang FROM cabang_api WHERE aktif AND norm_wilayah(cabang) IS NOT NULL ORDER BY 1`);
  return { id: s.sub, nik: u.nik, nama: u.nama, jabatan: u.jabatan, bolehIsi, nasional, cabang: null, pilihan: c.map((x) => x.cabang) };
}

export async function daftarKolomRpk(): Promise<KolomRpk[]> {
  return q<KolomRpk>(
    `SELECT kode, label, asal, tipe, opsi, rumus, wajib, tampil, urutan, lebar
       FROM rpk_kolom ORDER BY (kode = '${KUNCI_RPK}') DESC, urutan, label`);
}

const TERSEMBUNYI = ["id", "ditarik_pada"];
const SINGKATAN = /\b(id|nik|ro|sp|wo|ovd|ptp|bch|spv|pic|kd|sa|tt|ral)\b/gi;

/**
 * Seluruh kolom hasil tarikan LOC. Dibaca dari susunan tabelnya, bukan hanya
 * dari CRUD Kolom API, karena sebagian kolom inti (mis. Model) tidak
 * terdaftar di sana. Labelnya mengikuti CRUD Kolom API bila ada. Kolom Turunan
 * (hasil olahan untuk insentif) tersimpan di tabel yang sama, tetapi bukan dari
 * API, jadi tidak ditawarkan.
 */
export async function katalogLoc(): Promise<KolomLoc[]> {
  const rows = await q<any>(
    `SELECT c.column_name AS kolom, c.data_type AS tipe, m.label
       FROM information_schema.columns c
       LEFT JOIN mentah_kolom m ON m.kolom = c.column_name AND COALESCE(m.sumber, 'api') = 'api'
      WHERE c.table_schema = 'public' AND c.table_name = 'data_mentah' AND NOT COALESCE(m.turunan, false) ORDER BY COALESCE(m.label, c.column_name)`);
  return rows.filter((r) => !TERSEMBUNYI.includes(r.kolom) && /^[a-z][a-z0-9_]{0,60}$/.test(r.kolom)).map((r) => ({
    kolom: r.kolom,
    label: r.label ?? r.kolom.replace(/_/g, " ").replace(/\b\w/g, (h: string) => h.toUpperCase()).replace(SINGKATAN, (h: string) => h.toUpperCase()),
    jenis: r.tipe === "date" ? "tanggal" : /int|numeric|double|real/.test(r.tipe) ? "angka" : "teks",
  }));
}

/** Aturan lama (sebelum v58) dan jumlah kolom yang dibekukan (bawaan 1, juga sebelum migrasi v57). */
export async function settingRpk(): Promise<{ aturan: AturanRpk; beku: number; riwayat: SetelanRiwayat | null; tampilan: SetelanTampilan; adaTampilan: boolean }> {
  const [r] = await q<any>(`SELECT to_jsonb(s) AS s FROM rpk_setting s WHERE id = 1`);
  return { aturan: r?.s?.aturan ?? { gabung: "dan", syarat: [] }, beku: r?.s?.beku ?? 1,
    // Kolomnya belum ada = migrasi v61 belum dijalankan; ada tetapi NULL = belum diatur, semua isian disimpan.
    riwayat: r?.s && "riwayat" in r.s ? { tanpa: [], loc: [], bulan: 12, ...r.s.riwayat } : null,
    // Sebelum migrasi v62 dijalankan, lembarnya tetap jalan dengan bawaan.
    tampilan: { ...TAMPILAN_BAWAAN, ...r?.s?.tampilan }, adaTampilan: !!r?.s && "tampilan" in r.s };
}

/** Memeriksa setelan tampilan dari layar. */
export function periksaTampilan(t: any): SetelanTampilan {
  if (!warnaSah(t?.warnaRumus)) throw new HttpError(400, "Warna tidak sah.");
  if (!AMBANG_PD.includes(t.pd)) throw new HttpError(400, "Batas Probability Default tidak sah.");
  const odm1 = [...new Set<string>((Array.isArray(t.odm1) ? t.odm1 : []).map((x: unknown) => String(x).trim().slice(0, 40)).filter(Boolean))];
  if (!odm1.length || odm1.length > 10) throw new HttpError(400, "Pilih 1 sampai 10 nilai ODM1.");
  return { warnaRumus: t.warnaRumus.toUpperCase(), pd: t.pd, odm1 };
}

/** Semua RPK. Sebelum migrasi v58, satu aturan lama berlaku untuk semua BCH. */
export async function daftarKelompok(): Promise<KelompokRpk[]> {
  try {
    return await q<KelompokRpk>(`SELECT k.id, k.nama, k.jabatan, k.aturan, to_jsonb(k)->'tata' AS tata, to_jsonb(k)->'potensi' AS potensi FROM rpk_kelompok k ORDER BY k.id`);
  } catch (e: any) {
    if (e?.code !== "42P01") throw e;
    return [{ id: 0, nama: "Semua", jabatan: [], aturan: (await settingRpk()).aturan, tata: null }];
  }
}
export const rapiJabatan = (j: string | null | undefined) => (j ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** RPK yang boleh dibuka di lembar cabang: BCH menurut jabatannya, pemantau semuanya. */
export function kelompokAkses(a: AksesRpk, semua: KelompokRpk[]): KelompokRpk[] {
  return a.bolehIsi ? semua.filter((k) => k.id === 0 || k.jabatan.some((j) => rapiJabatan(j) === rapiJabatan(a.jabatan))) : semua;
}
/** Menyempitkan ke satu RPK bila diminta; permintaan yang tidak dikenal diabaikan. */
export const pilihKelompok = (boleh: KelompokRpk[], minta: unknown) => {
  const satu = boleh.filter((k) => String(k.id) === String(minta ?? ""));
  return satu.length ? satu : boleh;
};

/** Memeriksa aturan dari layar; nama kolom wajib ada di katalog LOC. */
export function periksaAturan(a: any, loc: KolomLoc[]): AturanRpk {
  const peta = new Map(loc.map((k) => [k.kolom, k]));
  if (!Array.isArray(a?.syarat) || a.syarat.length > 20) throw new HttpError(400, "Aturan tidak sah.");
  const syarat = a.syarat.map((s: any) => {
    const k = peta.get(String(s?.kolom ?? ""));
    if (!k) throw new HttpError(400, "Pilih kolom di setiap syarat.");
    const op = OPERATOR_RPK.find((o) => o.nilai === s.operator && o.jenis.includes(k.jenis));
    if (!op) throw new HttpError(400, `Pilih pembanding untuk ${k.label}.`);
    const nilai = (Array.isArray(s.nilai) ? s.nilai : []).map((v: any) => String(v).trim()).filter(Boolean).slice(0, 200);
    const butuh = op.isi === "banyak" ? 1 : op.isi;
    if (nilai.length < butuh) throw new HttpError(400, `Nilai syarat ${k.label} belum diisi.`);
    if (k.jenis === "angka" && nilai.some((v: string) => !/^-?\d+(\.\d+)?$/.test(v))) throw new HttpError(400, `Nilai syarat ${k.label} harus angka.`);
    if (k.jenis === "tanggal" && nilai.some((v: string) => !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) throw new HttpError(400, `Nilai syarat ${k.label} harus tanggal.`);
    return { kolom: k.kolom, operator: op.nilai, nilai: op.isi === "banyak" ? nilai : nilai.slice(0, butuh) };
  });
  return { gabung: a.gabung === "atau" ? "atau" : "dan", syarat };
}

/** Potongan WHERE aturan kontrak. Nilai lewat parameter, kolom lewat katalog. */
export function sqlAturan(a: AturanRpk, loc: KolomLoc[], params: any[], ekspresi = (kolom: string) => `d."${kolom}"`): string {
  const peta = new Map(loc.map((k) => [k.kolom, k]));
  const bagian = a.syarat.filter((s) => peta.has(s.kolom)).map((s) => {
    const angka = peta.get(s.kolom)!.jenis === "angka";
    // "sama" dibandingkan sebagai teks di potonganSyarat; 5 dan 5.00 harus dianggap sama.
    if (angka && (s.operator === "sama" || s.operator === "tidak_sama")) {
      params.push(s.nilai[0]);
      return `${ekspresi(s.kolom)} ${s.operator === "sama" ? "=" : "IS DISTINCT FROM"} $${params.length}::numeric`;
    }
    return potonganSyarat(s, ekspresi(s.kolom), params);
  });
  return bagian.length ? `(${bagian.join(a.gabung === "atau" ? " OR " : " AND ")})` : "TRUE";
}

/** Keanggotaan tiap RPK sebagai ekspresi SQL yang tidak pernah NULL. */
export const sqlAnggota = (k: KelompokRpk[], loc: KolomLoc[], params: any[]) =>
  k.map((x) => `COALESCE(${sqlAturan(x.aturan, loc, params)}, FALSE)`);
/** Kontrak yang masuk salah satu RPK. */
export const sqlKelompok = (k: KelompokRpk[], loc: KolomLoc[], params: any[]) =>
  k.length ? `(${k.map((x) => sqlAturan(x.aturan, loc, params)).join(" OR ")})` : "FALSE";

export const SQL_CABANG = (n: number) => `d.branch_id IN (SELECT branch_id FROM cabang_api WHERE norm_wilayah(cabang) = $${n})`;
export const periodeRpk = () => hariIniJakarta().slice(0, 8) + "01";

export type LembarRpk = {
  cabang: string; periode: string; hariIni: string; beku: number; tampilan: SetelanTampilan; kolom: KolomRpk[]; medan: string[]; jenisLoc: Record<string, TipeRpk>;
  /** RPK yang dibuka, dan nomor urut RPK tiap baris dalam bentuk bit. */
  rpk: { id: number; nama: string }[]; rpkBaris: number[];
  baris: Sel[][]; isian: Record<string, IsianRpk>; ditarikPada: string | null; waktu: string;
};
export type IsianRpk = { nilai: Record<string, Sel>; oleh: string; pada: string };

/** Kontrak satu cabang beserta rencananya bulan ini. */
export async function muatLembar(cabang: string, kelompok: KelompokRpk[]): Promise<LembarRpk> {
  const [master, loc, setting] = await Promise.all([daftarKolomRpk(), katalogLoc(), settingRpk()]);
  const { kolom, beku } = gabungTata(master, kelompok, setting.beku);
  const perlu = new Set([...kebutuhan(kolom), ...kebutuhanPenanda(kolom)]);
  const ambil = loc.filter((k) => k.kolom !== KUNCI_RPK && perlu.has(k.kolom));
  const params: any[] = [cabang];
  const anggota = sqlAnggota(kelompok, loc, params);
  const pilih = ambil.map((k) => `d."${k.kolom}"${k.jenis === "tanggal" ? "::text" : k.jenis === "angka" ? "::float8" : ""} AS "${k.kolom}"`);
  const periode = periodeRpk();
  const [rows, isian, [t]] = await Promise.all([
    q<any>(`SELECT ${[`d."${KUNCI_RPK}"`, ...pilih, ...anggota.map((g, n) => `${g} AS _g${n}`)].join(", ")} FROM data_mentah d
             WHERE ${SQL_CABANG(1)} AND d.${KUNCI_RPK} IS NOT NULL AND (${anggota.join(" OR ") || "FALSE"})
             ORDER BY d.due_date_harian NULLS LAST, d.${KUNCI_RPK}`, params),
    perubahanIsian(cabang, periode),
    q<any>(`SELECT max(d.ditarik_pada) AS pada, now() AS kini FROM data_mentah d WHERE ${SQL_CABANG(1)}`, [cabang]),
  ]);
  const medan = [KUNCI_RPK, ...ambil.map((k) => k.kolom)];
  // Satu nomor kontrak = satu baris, supaya rencananya tidak muncul ganda.
  const ada = new Set<string>();
  const satu = rows.filter((r) => !ada.has(r[KUNCI_RPK]) && ada.add(r[KUNCI_RPK]));
  const baris = satu.map((r) => medan.map((m) => r[m] ?? null));
  return {
    cabang, periode, hariIni: hariIniJakarta(), beku, tampilan: setting.tampilan, kolom, medan, baris, isian,
    rpk: kelompok.map(({ id, nama }) => ({ id, nama })), rpkBaris: satu.map((r) => kelompok.reduce((a, _, n) => r["_g" + n] ? a | (1 << n) : a, 0)),
    jenisLoc: Object.fromEntries(ambil.map((k) => [k.kolom, k.jenis])),
    ditarikPada: t?.pada ? new Date(t.pada).toISOString() : null, waktu: new Date(t.kini).toISOString(),
  };
}

/** Rencana yang tersimpan; dengan `sejak`, hanya yang berubah sesudahnya. */
export async function perubahanIsian(cabang: string, periode: string, sejak?: string): Promise<Record<string, IsianRpk>> {
  const rows = await q<any>(
    `SELECT i.agreement_no, i.nilai, i.diubah_pada, COALESCE(u.nama, i.diubah_oleh) AS oleh
       FROM rpk_isian i LEFT JOIN app_user u ON u.nik = i.diubah_oleh
      WHERE i.periode = $1::date AND i.cabang = $2 AND ($3::timestamptz IS NULL OR i.diubah_pada >= $3::timestamptz - interval '5 seconds')`,
    [periode, cabang, sejak ?? null]);
  return Object.fromEntries(rows.map((r) => [r.agreement_no, { nilai: r.nilai, oleh: r.oleh, pada: new Date(r.diubah_pada).toISOString() }]));
}
