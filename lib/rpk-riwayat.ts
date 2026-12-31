import { q } from "./db";
import { HttpError } from "./auth";
import { hariIniJakarta, KUNCI_RPK, type KolomLoc, type KolomRpk, type Sel, type SetelanRiwayat } from "./rpk";
import { daftarKolomRpk, katalogLoc, periodeRpk, settingRpk } from "./rpk-db";

/**
 * Riwayat isian RPK: satu baris per kontrak per hari, berisi keadaan terakhir
 * hari itu. Pencatatannya menyatu dengan simpan isian (app/api/rpk).
 */
export const MAKS_LOC = 20;
export const LAMA_SIMPAN = [3, 6, 12, 24];
export const PERLU_V61 = "Jalankan dulu db/schema-rpk-riwayat-v61.sql di Neon.";

/** Kolom isian yang disimpan. Yang dicatat adalah pengecualiannya, jadi kolom isian baru otomatis ikut. */
export const isianDisimpan = (kolom: KolomRpk[], s: SetelanRiwayat) => kolom.filter((k) => k.asal === "isian" && !s.tanpa.includes(k.kode));
/** Kolom LOC yang ikut disimpan dan masih ada di data tarikan. */
export const locDisimpan = (loc: KolomLoc[], s: SetelanRiwayat) => loc.filter((k) => s.loc.includes(k.kolom));

export function periksaRiwayat(x: any, kolom: KolomRpk[], loc: KolomLoc[]): SetelanRiwayat {
  const isian = new Set(kolom.filter((k) => k.asal === "isian").map((k) => k.kode)), ada = new Set(loc.map((k) => k.kolom));
  const unik = (v: any) => [...new Set((Array.isArray(v) ? v : []).map(String))];
  const s = { tanpa: unik(x?.tanpa).filter((k) => isian.has(k)), loc: unik(x?.loc), bulan: Number(x?.bulan) };
  if (s.loc.some((k) => !ada.has(k) || k === KUNCI_RPK)) throw new HttpError(400, "Pilihan kolom LOC tidak sah. Muat ulang halaman.");
  if (s.loc.length > MAKS_LOC) throw new HttpError(400, `Maksimal ${MAKS_LOC} kolom LOC.`);
  if (!LAMA_SIMPAN.includes(s.bulan)) throw new HttpError(400, "Pilih lama penyimpanan.");
  if (s.tanpa.length === isian.size) throw new HttpError(400, "Pilih minimal satu kolom isian.");
  return s;
}

/** Tanggal pertama yang bisa dipilih di Nasional; null bila riwayat belum ada. */
export async function awalRiwayat(): Promise<string | null> {
  try { return (await q<any>(`SELECT min(tanggal)::text AS t FROM rpk_riwayat WHERE periode = (SELECT min(periode) FROM rpk_riwayat)`))[0]?.t ?? null; }
  catch (e: any) { if (e?.code === "42P01") return null; throw e; }
}

/** Tanggal posisi dari permintaan: sah, dan tidak di masa depan. */
export function bacaPosisi(minta: unknown): string | null {
  if (!minta) return null;
  const t = String(minta);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || new Date(t + "T00:00:00Z").toJSON()?.slice(0, 10) !== t) throw new HttpError(400, "Tanggal tidak sah.");
  if (t > hariIniJakarta()) throw new HttpError(400, "Tanggal belum lewat.");
  return t;
}

export async function ukuranRiwayat() {
  const [r] = await q<any>(`SELECT count(*)::int AS baris, min(tanggal)::text AS awal, pg_total_relation_size('rpk_riwayat')::float8 AS ukuran FROM rpk_riwayat`);
  return r as { baris: number; awal: string | null; ukuran: number };
}

/**
 * Perawatan harian: menyusulkan isian yang belum punya riwayat (tersimpan
 * antara migrasi dan deploy), lalu membuang yang melewati lama simpan.
 */
export async function rawatRiwayat(): Promise<{ disusulkan: number; dibuang: number } | null> {
  const { riwayat: s } = await settingRpk();
  if (!s) return null;
  const susul = await q(
    `INSERT INTO rpk_riwayat (periode, agreement_no, tanggal, cabang, nilai, jumlah_update, diubah_oleh, diubah_pada)
     SELECT periode, agreement_no, (diubah_pada AT TIME ZONE 'Asia/Jakarta')::date, cabang, nilai - $2::text[], jumlah_update, diubah_oleh, diubah_pada
       FROM rpk_isian WHERE periode = $1::date AND nilai <> '{}'::jsonb ON CONFLICT DO NOTHING RETURNING 1`, [periodeRpk(), s.tanpa]);
  const [{ n }] = await q<any>(
    `WITH x AS (DELETE FROM rpk_riwayat WHERE periode < ($1::date - make_interval(months => $2::int))::date RETURNING 1) SELECT count(*)::int AS n FROM x`, [periodeRpk(), s.bulan]);
  return { disusulkan: susul.length, dibuang: n };
}

export type HariRiwayat = { tanggal: string; oleh: string; pada: string; kali: number; ubah: { label: string; tipe: KolomRpk["tipe"]; dari: Sel; ke: Sel }[] };

/** Perubahan satu kontrak per hari, terbaru dulu, dibandingkan dengan hari sebelumnya. */
export async function riwayatKontrak(no: string, posisi: string | null): Promise<{ hari: HariRiwayat[]; total: number }> {
  const { riwayat: s } = await settingRpk();
  if (!s) throw new HttpError(409, PERLU_V61);
  const [kolom, loc, rows] = await Promise.all([daftarKolomRpk(), katalogLoc(), q<any>(
    `SELECT r.tanggal::text AS tanggal, r.nilai, r.jumlah_update, r.diubah_pada, COALESCE(u.nama, r.diubah_oleh) AS oleh
       FROM rpk_riwayat r LEFT JOIN app_user u ON u.nik = r.diubah_oleh
      WHERE r.periode = $1::date AND r.agreement_no = $2 AND r.tanggal <= $3::date ORDER BY r.tanggal`,
    [(posisi ?? periodeRpk()).slice(0, 8) + "01", no, posisi ?? hariIniJakarta()])]);
  const label = new Map(kolom.map((k) => [k.kode, k]));
  const lihat = [...isianDisimpan(kolom, s).map((k) => ({ kode: k.kode, label: k.label, tipe: k.tipe })),
    ...locDisimpan(loc, s).map((k) => ({ kode: k.kolom, label: label.get(k.kolom)?.label ?? k.label, tipe: label.get(k.kolom)?.tipe ?? k.jenis }))];
  let lalu: Record<string, Sel> = {}, kali = 0;
  const hari = rows.map((r): HariRiwayat => {
    const ubah = lihat.map((k) => ({ label: k.label, tipe: k.tipe, dari: lalu[k.kode] ?? null, ke: (r.nilai[k.kode] ?? null) as Sel })).filter((x) => x.dari !== x.ke);
    const x = { tanggal: r.tanggal, oleh: r.oleh, pada: new Date(r.diubah_pada).toISOString(), kali: r.jumlah_update - kali, ubah };
    lalu = r.nilai; kali = r.jumlah_update;
    return x;
  });
  return { hari: hari.reverse(), total: kali };
}
