import { q } from "./db";
import { HttpError } from "./auth";
import { berangka, bertanggal, gabungTata, hariIniJakarta, kebutuhan, KUNCI_RPK, penghitung, statusIsian, wajibUntuk, type KelompokRpk, type KolomLoc, type KolomRpk, type Sel } from "./rpk";
import { daftarKelompok, daftarKolomRpk, katalogLoc, periodeRpk, pilihKelompok, settingRpk, sqlAnggota } from "./rpk-db";
import { KOLOM_JEJAK, NAMA_STATUS, type KolomExcel } from "./excel-rpk";

/**
 * RPK Nasional: isian semua cabang digabung dalam satu tabel.
 *
 * Jumlahnya bisa puluhan ribu kontrak, jadi berbeda dari lembar cabang,
 * filter, urutan, dan halamannya dikerjakan database; browser hanya menerima
 * satu halaman. Kolom rumus dihitung di aplikasi, jadi begitu difilter atau
 * diurutkan, nilainya dihitung dulu untuk semua kontrak yang lolos filter lain.
 */
export const PER_HAL = 100;
const MAKS_NILAI = 300;
const PER_HITUNG = 10000;
export type StatusNasional = "terisi" | "lengkap" | "belum" | "semua";
export type SaringNasional = { pilih?: Sel[]; min?: string; maks?: string; teks?: string };
export type MintaNasional = { kelompok?: string; hal?: number; cari?: string; status?: StatusNasional; saring?: Record<string, SaringNasional>; urut?: { kode: string; turun: boolean } | null };
export type BarisNasional = { sel: Sel[]; oleh: string | null; pada: string | null; status: "kosong" | "sebagian" | "lengkap" };

/** Dua kolom tambahan khusus nasional. */
const TAMBAHAN: KolomRpk[] = [
  { kode: "n_cabang", label: "Cabang", asal: "loc", tipe: "teks", opsi: {}, rumus: null, wajib: false, tampil: true, urutan: -2, lebar: 130 },
  { kode: "n_area", label: "Area", asal: "loc", tipe: "teks", opsi: {}, rumus: null, wajib: false, tampil: true, urutan: -1, lebar: 170 },
];

type Bahan = { semua: KolomRpk[]; kolom: KolomRpk[]; loc: Map<string, KolomLoc>; beku: number; dari: string; params: any[]; wajib: KolomRpk[]; isian: KolomRpk[]; rpk: KelompokRpk[]; anggota: string[] };

async function siapkan(kelompok?: string): Promise<Bahan> {
  const [master, loc, setting, kelompokSemua] = await Promise.all([daftarKolomRpk(), katalogLoc(), settingRpk(), daftarKelompok()]);
  const rpk = pilihKelompok(kelompokSemua, kelompok);
  const { kolom: semua, beku } = gabungTata(master, rpk, setting.beku);
  const tampil = semua.filter((k) => k.tampil);
  const params: any[] = [periodeRpk()];
  const anggota = sqlAnggota(rpk, loc, params);
  const dari = `FROM data_mentah d
    JOIN cabang_api c ON c.branch_id = d.branch_id
    LEFT JOIN rpk_isian i ON i.periode = $1::date AND i.agreement_no = d.agreement_no
   WHERE d.agreement_no IS NOT NULL AND (${anggota.join(" OR ")})`;
  const isian = tampil.filter((k) => k.asal === "isian");
  return {
    // Area disisipkan sesudah kolom beku supaya tidak memakan tempat yang diam.
    semua, kolom: [TAMBAHAN[0], ...tampil.slice(0, beku), TAMBAHAN[1], ...tampil.slice(beku)],
    loc: new Map(loc.map((k) => [k.kolom, k])), beku: beku + 1, dari, params, isian, rpk, anggota, wajib: isian.filter((k) => k.wajib),
  };
}

/** Ekspresi SQL satu kolom. Kodenya selalu berasal dari pengaturan, bukan dari permintaan. */
function ekspresi(b: Bahan, k: KolomRpk): { nilai: string; jenis: "teks" | "angka" | "tanggal" } | null {
  if (k.kode === "n_cabang") return { nilai: "norm_wilayah(c.cabang)", jenis: "teks" };
  if (k.kode === "n_area") return { nilai: "c.area", jenis: "teks" };
  if (k.asal === "rumus" || (k.asal === "loc" && !b.loc.has(k.kode))) return null;
  const asli = k.asal === "isian" ? "teks" : b.loc.get(k.kode)!.jenis;
  const e = k.asal === "isian" ? `(i.nilai->>'${k.kode}')` : `d."${k.kode}"`;
  if (asli === "angka") return { nilai: `${e}::float8`, jenis: "angka" };
  if (asli === "tanggal") return { nilai: `${e}::text`, jenis: "tanggal" };
  // Teks yang ditampilkan sebagai angka: yang bukan angka dianggap kosong.
  if (berangka(k.tipe)) return { nilai: `(CASE WHEN btrim(${e}) ~ '^-?[0-9]+([.][0-9]+)?$' THEN btrim(${e})::float8 END)`, jenis: "angka" };
  return { nilai: e, jenis: bertanggal(k.tipe) ? "tanggal" : "teks" };
}

const TERISI = (kode: string) => `COALESCE(i.nilai->>'${kode}', '') <> ''`;
/** Lengkap = semua kolom wajib di setiap RPK kontrak itu terisi, dan memang ada yang wajib. */
function sqlLengkap(b: Bahan): string {
  const per = b.rpk.map((g, n) => ({ g: b.anggota[n], wajib: wajibUntuk(b.wajib, [g.id]).map((k) => TERISI(k.kode)) })).filter((x) => x.wajib.length);
  return per.length ? `(${per.map((x) => x.g).join(" OR ")}) AND ${per.map((x) => `(NOT ${x.g} OR (${x.wajib.join(" AND ")}))`).join(" AND ")}` : "FALSE";
}
const sqlTerisi = (b: Bahan) => b.isian.length ? `(${b.isian.map((k) => TERISI(k.kode)).join(" OR ")})` : "FALSE";
const polos = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

function syarat(b: Bahan, m: MintaNasional, kecuali?: string): string {
  const w: string[] = [];
  const p = (v: any) => `$${b.params.push(v)}`;
  if (m.status === "lengkap") w.push(`(${sqlLengkap(b)})`);
  else if (m.status === "belum") w.push(`NOT (${sqlLengkap(b)})`);
  else if (m.status !== "semua") w.push(sqlTerisi(b));

  for (const k of b.kolom) {
    const s = m.saring?.[k.kode], e = s && k.kode !== kecuali ? ekspresi(b, k) : null;
    if (!s || !e) continue;
    if (Array.isArray(s.pilih)) {
      const isi = s.pilih.filter((v) => v !== null && v !== "").slice(0, 1000);
      const nilai = e.jenis === "angka" ? isi.map(Number).filter(Number.isFinite) : isi.map(String);
      const kosong = s.pilih.length > isi.length ? ` OR ${e.nilai} IS NULL${e.jenis === "angka" ? "" : ` OR ${e.nilai} = ''`}` : "";
      w.push(`(${e.nilai} = ANY(${p(nilai)}::${e.jenis === "angka" ? "float8" : "text"}[])${kosong})`);
    }
    if (s.teks) w.push(`${e.nilai}::text ILIKE ${p(polos(String(s.teks)))}`);
    for (const [v, op] of [[s.min, ">="], [s.maks, "<="]] as const) {
      if (!v) continue;
      if (e.jenis === "angka") { if (!Number.isFinite(Number(v))) throw new HttpError(400, "Rentang harus angka."); w.push(`${e.nilai} ${op} ${p(Number(v))}::float8`); }
      else w.push(`(${e.nilai} <> '' AND ${e.nilai} ${op} ${p(String(v))})`);
    }
  }
  const cari = String(m.cari ?? "").trim().slice(0, 100);
  if (cari) {
    const x = p(polos(cari));
    const bidang = b.kolom.map((k) => ekspresi(b, k)).filter((e) => e?.jenis === "teks");
    w.push(`(${bidang.map((e) => `${e!.nilai} ILIKE ${x}`).join(" OR ")})`);
  }
  return w.map((x) => ` AND ${x}`).join("");
}

function urutan(b: Bahan, m: MintaNasional): string {
  const uk = m.urut && b.kolom.find((k) => k.kode === m.urut!.kode);
  const ue = uk ? ekspresi(b, uk) : null;
  return (ue ? `NULLIF(${ue.nilai}${ue.jenis === "angka" ? "::text" : ""}, '')${ue.jenis === "angka" ? "::float8" : ""} ${m.urut!.turun ? "DESC" : "ASC"} NULLS LAST, ` : "")
    + "norm_wilayah(c.cabang), d.agreement_no";
}

/** Lolos filter kolom rumus: aturannya sama dengan filter di lembar cabang. */
function lolosRumus(s: SaringNasional, pilih: Set<string> | null, v: Sel): boolean {
  const teks = v === null ? "" : String(v);
  if (pilih && !pilih.has(teks)) return false;
  if (s.teks && !teks.toLowerCase().includes(String(s.teks).toLowerCase())) return false;
  if (!s.min && !s.maks) return true;
  if (teks === "") return false;
  const tgl = /^\d{4}-/.test(String(s.min || s.maks));
  const x = tgl ? teks : Number(v);
  if (typeof x === "number" && Number.isNaN(x)) return false;
  return (!s.min || x >= (tgl ? s.min : Number(s.min))) && (!s.maks || x <= (tgl ? s.maks : Number(s.maks)));
}

/**
 * Nilai kolom rumus untuk kontrak yang id-nya diberikan, sepotong-sepotong
 * supaya jawaban database tidak kebesaran. Hanya kolom bahan yang diambil.
 */
async function hitungRumus(b: Bahan, id: string[], kode: string[]): Promise<Map<string, Sel[]>> {
  const perlu = kebutuhan(b.semua.map((k) => ({ ...k, tampil: kode.includes(k.kode) })));
  const loc = [...b.loc.values()].filter((k) => perlu.has(k.kolom));
  const pilih = loc.map((k, n) => `, d."${k.kolom}"${k.jenis === "tanggal" ? "::text" : k.jenis === "angka" ? "::float8" : ""} AS m${n}`).join("");
  const letak = new Map(loc.map((k, n) => [k.kolom, "m" + n]));
  const hitung = penghitung(b.semua, Object.fromEntries([...b.loc.values()].map((k) => [k.kolom, k.jenis])), hariIniJakarta());
  const hasil = new Map<string, Sel[]>();
  for (let i = 0; i < id.length; i += PER_HITUNG) {
    const rows = await q<any>(
      `SELECT d.id::text AS id, i.nilai AS isian${pilih} FROM data_mentah d
         LEFT JOIN rpk_isian i ON i.periode = $1::date AND i.agreement_no = d.agreement_no
        WHERE d.id = ANY($2::bigint[])`, [b.params[0], id.slice(i, i + PER_HITUNG)]);
    for (const r of rows) {
      const dasar = (c: string): Sel => letak.has(c) ? r[letak.get(c)!] ?? null : r.isian?.[c] ?? null;
      hasil.set(r.id, kode.map((c) => hitung(c, dasar)));
    }
  }
  return hasil;
}

/**
 * WHERE dan urutan untuk satu permintaan. Filter dan urutan kolom rumus tidak
 * bisa ditulis sebagai SQL: id kontrak yang lolos dihitung di sini, lalu ikut
 * menjadi syarat. `terurut` terisi bila urutannya juga menurut kolom rumus.
 */
async function penyaring(b: Bahan, m: MintaNasional, kecuali?: string): Promise<{ w: string; terurut: string[] | null }> {
  const w = syarat(b, m, kecuali);
  const rumus = b.kolom.filter((k) => k.asal === "rumus");
  const disaring = rumus.filter((k) => k.kode !== kecuali && m.saring?.[k.kode]);
  const diurut = rumus.find((k) => k.kode === m.urut?.kode);
  if (!disaring.length && !diurut) return { w, terurut: null };
  const calon = await q<{ id: string }>(`SELECT d.id::text AS id ${b.dari}${w} ORDER BY ${urutan(b, m)}`, b.params);
  const kode = [...new Set([...disaring, ...(diurut ? [diurut] : [])].map((k) => k.kode))];
  const nilai = await hitungRumus(b, calon.map((x) => x.id), kode);
  const aturan = disaring.map((k) => {
    const s = m.saring![k.kode];
    return { s, n: kode.indexOf(k.kode), pilih: Array.isArray(s.pilih) ? new Set(s.pilih.map((v) => v === null ? "" : String(v))) : null };
  });
  let id = calon.map((x) => x.id).filter((x) => aturan.every((a) => lolosRumus(a.s, a.pilih, nilai.get(x)?.[a.n] ?? null)));
  if (diurut) {
    const n = kode.indexOf(diurut.kode), arah = m.urut!.turun ? -1 : 1, angka = berangka(diurut.tipe);
    const kunci = (x: string) => nilai.get(x)?.[n] ?? "";
    // Sort bersifat stabil: nilai yang sama tetap berurutan cabang lalu nomor kontrak. Kosong di bawah.
    id = id.sort((x, y) => {
      const a = kunci(x), c = kunci(y);
      if (a === "" || c === "") return a === c ? 0 : a === "" ? 1 : -1;
      if (angka) { const p = Number(a), r = Number(c); if (!Number.isNaN(p) && !Number.isNaN(r)) return (p - r) * arah; }
      return String(a).localeCompare(String(c), "id") * arah;
    });
  }
  return { w: `${w} AND d.id = ANY($${b.params.push(id)}::bigint[])`, terurut: diurut ? id : null };
}

/** Mengambil baris menurut id, sesuai urutan id-nya, lalu menghitung kolom rumusnya. */
function pengambil(b: Bahan) {
  const perlu = kebutuhan(b.semua);
  // Kolom LOC yang tampil atau disebut rumus, ditambah cabang dan area.
  const medan = [...TAMBAHAN, ...[...b.loc.values()].filter((k) => perlu.has(k.kolom)).map((k) => ({ ...TAMBAHAN[0], kode: k.kolom }))];
  const pilih = medan.map((k, n) => {
    const l = b.loc.get(k.kode);
    const e = l ? `d."${k.kode}"${l.jenis === "tanggal" ? "::text" : l.jenis === "angka" ? "::float8" : ""}` : ekspresi(b, k)!.nilai;
    return `${e} AS m${n}`;
  });
  const hitung = penghitung(b.semua, Object.fromEntries([...b.loc.values()].map((k) => [k.kolom, k.jenis])), hariIniJakarta());
  const letak = new Map(medan.map((k, i) => [k.kode, "m" + i]));
  const params: any[] = [b.params[0], null];
  const anggota = sqlAnggota(b.rpk, [...b.loc.values()], params).map((g, n) => `${g} AS g${n}`);
  return async (id: string[]): Promise<(BarisNasional & { no: string })[]> => {
    if (!id.length) return [];
    const rows = await q<any>(
      `SELECT ${[...pilih, ...anggota].join(", ")}, d.agreement_no AS no, i.nilai AS isian, i.diubah_pada, COALESCE(u.nama, i.diubah_oleh) AS oleh
         FROM unnest($2::bigint[]) WITH ORDINALITY h(id, n)
         JOIN data_mentah d ON d.id = h.id JOIN cabang_api c ON c.branch_id = d.branch_id
         LEFT JOIN rpk_isian i ON i.periode = $1::date AND i.agreement_no = d.agreement_no
         LEFT JOIN app_user u ON u.nik = i.diubah_oleh ORDER BY h.n`, [params[0], id, ...params.slice(2)]);
    return rows.map((r) => {
      const isi = r.isian ?? {};
      const dasar = (kode: string): Sel => letak.has(kode) ? r[letak.get(kode)!] ?? null : isi[kode] ?? null;
      return {
        no: r.no, sel: b.kolom.map((k) => k.asal === "rumus" ? hitung(k.kode, dasar) : dasar(k.kode)),
        oleh: r.oleh, pada: r.diubah_pada ? new Date(r.diubah_pada).toISOString() : null,
        status: statusIsian(wajibUntuk(b.wajib, b.rpk.filter((_, n) => r["g" + n]).map((g) => g.id)), isi),
      };
    });
  };
}

export async function halamanNasional(m: MintaNasional) {
  const b = await siapkan(m.kelompok);
  const { w, terurut } = await penyaring(b, m);
  const hal = Math.max(0, Math.min(1e5, Math.trunc(Number(m.hal) || 0)));
  const [[{ n }], id] = await Promise.all([
    q<any>(`SELECT count(*)::int AS n ${b.dari}${w}`, b.params),
    terurut ? terurut.slice(hal * PER_HAL, (hal + 1) * PER_HAL).map((x) => ({ id: x }))
      : q<any>(`SELECT d.id ${b.dari}${w} ORDER BY ${urutan(b, m)} LIMIT ${PER_HAL} OFFSET ${hal * PER_HAL}`, b.params),
  ]);
  const baris: BarisNasional[] = (await pengambil(b)(id.map((x) => String(x.id)))).map(({ no: _, ...x }) => x);
  return { kolom: b.kolom, beku: b.beku, periode: periodeRpk(), hal, total: n as number, baris };
}

const PER_AMBIL = 4000;

/**
 * Semua baris yang lolos filter, untuk Excel. Daftar kontraknya dikunci di
 * depan lalu diambil sepotong-sepotong, supaya urutannya tetap walau ada
 * cabang yang mengisi selama berkas disusun.
 */
export async function unduhanNasional(m: MintaNasional) {
  const b = await siapkan(m.kelompok);
  const { w, terurut } = await penyaring(b, m);
  let daftar = await q<{ id: string; no: string }>(`SELECT d.id::text AS id, d.agreement_no AS no ${b.dari}${w} ORDER BY ${urutan(b, m)}`, b.params);
  if (terurut) {
    const peta = new Map(daftar.map((x) => [x.id, x]));
    daftar = terurut.flatMap((x) => peta.get(x) ?? []);
  }
  const ambil = pengambil(b);
  async function* isi() {
    for (let i = 0; i < daftar.length; i += PER_AMBIL) {
      const minta = daftar.slice(i, i + PER_AMBIL);
      const baris = await ambil(minta.map((x) => x.id));
      // Tarikan LOC mengganti seluruh isi tabel. Lebih baik unduhan gagal
      // daripada selesai dengan kontrak yang hilang atau tertukar.
      if (baris.length !== minta.length || baris.some((x, n) => x.no !== minta[n].no)) throw new Error("Data LOC berganti saat berkas disusun.");
      yield baris.map((x) => [...x.sel, NAMA_STATUS[x.status], x.oleh, x.pada] as Sel[]);
    }
  }
  const kolom: KolomExcel[] = [...b.kolom.map((k) => ({ label: k.label, lebar: k.lebar, tipe: k.tipe, isian: k.asal === "isian" })), ...KOLOM_JEJAK];
  return { kolom, beku: b.beku, jumlah: daftar.length, isi: isi() };
}

/** Nilai yang ada di satu kolom, sesudah filter kolom lain diterapkan. */
export async function nilaiNasional(m: MintaNasional, kode: string) {
  const b = await siapkan(m.kelompok);
  const k = b.kolom.find((x) => x.kode === kode);
  const e = k && ekspresi(b, k);
  if (!k || (!e && k.asal !== "rumus")) throw new HttpError(400, "Kolom ini tidak bisa difilter.");
  const { w } = await penyaring(b, m, kode);
  let rows: { v: Sel; n: number }[];
  if (e) {
    rows = await q<any>(
      `SELECT v, count(*)::int AS n FROM (SELECT ${e.jenis === "angka" ? e.nilai : `NULLIF(${e.nilai}, '')`} AS v ${b.dari}${w}) x GROUP BY 1 LIMIT ${MAKS_NILAI + 1}`, b.params);
  } else {
    const id = await q<{ id: string }>(`SELECT d.id::text AS id ${b.dari}${w}`, b.params);
    const jumlah = new Map<Sel, number>();
    for (const [v] of (await hitungRumus(b, id.map((x) => x.id), [kode])).values()) {
      const x = v === "" ? null : v;
      jumlah.set(x, (jumlah.get(x) ?? 0) + 1);
    }
    rows = [...jumlah].map(([v, n]) => ({ v, n }));
  }
  // Terlalu banyak nilai berbeda (nomor kontrak, nama): dicari dengan teks, bukan dicentang.
  return rows.length > MAKS_NILAI ? { isi: [], bebas: true } : { isi: rows, bebas: false };
}

/** Progres pengisian tiap cabang. */
export async function ringkasNasional(kelompok?: string) {
  const b = await siapkan(kelompok);
  return q<{ cabang: string; area: string; kontrak: number; terisi: number; lengkap: number; terakhir: string | null }>(
    `SELECT norm_wilayah(c.cabang) AS cabang, min(c.area) AS area, count(*)::int AS kontrak,
            count(*) FILTER (WHERE ${sqlTerisi(b)})::int AS terisi, count(*) FILTER (WHERE ${sqlLengkap(b)})::int AS lengkap,
            max(i.diubah_pada) AS terakhir ${b.dari} GROUP BY 1 ORDER BY 1`, b.params);
}
