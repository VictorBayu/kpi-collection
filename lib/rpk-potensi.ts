import { timingSafeEqual, createHash } from "crypto";
import { q } from "./db";
import { HttpError } from "./auth";
import { berangka, bertanggal, hariIniJakarta, KUNCI_RPK, type HasilPotensi, type KelompokRpk, type KolomPotensi, type KolomRpk, type PotensiRpk, type Sel } from "./rpk";
import { daftarKelompok, daftarKolomRpk, katalogLoc, periksaAturan, periodeRpk, sqlAnggota, sqlAturan } from "./rpk-db";

/**
 * Potensi: rekap isian RPK per tanggal dan cabang. Layar, Excel, API untuk
 * sistem luar, dan simpanan harian semuanya memakai hitungan di berkas ini.
 */
const MAKS_BARIS = 50000;
const MAKS_ISI = 50;
const SIMPAN_HARI = 180;
/** Nama medan tetap di API; kolom LOC bernama sama tidak ditawarkan. */
const TETAP = ["tanggal", "cabang", "rpk", "jumlah_kontrak"];

/** Kolom yang bisa dipakai aturan potensi: isian cabang, area, dan semua kolom LOC. */
export async function katalogPotensi(): Promise<KolomPotensi[]> {
  const [kolom, loc] = await Promise.all([daftarKolomRpk(), katalogLoc()]);
  const label = new Map(kolom.map((k) => [k.kode, k.label]));
  const jenis = (k: KolomRpk) => berangka(k.tipe) ? "angka" as const : bertanggal(k.tipe) ? "tanggal" as const : "teks" as const;
  return [
    ...kolom.filter((k) => k.asal === "isian").map((k): KolomPotensi => ({
      kolom: k.kode, label: k.label, jenis: jenis(k), asal: "isian", daftar: k.tipe === "pilihan" ? k.opsi.daftar ?? [] : undefined,
      kelompok: k.tipe === "pilihan",
    })),
    ...(loc.some((k) => k.kolom === "area") ? [] : [{ kolom: "area", label: "Area", jenis: "teks", asal: "cabang", kelompok: true } as KolomPotensi]),
    ...loc.filter((k) => !TETAP.includes(k.kolom)).map((k): KolomPotensi => ({
      ...k, label: label.get(k.kolom) ?? k.label, asal: "loc", kelompok: k.jenis === "teks" && k.kolom !== KUNCI_RPK,
    })),
  ];
}

export function potensiBawaan(kolom: KolomPotensi[]): PotensiRpk {
  const ada = (k: string) => kolom.some((x) => x.kolom === k) ? [k] : [];
  return {
    tanggal: (kolom.find((k) => k.kolom === "i_tanggal_janji_bayar") ?? kolom.find((k) => k.asal === "isian" && k.jenis === "tanggal"))?.kolom ?? "",
    aturan: { gabung: "dan", syarat: [] }, kelompok: ada("product"), nilai: ada("saldo_pokok_harian"),
  };
}

/** Satu aturan untuk semua RPK. Disalin ke tiap baris RPK; RPK yang baru dibuat ikut memakainya. */
export const potensiBersama = (kelompok: KelompokRpk[], kolom: KolomPotensi[]) => kelompok.find((k) => k.potensi)?.potensi ?? potensiBawaan(kolom);

/** Nama kolomnya selalu dari katalog, jadi aman disisipkan. */
function ekspresi(k: KolomPotensi): string {
  if (k.asal === "loc") return `d."${k.kolom}"`;
  if (k.asal === "cabang") return "c.area";
  const e = `NULLIF(btrim(i.nilai->>'${k.kolom}'), '')`;
  // Isian lama bisa berasal dari tipe kolom sebelumnya; yang tidak cocok dianggap kosong.
  if (k.jenis === "angka") return `(CASE WHEN ${e} ~ '^-?[0-9]+([.][0-9]+)?$' THEN (${e})::numeric END)`;
  if (k.jenis === "tanggal") return `(CASE WHEN ${e} ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' THEN (${e})::date END)`;
  return e;
}

/** FROM dan WHERE satu RPK. Kolom yang sudah hilang ditolak, bukan dilewati: angkanya bisa membesar diam-diam. */
function bahan(k: KelompokRpk, p: PotensiRpk, kolom: KolomPotensi[]) {
  const peta = new Map(kolom.map((x) => [x.kolom, x]));
  const ambil = (kode: string) => {
    const x = peta.get(kode);
    if (!x) throw new HttpError(409, `Kolom ${kode || "tanggal"} di aturan potensi sudah tidak ada. Perbaiki di CRUD Kolom RPK.`);
    return x;
  };
  p.aturan.syarat.forEach((s) => ambil(s.kolom));
  const params: any[] = [periodeRpk()];
  const [anggota] = sqlAnggota([k], kolom.filter((x) => x.asal === "loc"), params);
  const aturan = sqlAturan(p.aturan, kolom, params, (kode) => ekspresi(peta.get(kode)!));
  return {
    ambil, params, tanggal: ekspresi(ambil(p.tanggal)),
    dari: `FROM data_mentah d JOIN cabang_api c ON c.branch_id = d.branch_id
      JOIN rpk_isian i ON i.periode = $1::date AND i.agreement_no = d.agreement_no
     WHERE ${anggota} AND ${aturan}`,
  };
}

export type HitungPotensi = { kontrak: number; cabang: number; tanpaTanggal: number };
export async function ujiPotensi(k: KelompokRpk, p: PotensiRpk, kolom: KolomPotensi[]): Promise<HitungPotensi> {
  const b = bahan(k, p, kolom);
  const [r] = await q<any>(
    `SELECT count(t)::int AS kontrak, count(DISTINCT cabang) FILTER (WHERE t IS NOT NULL)::int AS cabang, count(*) FILTER (WHERE t IS NULL)::int AS "tanpaTanggal"
       FROM (SELECT ${b.tanggal} AS t, norm_wilayah(c.cabang) AS cabang ${b.dari}) x`, b.params);
  return r;
}

async function rekap(k: KelompokRpk, p: PotensiRpk, kolom: KolomPotensi[]): Promise<HasilPotensi> {
  const b = bahan(k, p, kolom);
  const kel = p.kelompok.map(b.ambil), nilai = p.nilai.map(b.ambil);
  const rows = await q<any>(
    `SELECT ${[`(${b.tanggal})::text AS t`, "norm_wilayah(c.cabang) AS c", ...kel.map((x, n) => `NULLIF(${ekspresi(x)}::text, '') AS k${n}`),
      "count(*)::int AS n", ...nilai.map((x, n) => `COALESCE(sum(${ekspresi(x)}), 0)::float8 AS v${n}`)].join(", ")}
     ${b.dari} AND ${b.tanggal} IS NOT NULL
     GROUP BY ${Array.from({ length: 2 + kel.length }, (_, n) => n + 1).join(", ")}
     ORDER BY ${["c", ...kel.map((_, n) => `k${n} NULLS LAST`), "t"].join(", ")} LIMIT ${MAKS_BARIS + 1}`, b.params);
  if (rows.length > MAKS_BARIS) throw new HttpError(400, `Rekap ${k.nama} terlalu rinci. Kurangi pengelompokannya di CRUD Kolom RPK.`);
  return {
    rpk: { id: k.id, nama: k.nama }, kelompok: kel.map((x) => ({ kode: x.kolom, label: x.label })), nilai: nilai.map((x) => ({ kode: x.kolom, label: x.label })),
    baris: rows.map((r) => [r.t, r.c, ...kel.map((_, n) => r["k" + n]), r.n, ...nilai.map((_, n) => r["v" + n])] as Sel[]),
  };
}

export type SetPotensi = { posisi: string | null; periode: string; pada: string; hasil: HasilPotensi[] };

/** Rekap dari data saat ini. */
export async function potensiKini(): Promise<SetPotensi> {
  const [kelompok, kolom] = await Promise.all([daftarKelompok(), katalogPotensi()]);
  const p = potensiBersama(kelompok, kolom);
  return { posisi: null, periode: periodeRpk(), pada: new Date().toISOString(), hasil: await Promise.all(kelompok.map((k) => rekap(k, p, kolom))) };
}

const belumMigrasi = (e: any) => e?.code === "42P01" || e?.code === "42703";

/** Tanggal posisi yang tersimpan, terbaru dulu. */
export async function daftarPosisi(): Promise<{ posisi: string; pada: string }[]> {
  try {
    const r = await q<any>(`SELECT posisi::text AS posisi, max(dibuat_pada) AS pada FROM rpk_potensi GROUP BY 1 ORDER BY 1 DESC`);
    return r.map((x) => ({ posisi: x.posisi, pada: new Date(x.pada).toISOString() }));
  } catch (e) { if (belumMigrasi(e)) return []; throw e; }
}

/** Rekap yang disimpan pada satu tanggal ("terakhir" = yang terbaru). */
export async function potensiPosisi(minta: string): Promise<SetPotensi> {
  const posisi = minta === "terakhir" ? (await daftarPosisi())[0]?.posisi : minta;
  if (posisi && (!/^\d{4}-\d{2}-\d{2}$/.test(posisi) || new Date(posisi + "T00:00:00Z").toJSON()?.slice(0, 10) !== posisi)) throw new HttpError(400, "Tanggal posisi harus YYYY-MM-DD.");
  const r = posisi ? await q<any>(`SELECT periode::text AS periode, isi, dibuat_pada FROM rpk_potensi WHERE posisi = $1::date ORDER BY rpk_id`, [posisi])
    .catch((e) => { if (belumMigrasi(e)) return []; throw e; }) : [];
  if (!r.length) throw new HttpError(404, "Belum ada simpanan potensi untuk tanggal itu.");
  return { posisi: posisi!, periode: r[0].periode, pada: new Date(r[0].dibuat_pada).toISOString(), hasil: r.map((x) => x.isi) };
}

/** Menyimpan rekap hari ini; dijalankan ulang di hari yang sama menggantikan yang lama. */
export async function simpanPotensi(): Promise<SetPotensi> {
  const [{ ada }] = await q<any>(`SELECT EXISTS (SELECT 1 FROM data_mentah) AS ada`);
  if (!ada) throw new HttpError(409, "Data LOC kosong. Rekap tidak disimpan.");
  const s = await potensiKini();
  const posisi = hariIniJakarta();
  // Satu perintah, supaya simpanan satu hari tidak pernah berisi sebagian RPK saja.
  await q(
    `WITH baru AS (SELECT (x->'rpk'->>'id')::int AS id, x FROM jsonb_array_elements($3::jsonb) x),
          buang AS (DELETE FROM rpk_potensi WHERE (posisi = $1::date AND rpk_id NOT IN (SELECT id FROM baru)) OR posisi < $1::date - ${SIMPAN_HARI})
     INSERT INTO rpk_potensi (posisi, rpk_id, periode, isi) SELECT $1::date, id, $2::date, x FROM baru
     ON CONFLICT (posisi, rpk_id) DO UPDATE SET periode = EXCLUDED.periode, isi = EXCLUDED.isi, dibuat_pada = now()`,
    [posisi, s.periode, JSON.stringify(s.hasil)]).catch((e) => { if (belumMigrasi(e)) throw new HttpError(409, "Jalankan dulu db/schema-rpk-potensi-v60.sql di Neon."); throw e; });
  return { ...s, posisi };
}

/** Memeriksa aturan potensi dari layar pengaturan. */
export async function periksaPotensi(x: any, kolom: KolomPotensi[]): Promise<PotensiRpk> {
  const peta = new Map(kolom.map((k) => [k.kolom, k]));
  const daftar = (v: any, maks: number, boleh: (k: KolomPotensi) => boolean) => {
    const d = [...new Set((Array.isArray(v) ? v : []).map(String))] as string[];
    if (d.length > maks || d.some((k) => !peta.has(k) || !boleh(peta.get(k)!))) throw new HttpError(400, "Pilihan kolom tidak sah. Muat ulang halaman.");
    return d;
  };
  const [tanggal] = daftar([x?.tanggal], 1, (k) => k.asal === "isian" && k.jenis === "tanggal");
  const kelompok = daftar(x?.kelompok, 5, (k) => k.kelompok);
  const nilai = daftar(x?.nilai, 5, (k) => k.jenis === "angka");
  // Kolom seperti nama nasabah akan membuat rekapnya kembali menjadi daftar kontrak.
  for (const kode of kelompok) {
    if (peta.get(kode)!.asal !== "loc") continue;
    const [{ n }] = await q<any>(`SELECT count(*)::int AS n FROM (SELECT DISTINCT "${kode}" FROM data_mentah LIMIT ${MAKS_ISI + 1}) y`);
    if (n > MAKS_ISI) throw new HttpError(400, `${peta.get(kode)!.label} punya lebih dari ${MAKS_ISI} isi berbeda, terlalu rinci untuk pengelompokan.`);
  }
  return { tanggal, aturan: periksaAturan(x?.aturan, kolom), kelompok, nilai };
}

export type SaringPotensi = { rpk?: string | null; cabang?: string | null; dari?: string | null; sampai?: string | null };
/** Baris datar untuk sistem luar: satu baris per tanggal, cabang, RPK, dan kelompoknya. */
export function* barisDatar(s: SetPotensi, f: SaringPotensi = {}): Generator<Record<string, Sel>> {
  const sama = (a: unknown, b: string) => String(a ?? "").trim().toUpperCase() === b.trim().toUpperCase();
  for (const h of s.hasil) {
    if (f.rpk && !sama(h.rpk.nama, f.rpk) && String(h.rpk.id) !== f.rpk) continue;
    for (const b of h.baris) {
      if ((f.cabang && !sama(b[1], f.cabang)) || (f.dari && String(b[0]) < f.dari) || (f.sampai && String(b[0]) > f.sampai)) continue;
      const g = 2 + h.kelompok.length;
      yield {
        tanggal: b[0], cabang: b[1], rpk: h.rpk.nama, ...Object.fromEntries(h.kelompok.map((k, n) => [k.kode, b[2 + n]])),
        jumlah_kontrak: b[g], ...Object.fromEntries(h.nilai.map((k, n) => [k.kode, b[g + 1 + n]])),
      };
    }
  }
}
export const kepalaPotensi = (s: SetPotensi) => ({
  periode: s.periode.slice(0, 7), posisi: s.posisi, dihitung_pada: s.pada,
  rpk: s.hasil.map((h) => ({ nama: h.rpk.nama, kelompok: h.kelompok.map((k) => k.kode), nilai: ["jumlah_kontrak", ...h.nilai.map((k) => k.kode)] })),
});

/** Mencocokkan token rahasia tanpa membocorkan panjang atau isinya lewat waktu balasan. */
export function tokenCocok(req: Request, rahasia: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  return !!m && timingSafeEqual(h(m[1].trim()), h(rahasia));
}
