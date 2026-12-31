import { q } from "./db";
import { HttpError } from "./auth";
import { hariIniJakarta, kebutuhan, KUNCI_RPK, penghitung, type KolomLoc, type KolomRpk, type Sel, type SetelanRiwayat } from "./rpk";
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
/** Kolom rumus yang disimpan; aturannya sama dengan isian. */
export const rumusDisimpan = (kolom: KolomRpk[], s: SetelanRiwayat) => kolom.filter((k) => k.asal === "rumus" && !s.tanpa.includes(k.kode));
/** Kolom LOC yang ikut disimpan dan masih ada di data tarikan. */
export const locDisimpan = (loc: KolomLoc[], s: SetelanRiwayat) => loc.filter((k) => s.loc.includes(k.kolom));

export function periksaRiwayat(x: any, kolom: KolomRpk[], loc: KolomLoc[]): SetelanRiwayat {
  const catat = new Set(kolom.filter((k) => k.asal !== "loc").map((k) => k.kode)), ada = new Set(loc.map((k) => k.kolom));
  const unik = (v: any) => [...new Set((Array.isArray(v) ? v : []).map(String))];
  const s = { tanpa: unik(x?.tanpa).filter((k) => catat.has(k)), loc: unik(x?.loc), bulan: Number(x?.bulan) };
  if (s.loc.some((k) => !ada.has(k) || k === KUNCI_RPK)) throw new HttpError(400, "Pilihan kolom LOC tidak sah. Muat ulang halaman.");
  if (s.loc.length > MAKS_LOC) throw new HttpError(400, `Maksimal ${MAKS_LOC} kolom LOC.`);
  if (!LAMA_SIMPAN.includes(s.bulan)) throw new HttpError(400, "Pilih lama penyimpanan.");
  if (!isianDisimpan(kolom, s).length) throw new HttpError(400, "Pilih minimal satu kolom isian.");
  return s;
}

/**
 * Mencatat hasil rumus. Rumus dihitung aplikasi, bukan database, jadi ditulis
 * sesudah isiannya tersimpan. `bahan` = kolom LOC yang disebut rumusnya.
 */
export function pencatatRumus(kolom: KolomRpk[], loc: KolomLoc[], s: SetelanRiwayat) {
  const simpan = rumusDisimpan(kolom, s);
  const perlu = kebutuhan(kolom.map((k) => ({ ...k, tampil: simpan.includes(k) })));
  const bahan = simpan.length ? loc.filter((k) => perlu.has(k.kolom)) : [];
  return {
    ada: simpan.length > 0,
    pilih: bahan.map((k, n) => `, d."${k.kolom}"${k.jenis === "tanggal" ? "::text" : k.jenis === "angka" ? "::float8" : ""} AS m${n}`).join(""),
    async catat(periode: string, rows: any[]) {
      if (!simpan.length || !rows.length) return;
      const letak = new Map(bahan.map((k, n) => [k.kolom, "m" + n]));
      const hitung = penghitung(kolom, Object.fromEntries(loc.map((k) => [k.kolom, k.jenis])), hariIniJakarta());
      const isi = rows.map((r) => {
        const dasar = (c: string): Sel => letak.has(c) ? r[letak.get(c)!] ?? null : r.nilai?.[c] ?? null;
        // Rumus yang galat tidak dicatat, supaya hasilnya muncul lagi begitu rumusnya dibetulkan.
        return { a: r.agreement_no, n: Object.fromEntries(simpan.map((k) => [k.kode, hitung(k.kode, dasar)] as const).filter(([, v]) => !String(v ?? "").startsWith("#"))) };
      });
      // Hanya mengisi catatan yang belum ditimpa simpanan lain sejak dibaca, dikunci berurutan supaya tidak saling menunggu.
      await q(
        `WITH x AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(a text, n jsonb)),
              kunci AS (SELECT agreement_no, tanggal FROM rpk_riwayat
                 WHERE periode = $1::date AND tanggal = ($3::timestamptz AT TIME ZONE 'Asia/Jakarta')::date AND diubah_pada = $3::timestamptz
                   AND agreement_no IN (SELECT a FROM x) ORDER BY agreement_no FOR UPDATE)
         UPDATE rpk_riwayat r SET nilai = r.nilai || x.n FROM x, kunci
          WHERE r.periode = $1::date AND r.agreement_no = kunci.agreement_no AND r.tanggal = kunci.tanggal AND x.a = kunci.agreement_no`,
        [periode, JSON.stringify(isi), rows[0].pada]);
    },
  };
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
  const lihat = [...isianDisimpan(kolom, s).map((k) => ({ kode: k.kode, label: k.label, tipe: k.tipe, rumus: false })),
    ...rumusDisimpan(kolom, s).map((k) => ({ kode: k.kode, label: k.label, tipe: k.tipe, rumus: true })),
    ...locDisimpan(loc, s).map((k) => ({ kode: k.kolom, label: label.get(k.kolom)?.label ?? k.label, tipe: label.get(k.kolom)?.tipe ?? k.jenis, rumus: false }))];
  let lalu: Record<string, Sel> = {}, kali = 0;
  const hari = rows.map((r): HariRiwayat => {
    // Catatan tanpa hasil rumus berarti belum disimpan waktu itu, bukan dikosongkan.
    const ubah = lihat.filter((k) => !k.rumus || k.kode in r.nilai).map((k) => ({ label: k.label, tipe: k.tipe, dari: lalu[k.kode] ?? null, ke: (r.nilai[k.kode] ?? null) as Sel })).filter((x) => x.dari !== x.ke);
    const x = { tanggal: r.tanggal, oleh: r.oleh, pada: new Date(r.diubah_pada).toISOString(), kali: r.jumlah_update - kali, ubah };
    lalu = { ...Object.fromEntries(lihat.filter((k) => k.rumus && k.kode in lalu).map((k) => [k.kode, lalu[k.kode]])), ...r.nilai }; kali = r.jumlah_update;
    return x;
  });
  return { hari: hari.reverse(), total: kali };
}
