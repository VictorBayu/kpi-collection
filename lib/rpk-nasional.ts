import { q } from "./db";
import { HttpError } from "./auth";
import { berangka, bertanggal, gabungTata, hariIniJakarta, kebutuhan, KUNCI_RPK, penghitung, statusIsian, wajibUntuk, type KelompokRpk, type KolomLoc, type KolomRpk, type Sel } from "./rpk";
import { daftarKelompok, daftarKolomRpk, katalogLoc, periodeRpk, pilihKelompok, settingRpk, sqlAnggota } from "./rpk-db";
import { bacaPosisi, isianDisimpan, locDisimpan, PERLU_V61, rumusDisimpan } from "./rpk-riwayat";
import { KOLOM_JEJAK, NAMA_STATUS, type KolomExcel } from "./excel-rpk";

/**
 * RPK Nasional: isian semua cabang digabung dalam satu tabel.
 *
 * Jumlahnya bisa puluhan ribu kontrak, jadi berbeda dari lembar cabang,
 * filter, urutan, dan halamannya dikerjakan database; browser hanya menerima
 * satu halaman. Kolom rumus dihitung di aplikasi, jadi begitu difilter atau
 * diurutkan, nilainya dihitung dulu untuk semua kontrak yang lolos filter lain.
 *
 * Dengan `posisi`, semua kontrak tetap muncul, tetapi isiannya diambil dari
 * riwayat harian: keadaan terakhir dari tanggal 1 sampai tanggal itu. Kolom LOC
 * dan rumus yang ikut disimpan memakai nilai simpanannya, sisanya data LOC saat ini.
 * Kontrak yang pernah diisi tetapi sudah hilang dari tarikan ikut ditampilkan.
 */
export const PER_HAL = 100;
const MAKS_NILAI = 300;
const PER_HITUNG = 10000;
export type StatusNasional = "terisi" | "lengkap" | "belum" | "semua";
export type SaringNasional = { pilih?: Sel[]; min?: string; maks?: string; teks?: string };
export type MintaNasional = { posisi?: string; kelompok?: string; hal?: number; cari?: string; status?: StatusNasional; saring?: Record<string, SaringNasional>; urut?: { kode: string; turun: boolean } | null };
export type BarisNasional = { no: string; sel: Sel[]; oleh: string | null; pada: string | null; status: "kosong" | "sebagian" | "lengkap" };

/** Kolom tambahan khusus nasional. */
const TAMBAHAN: KolomRpk[] = [
  { kode: "n_cabang", label: "Cabang", asal: "loc", tipe: "teks", opsi: {}, rumus: null, wajib: false, tampil: true, urutan: -2, lebar: 130 },
  { kode: "n_area", label: "Area", asal: "loc", tipe: "teks", opsi: {}, rumus: null, wajib: false, tampil: true, urutan: -1, lebar: 170 },
];
const JEJAK: KolomRpk[] = [
  { ...TAMBAHAN[0], kode: "n_update", label: "Jumlah Update", tipe: "angka", lebar: 100 },
  { ...TAMBAHAN[0], kode: "n_terakhir", label: "Update Terakhir", tipe: "tanggal", lebar: 122 },
];

type Bahan = {
  posisi: string | null; periode: string; simpanan: Set<string>; rumusSimpanan: Set<string>;
  /** Ekspresi cabang, area, nomor kontrak, dan kunci barisnya; berbeda antara data saat ini dan posisi. */
  cabang: string; no: string; id: string; tabel: string; tabelId: string; menurutId: (n: number) => string;
  semua: KolomRpk[]; kolom: KolomRpk[]; loc: Map<string, KolomLoc>; beku: number; dari: string; params: any[]; wajib: KolomRpk[]; isian: KolomRpk[]; rpk: KelompokRpk[]; semuaRpk: KelompokRpk[]; anggota: string[] };

/**
 * Keanggotaan RPK di posisi lama. Mengikuti aturan saat ini, sama seperti
 * tampilan biasa. RPK yang tercatat baru dipakai bila kontraknya sekarang tidak
 * masuk RPK mana pun (mis. sudah lunas atau hilang dari LOC).
 */
function anggotaPosisi(rpk: KelompokRpk[], semua: KelompokRpk[], loc: KolomLoc[], params: any[]): string[] {
  // Tanpa data LOC, syarat seperti "bukan salah satu dari" akan selalu lolos.
  const aturan = new Map(sqlAnggota(semua, loc, params).map((g, n) => [semua[n].id, `(d.agreement_no IS NOT NULL AND ${g})`]));
  const luar = `NOT (${[...aturan.values()].join(" OR ")})`;
  return rpk.map((k) => `(${aturan.get(k.id)} OR (${luar} AND COALESCE(${Number(k.id)} = ANY(i.rpk), FALSE)))`);
}

async function siapkan(kelompok?: string, minta?: unknown): Promise<Bahan> {
  const posisi = bacaPosisi(minta);
  const [master, daftarLoc, setting, kelompokSemua] = await Promise.all([daftarKolomRpk(), katalogLoc(), settingRpk(), daftarKelompok()]);
  if (posisi && !setting.riwayat) throw new HttpError(409, PERLU_V61);
  const rpk = pilihKelompok(kelompokSemua, kelompok);
  const { kolom: semua, beku } = gabungTata(master, rpk, setting.beku);
  // Isian yang tidak disimpan akan tampak kosong di posisi lama, jadi kolomnya tidak ditampilkan.
  const disimpan = posisi ? new Set(isianDisimpan(master, setting.riwayat!).map((k) => k.kode)) : null;
  const tampil = semua.filter((k) => k.tampil && (!disimpan || k.asal !== "isian" || disimpan.has(k.kode)));
  const bekuTampil = tampil.filter((k) => semua.indexOf(k) < beku).length;
  const periode = posisi ? posisi.slice(0, 8) + "01" : periodeRpk();
  const params: any[] = [periode];
  const anggota = posisi ? anggotaPosisi(rpk, kelompokSemua, daftarLoc, params) : sqlAnggota(rpk, daftarLoc, params);
  // Tanggalnya sudah lolos bacaPosisi, jadi aman ditulis langsung.
  const catatan = `FROM rpk_riwayat WHERE periode = $1::date AND tanggal <= '${posisi}'::date`;
  const susun = (riwayat: string) => `FROM (SELECT agreement_no AS no FROM data_mentah UNION SELECT agreement_no ${catatan}) k
       LEFT JOIN data_mentah d ON d.agreement_no = k.no
       ${riwayat}
       LEFT JOIN (SELECT branch_id, norm_wilayah(cabang) AS nama FROM cabang_api) b ON b.branch_id = d.branch_id
       LEFT JOIN (SELECT norm_wilayah(cabang) AS nama, min(area) AS area FROM cabang_api GROUP BY 1) c ON c.nama = COALESCE(i.cabang, b.nama)`;
  const tabel = posisi ? susun(`LEFT JOIN (SELECT DISTINCT ON (agreement_no) * ${catatan} ORDER BY agreement_no, tanggal DESC) i ON i.agreement_no = k.no`)
    : `FROM data_mentah d
       JOIN cabang_api c ON c.branch_id = d.branch_id
       LEFT JOIN rpk_isian i ON i.periode = $1::date AND i.agreement_no = d.agreement_no`;
  // Untuk sedikit kontrak, catatan terakhirnya dicari satu per satu lewat indeks, bukan menyusun seluruh bulan.
  const tabelId = posisi ? susun(`LEFT JOIN LATERAL (SELECT * ${catatan} AND agreement_no = k.no ORDER BY tanggal DESC LIMIT 1) i ON TRUE`) : tabel;
  const no = posisi ? "k.no" : "d.agreement_no";
  const isian = tampil.filter((k) => k.asal === "isian");
  return {
    posisi, periode, tabel, tabelId, no, cabang: posisi ? "COALESCE(i.cabang, b.nama)" : "norm_wilayah(c.cabang)", id: posisi ? no : "d.id::text",
    menurutId: (n) => posisi ? `${no} = ANY($${n}::text[])` : `d.id = ANY($${n}::bigint[])`,
    simpanan: new Set(posisi ? locDisimpan(daftarLoc, setting.riwayat!).map((k) => k.kolom) : []),
    rumusSimpanan: new Set(posisi ? rumusDisimpan(master, setting.riwayat!).map((k) => k.kode) : []),
    // Area dan jejak update disisipkan sesudah kolom beku supaya tidak memakan tempat yang diam.
    semua, kolom: [TAMBAHAN[0], ...tampil.slice(0, bekuTampil), TAMBAHAN[1], ...(setting.riwayat ? JEJAK : []), ...tampil.slice(bekuTampil)],
    loc: new Map(daftarLoc.map((k) => [k.kolom, k])), beku: bekuTampil + 1, params, isian, rpk, semuaRpk: kelompokSemua, anggota, wajib: isian.filter((k) => k.wajib),
    dari: `${tabel} WHERE ${no} IS NOT NULL${posisi ? " AND (i.cabang IS NOT NULL OR b.nama IS NOT NULL)" : ""} AND (${anggota.join(" OR ")})`,
  };
}

/** Nilai kolom LOC; di posisi lama, yang ikut disimpan diambil dari simpanannya. */
function sqlLoc(b: Bahan, kode: string): string {
  if (b.posisi && kode === KUNCI_RPK) return b.no;
  const j = b.loc.get(kode)!.jenis, cor = j === "tanggal" ? "::text" : j === "angka" ? "::float8" : "";
  const kini = `d."${kode}"${cor}`;
  return b.simpanan.has(kode) ? `(CASE WHEN jsonb_exists(i.nilai, '${kode}') THEN (i.nilai->>'${kode}')${cor} ELSE ${kini} END)` : kini;
}

/** Hasil rumus: di posisi lama dari simpanannya bila ada, selain itu dihitung. */
const nilaiRumus = (b: Bahan, kode: string, isian: Record<string, Sel> | null, hitung: () => Sel): Sel =>
  b.rumusSimpanan.has(kode) && isian && kode in isian ? isian[kode] : hitung();

/** Ekspresi SQL satu kolom. Kodenya selalu berasal dari pengaturan, bukan dari permintaan. */
function ekspresi(b: Bahan, k: KolomRpk): { nilai: string; jenis: "teks" | "angka" | "tanggal" } | null {
  if (k.kode === "n_cabang") return { nilai: b.cabang, jenis: "teks" };
  if (k.kode === "n_area") return { nilai: "c.area", jenis: "teks" };
  if (k.kode === "n_update") return { nilai: "i.jumlah_update::float8", jenis: "angka" };
  if (k.kode === "n_terakhir") return { nilai: "(i.diubah_pada AT TIME ZONE 'Asia/Jakarta')::date::text", jenis: "tanggal" };
  if (k.asal === "rumus" || (k.asal === "loc" && !b.loc.has(k.kode))) return null;
  const asli = k.asal === "isian" ? "teks" : b.loc.get(k.kode)!.jenis;
  const e = k.asal === "isian" ? `(i.nilai->>'${k.kode}')` : sqlLoc(b, k.kode);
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
    + `${b.cabang}, ${b.no}`;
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
  const pilih = loc.map((k, n) => `, ${sqlLoc(b, k.kolom)} AS m${n}`).join("");
  const letak = new Map(loc.map((k, n) => [k.kolom, "m" + n]));
  const hitung = penghitung(b.semua, Object.fromEntries([...b.loc.values()].map((k) => [k.kolom, k.jenis])), b.posisi ?? hariIniJakarta());
  const hasil = new Map<string, Sel[]>();
  for (let i = 0; i < id.length; i += PER_HITUNG) {
    const rows = await q<any>(
      `SELECT ${b.id} AS id, i.nilai AS isian${pilih} ${b.tabelId} WHERE ${b.menurutId(2)}`, [b.params[0], id.slice(i, i + PER_HITUNG)]);
    for (const r of rows) {
      const dasar = (c: string): Sel => letak.has(c) ? r[letak.get(c)!] ?? null : r.isian?.[c] ?? null;
      hasil.set(r.id, kode.map((c) => nilaiRumus(b, c, r.isian, () => hitung(c, dasar))));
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
  const calon = await q<{ id: string }>(`SELECT ${b.id} AS id ${b.dari}${w} ORDER BY ${urutan(b, m)}`, b.params);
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
  return { w: `${w} AND ${b.menurutId(b.params.push(id))}`, terurut: diurut ? id : null };
}

/** Mengambil baris menurut id, sesuai urutan id-nya, lalu menghitung kolom rumusnya. */
function pengambil(b: Bahan) {
  const perlu = kebutuhan(b.semua);
  // Kolom LOC yang tampil atau disebut rumus, ditambah cabang dan area.
  const jejak = b.kolom.filter((k) => JEJAK.includes(k));
  const medan = [...TAMBAHAN, ...jejak, ...[...b.loc.values()].filter((k) => perlu.has(k.kolom)).map((k) => ({ ...TAMBAHAN[0], kode: k.kolom }))];
  const pilih = medan.map((k, n) => {
    const l = b.loc.get(k.kode);
    const e = l ? sqlLoc(b, k.kode) : ekspresi(b, k)!.nilai;
    return `${e} AS m${n}`;
  });
  const hitung = penghitung(b.semua, Object.fromEntries([...b.loc.values()].map((k) => [k.kolom, k.jenis])), b.posisi ?? hariIniJakarta());
  const letak = new Map(medan.map((k, i) => [k.kode, "m" + i]));
  const params: any[] = [b.params[0], null];
  // Aturannya ditulis ulang karena nomor parameternya berbeda dari kueri utama.
  const loc = [...b.loc.values()];
  const anggota = (b.posisi ? anggotaPosisi(b.rpk, b.semuaRpk, loc, params) : sqlAnggota(b.rpk, loc, params)).map((g, n) => `${g} AS g${n}`);
  return async (id: string[]): Promise<BarisNasional[]> => {
    if (!id.length) return [];
    const rows = await q<any>(
      `SELECT ${[...pilih, ...anggota].join(", ")}, ${b.id} AS id, ${b.no} AS no, i.nilai AS isian, i.diubah_pada, COALESCE(u.nama, i.diubah_oleh) AS oleh
         ${b.tabelId} LEFT JOIN app_user u ON u.nik = i.diubah_oleh WHERE ${b.menurutId(2)}`, [params[0], id, ...params.slice(2)]);
    const letakId = new Map(id.map((x, n) => [x, n]));
    rows.sort((x, y) => letakId.get(x.id)! - letakId.get(y.id)!);
    return rows.map((r) => {
      const isi = r.isian ?? {};
      const dasar = (kode: string): Sel => letak.has(kode) ? r[letak.get(kode)!] ?? null : isi[kode] ?? null;
      return {
        no: r.no, sel: b.kolom.map((k) => k.asal === "rumus" ? nilaiRumus(b, k.kode, isi, () => hitung(k.kode, dasar)) : dasar(k.kode)),
        oleh: r.oleh, pada: r.diubah_pada ? new Date(r.diubah_pada).toISOString() : null,
        status: statusIsian(wajibUntuk(b.wajib, b.rpk.filter((_, n) => r["g" + n]).map((g) => g.id)), isi),
      };
    });
  };
}

export async function halamanNasional(m: MintaNasional) {
  const b = await siapkan(m.kelompok, m.posisi);
  const { w, terurut } = await penyaring(b, m);
  const hal = Math.max(0, Math.min(1e5, Math.trunc(Number(m.hal) || 0)));
  const [[{ n }], id] = await Promise.all([
    q<any>(`SELECT count(*)::int AS n ${b.dari}${w}`, b.params),
    terurut ? terurut.slice(hal * PER_HAL, (hal + 1) * PER_HAL).map((x) => ({ id: x }))
      : q<any>(`SELECT ${b.id} AS id ${b.dari}${w} ORDER BY ${urutan(b, m)} LIMIT ${PER_HAL} OFFSET ${hal * PER_HAL}`, b.params),
  ]);
  const baris: BarisNasional[] = await pengambil(b)(id.map((x) => String(x.id)));
  return { kolom: b.kolom, beku: b.beku, periode: b.periode, posisi: b.posisi, simpanan: [...b.simpanan], hal, total: n as number, baris };
}

const PER_AMBIL = 4000;

/**
 * Semua baris yang lolos filter, untuk Excel. Daftar kontraknya dikunci di
 * depan lalu diambil sepotong-sepotong, supaya urutannya tetap walau ada
 * cabang yang mengisi selama berkas disusun.
 */
export async function unduhanNasional(m: MintaNasional) {
  const b = await siapkan(m.kelompok, m.posisi);
  const { w, terurut } = await penyaring(b, m);
  let daftar = await q<{ id: string; no: string }>(`SELECT ${b.id} AS id, ${b.no} AS no ${b.dari}${w} ORDER BY ${urutan(b, m)}`, b.params);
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
  const b = await siapkan(m.kelompok, m.posisi);
  const k = b.kolom.find((x) => x.kode === kode);
  const e = k && ekspresi(b, k);
  if (!k || (!e && k.asal !== "rumus")) throw new HttpError(400, "Kolom ini tidak bisa difilter.");
  const { w } = await penyaring(b, m, kode);
  let rows: { v: Sel; n: number }[];
  if (e) {
    rows = await q<any>(
      `SELECT v, count(*)::int AS n FROM (SELECT ${e.jenis === "angka" ? e.nilai : `NULLIF(${e.nilai}, '')`} AS v ${b.dari}${w}) x GROUP BY 1 LIMIT ${MAKS_NILAI + 1}`, b.params);
  } else {
    const id = await q<{ id: string }>(`SELECT ${b.id} AS id ${b.dari}${w}`, b.params);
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
export async function ringkasNasional(kelompok?: string, posisi?: unknown) {
  const b = await siapkan(kelompok, posisi);
  return q<{ cabang: string; area: string; kontrak: number; terisi: number; lengkap: number; terakhir: string | null }>(
    `SELECT ${b.cabang} AS cabang, min(c.area) AS area, count(*)::int AS kontrak,
            count(*) FILTER (WHERE ${sqlTerisi(b)})::int AS terisi, count(*) FILTER (WHERE ${sqlLengkap(b)})::int AS lengkap,
            max(i.diubah_pada) AS terakhir ${b.dari} GROUP BY 1 ORDER BY 1`, b.params);
}
