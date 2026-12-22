import { q, sql } from "./db";
import { satuSumber, POLA_NAMA, SumberSalah, type Sumber } from "./sumber";
import { tanggalHariIni } from "./tarik-api";

/**
 * Penarik untuk sumber API tambahan.
 *
 * Bedanya dengan lib/tarik-api.ts: penarik itu tahu persis bentuk satu
 * endpoint — 76 kolom inti, nama fieldnya, dan seluk-beluk pagingnya
 * ditulis di kode. Berkas ini sebaliknya tidak tahu apa-apa soal API yang
 * ditariknya; semua dibaca dari registri sumber_data yang diisi admin:
 * alamat, header, cara paging, jalur larik data di dalam respons, dan
 * pemetaan tiap kolom lewat field_api di katalog kolom.
 *
 * Konsekuensinya disengaja: menambah API ketiga tidak perlu menyentuh
 * berkas ini sama sekali.
 *
 * SEMUA ATAU TIDAK SAMA SEKALI, seperti penarik utama. Baris ditumpuk ke
 * meja sementara dulu; isinya baru dipindahkan kalau seluruh cabang dan
 * seluruh halamannya berhasil. Data setengah jalan yang diam-diam
 * menggantikan data kemarin jauh lebih berbahaya daripada penarikan yang
 * batal terang-terangan.
 */

const COBA_ULANG = 2;
const JEDA_MS = 800;
const SEKALIGUS = 4;
const BARIS_PER_INSERT = 100;
const MAKS_HALAMAN = 500;
const POLA_KOLOM = /^[a-z][a-z0-9_]{0,50}$/;

export type HasilTarikSumber = {
  berhasil: boolean;
  baris: number;
  cabangDiminta: number;
  cabangSukses: number;
  durasiMs: number;
  pesan: string | null;
};

type Baris = Record<string, any>;
type KolomSumber = { kolom: string; jenis: string; field_api: string | null };

const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

const angka = (v: any): number | null => {
  if (v === null || v === undefined || v === "") return null;
  // Angka JSON dan teks berdesimal titik dibaca apa adanya; hanya format
  // Indonesia (1.234.567,89) yang perlu dibersihkan.
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (/^\s*-?\d+(\.\d+)?\s*$/.test(String(v))) return Number(v);
  const n = Number(String(v).replace(/[^\d.,-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

const teks = (v: any): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" || s === "-" ? null : s;
};

const tanggal = (v: any): string | null => {
  const s = teks(v);
  if (!s) return null;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/**
 * Menelusuri jalur bertitik di dalam respons, mis. "result.rows".
 *
 * Kosong berarti responsnya sendiri yang berupa larik. Kalau jalurnya
 * tidak ketemu, dicoba beberapa nama yang lazim sebelum menyerah — bukan
 * untuk menebak-nebak, tapi supaya admin yang belum mengisi jalur_data
 * tetap bisa menguji koneksinya lebih dulu.
 */
function telusuri(j: any, jalur: string | null): any {
  if (!jalur) return j;
  let kini = j;
  for (const bagian of jalur.split(".")) {
    if (kini === null || kini === undefined) return undefined;
    kini = kini[bagian];
  }
  return kini;
}

function bacaBaris(j: any, s: Sumber): Baris[] {
  const dariJalur = telusuri(j, s.jalur_data);
  if (Array.isArray(dariJalur)) return dariJalur;
  const cadangan = (Array.isArray(j) && j) || j?.data || j?.Data || j?.result || j?.rows;
  return Array.isArray(cadangan) ? cadangan : [];
}

export const FORMAT_TANGGAL = ["YYYY-MM-DD", "YYYYMMDD", "DD-MM-YYYY", "YYYYMM", "YYYY-MM"];
function bentukTanggal(tgl: string, format: string) {
  const [y, m, d] = tgl.split("-");
  return format.replace("YYYY", y).replace("MM", m).replace("DD", d);
}

/** Jumlah baris menurut API, bila disebutkan. */
function bacaTotal(j: any, s: Sumber): number | null {
  const m = j?.metadata ?? j?.Metadata ?? j?.meta ?? {};
  const n = Number(s.jalur_total ? telusuri(j, s.jalur_total) : m.total_count ?? m.totalCount ?? m.total);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** URL satu permintaan, dirakit dari parameter yang didaftarkan admin. */
function alamat(s: Sumber, branchId: string | null, tgl: string, halaman: number): string {
  const u = new URL(s.url as string);
  if (s.param_cabang && branchId) u.searchParams.set(s.param_cabang, branchId);
  if (s.param_tanggal) u.searchParams.set(s.param_tanggal, bentukTanggal(tgl, s.format_tanggal));
  if (s.param_halaman) u.searchParams.set(s.param_halaman, String(halaman));
  if (s.param_ukuran) u.searchParams.set(s.param_ukuran, String(s.ukuran_halaman));
  return u.toString();
}

async function ambilHalaman(
  s: Sumber, branchId: string | null, tgl: string, halaman: number,
): Promise<any> {
  const url = alamat(s, branchId, tgl, halaman);
  let galatTerakhir: unknown = null;

  for (let coba = 0; coba <= COBA_ULANG; coba++) {
    if (coba > 0) await tidur(JEDA_MS * coba);
    try {
      const res = await fetch(url, {
        method: s.metode,
        headers: {
          accept: "application/json",
          ...(s.metode === "POST" ? { "content-type": "application/json" } : {}),
          ...s.header,
        },
        body: s.metode === "POST"
          ? JSON.stringify({
              ...(s.badan ?? {}),
              ...(s.param_cabang && branchId ? { [s.param_cabang]: branchId } : {}),
              ...(s.param_tanggal ? { [s.param_tanggal]: bentukTanggal(tgl, s.format_tanggal) } : {}),
              ...(s.param_halaman ? { [s.param_halaman]: halaman } : {}),
              ...(s.param_ukuran ? { [s.param_ukuran]: s.ukuran_halaman } : {}),
            })
          : undefined,
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      galatTerakhir = e;
    }
  }

  throw new Error(
    `${branchId ? `Cabang ${branchId} ` : ""}halaman ${halaman} gagal setelah ` +
    `${COBA_ULANG + 1} percobaan: ` +
    (galatTerakhir instanceof Error ? galatTerakhir.message : String(galatTerakhir)),
  );
}

/**
 * Seluruh halaman satu cabang.
 *
 * Bila API menyebut jumlah barisnya, halaman diambil sampai jumlah itu
 * tercapai — sebagian API membatasi ukuran halaman di bawah yang diminta,
 * sehingga halaman yang "kurang penuh" belum tentu yang terakhir. Tanpa
 * jumlah itu, halaman yang kurang penuh dianggap terakhir. Kurang lebih dari
 * satu halaman = gagal, bukan diam-diam menyimpan data yang bolong.
 */
async function ambilSemuaHalaman(
  s: Sumber, branchId: string | null, tgl: string,
): Promise<Baris[]> {
  if (!s.param_halaman) {
    return bacaBaris(await ambilHalaman(s, branchId, tgl, 1), s);
  }

  const semua: Baris[] = [];
  let total: number | null = null;
  for (let h = 1; h <= MAKS_HALAMAN; h++) {
    const j = await ambilHalaman(s, branchId, tgl, h);
    const baris = bacaBaris(j, s);
    if (h === 1) total = bacaTotal(j, s);
    semua.push(...baris);
    if (!baris.length || (total !== null ? semua.length >= total : baris.length < s.ukuran_halaman)) break;
  }
  if (total !== null && total - semua.length > s.ukuran_halaman) {
    throw new Error(`${branchId ? `Cabang ${branchId} ` : ""}tidak lengkap: terambil ${semua.length} dari ${total} baris.`);
  }
  return semua;
}

async function kolomSumber(kode: string): Promise<KolomSumber[]> {
  const rows = await q<KolomSumber>(
    `SELECT kolom, jenis, field_api
       FROM mentah_kolom
      WHERE sumber = $1
        AND COALESCE(ditarik, true)
        AND NOT COALESCE(turunan, false)
      ORDER BY urutan, kolom`, [kode]);
  return rows.filter((r) => POLA_KOLOM.test(r.kolom));
}

const nilaiKolom = (r: Baris, k: KolomSumber) => {
  const v = r[k.field_api ?? k.kolom];
  return k.jenis === "angka" ? angka(v)
       : k.jenis === "tanggal" ? tanggal(v)
       : teks(v);
};

/**
 * Menarik satu sumber sampai tuntas lalu memindahkannya ke tabel resmi.
 *
 * Mengembalikan hasil, bukan melempar: pemanggilnya (layar admin atau
 * cron) perlu mencatat kegagalan pada baris sumbernya, bukan sekadar
 * membalas galat dan melupakannya.
 */
export async function tarikSumber(kode: string, pemicu: "manual" | "cron" = "manual"): Promise<HasilTarikSumber> {
  const mulai = Date.now();
  const s = await satuSumber(kode);

  // Dua tarikan serentak akan saling mengosongkan meja sementara. Kunci lama
  // (proses mati di tengah jalan) dilepas sendiri setelah 10 menit.
  if (s?.jenis === "api") {
    const kunci = await q(`UPDATE sumber_data SET sedang_sejak = now() WHERE kode = $1
        AND (sedang_sejak IS NULL OR sedang_sejak < now() - interval '10 minutes') RETURNING 1`, [kode]);
    if (!kunci.length) return { berhasil: false, baris: 0, cabangDiminta: 0, cabangSukses: 0, durasiMs: 0, pesan: "Tarikan sebelumnya masih berjalan." };
  }

  const selesai = async (h: Omit<HasilTarikSumber, "durasiMs">) => {
    await q(
      `UPDATE sumber_data
          SET ditarik_pada = now(), baris_terakhir = $2, galat = $3, sedang_sejak = NULL
        WHERE kode = $1`,
      [kode, h.baris, h.berhasil ? null : h.pesan]);
    await q(`INSERT INTO sumber_tarik_log (kode, durasi_ms, berhasil, baris, pesan, pemicu, mulai)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [kode, Date.now() - mulai, h.berhasil, h.baris, h.pesan, pemicu, new Date(mulai).toISOString()]);
    await q(`DELETE FROM sumber_tarik_log WHERE kode = $1 AND id NOT IN (SELECT id FROM sumber_tarik_log WHERE kode = $1 ORDER BY mulai DESC LIMIT 50)`, [kode]);
    return { ...h, durasiMs: Date.now() - mulai };
  };

  if (!s) throw new SumberSalah(`Sumber "${kode}" tidak terdaftar.`);
  if (s.jenis !== "api") {
    throw new SumberSalah(
      `Sumber "${s.nama}" bukan sumber API, jadi tidak bisa ditarik otomatis.`);
  }
  if (!s.url) {
    return selesai({ berhasil: false, baris: 0, cabangDiminta: 0, cabangSukses: 0,
      pesan: "Alamat API belum diisi." });
  }
  if (!POLA_NAMA.test(s.tabel) || !POLA_NAMA.test(s.kunci_gabung)) {
    throw new SumberSalah("Nama tabel atau kunci gabung sumber tidak sah.");
  }

  const kolom = await kolomSumber(kode);
  if (!kolom.length) {
    return selesai({ berhasil: false, baris: 0, cabangDiminta: 0, cabangSukses: 0,
      pesan: "Belum ada kolom terdaftar untuk sumber ini. Pilih field yang diambil di Source API." });
  }

  const fieldKunci = s.field_kunci ?? s.kunci_gabung;
  const tgl = tanggalHariIni();
  const staging = `${s.tabel}_staging`;

  const cabang = s.per_cabang
    ? (await q<{ branch_id: string }>(
        `SELECT branch_id FROM cabang_api WHERE aktif ORDER BY branch_id`))
        .map((c) => c.branch_id)
    : [null];

  if (!cabang.length) {
    return selesai({ berhasil: false, baris: 0, cabangDiminta: 0, cabangSukses: 0,
      pesan: "Belum ada kode cabang aktif di master." });
  }

  try {
    await q(`TRUNCATE ${staging}`);

    /**
     * Satu kontrak hanya boleh punya satu baris — penggabungan ke data
     * utama harus tidak pernah melipatgandakan baris (alasan yang sama
     * dengan keunikan di v15). Kalau API mengembalikan kontrak yang sama
     * dua kali, yang terakhir menang, sama seperti perilaku unggahan
     * Excel saat orang memperbaiki baris di bawahnya.
     */
    const perKontrak = new Map<string, any[]>();
    let sukses = 0, terbaca = 0, tanpaKunci = 0;

    for (let i = 0; i < cabang.length; i += SEKALIGUS) {
      const grup = cabang.slice(i, i + SEKALIGUS);
      const hasil = await Promise.all(
        grup.map((bid) => ambilSemuaHalaman(s, bid, tgl)));

      for (const baris of hasil) {
        for (const r of baris) {
          terbaca++;
          const kunci = teks(r[fieldKunci]);
          if (!kunci) { tanpaKunci++; continue; }
          perKontrak.set(kunci, kolom.map((k) => nilaiKolom(r, k)));
        }
      }
      sukses += grup.length;
    }

    const isi = [...perKontrak.entries()];
    // Tanpa penjagaan ini respons kosong akan menghapus seluruh data lama.
    if (!isi.length) throw new Error(terbaca ? `${terbaca} baris terbaca, tapi field kunci "${fieldKunci}" selalu kosong. Data lama dipertahankan.` : "API tidak mengembalikan baris. Data lama dipertahankan.");
    const ganda = terbaca - tanpaKunci - isi.length;
    const catatan = [ganda > 0 && `${ganda} baris bernomor kontrak sama digabung (dipakai yang terakhir)`, tanpaKunci > 0 && `${tanpaKunci} baris tanpa nomor kontrak dilewati`].filter(Boolean).join("; ") || null;
    const namaKolom = [s.kunci_gabung, ...kolom.map((k) => k.kolom)];
    const perParam = Math.floor(60000 / namaKolom.length);
    const perGrup = Math.max(1, Math.min(BARIS_PER_INSERT, perParam));

    for (let i = 0; i < isi.length; i += perGrup) {
      const grup = isi.slice(i, i + perGrup);
      const params: any[] = [];
      const tuple = grup.map(([kunci, nilai]) => {
        const dasar = params.length;
        params.push(kunci, ...nilai);
        return "(" + Array.from({ length: nilai.length + 1 },
          (_, x) => `$${dasar + x + 1}`).join(",") + ")";
      });
      await q(
        `INSERT INTO ${staging} (${namaKolom.map((c) => `"${c}"`).join(",")})
         VALUES ${tuple.join(",")}`, params);
    }

    /**
     * Pemindahan memakai UPSERT, bukan hapus-lalu-isi.
     *
     * Dengan begitu penanda aktif/nonaktif dan catatan yang disetel admin
     * pada satu kontrak tidak ikut hilang tiap kali data ditarik ulang.
     * Kontrak yang sudah tidak dikembalikan API dihapus di langkah kedua —
     * kalau dibiarkan, angka kontrak yang sudah selesai akan terus ikut
     * dihitung tanpa ada yang menyadarinya.
     */
    const setKolom = kolom.map((k) => `"${k.kolom}" = EXCLUDED."${k.kolom}"`).join(",");
    await sql.transaction([
      sql(
        `INSERT INTO ${s.tabel} (${namaKolom.map((c) => `"${c}"`).join(",")}, ditarik_pada)
         SELECT ${namaKolom.map((c) => `"${c}"`).join(",")}, now() FROM ${staging}
         ON CONFLICT ("${s.kunci_gabung}") DO UPDATE
            SET ${setKolom}, ditarik_pada = now()`),
      sql(
        `DELETE FROM ${s.tabel} t
          WHERE NOT EXISTS (
            SELECT 1 FROM ${staging} g WHERE g."${s.kunci_gabung}" = t."${s.kunci_gabung}")`),
      // Meja sementara dikosongkan di dalam transaksi yang sama, bukan
      // ditinggal berisi sampai tarikan berikutnya — salinan penuh data
      // yang tidak dipakai siapa pun hanya memakan ruang di Neon.
      sql(`TRUNCATE ${staging}`),
    ]);

    return selesai({
      berhasil: true, baris: isi.length,
      cabangDiminta: cabang.length, cabangSukses: sukses, pesan: catatan,
    });
  } catch (e) {
    return selesai({
      berhasil: false, baris: 0,
      cabangDiminta: cabang.length, cabangSukses: 0,
      pesan: e instanceof Error ? e.message : String(e),
    });
  }
}

export type FieldApi = { field: string; jenis: "angka" | "teks" | "tanggal"; contoh: string };
export type HasilUji = { ok: boolean; jumlah: number; total: number | null; jalur: string | null; field: FieldApi[]; kunci: string | null; cocok: number; pesan: string | null };

/** Mencari larik objek di dalam respons, mis. "data" atau "result.rows". */
function deteksiJalur(j: any, awal = "", dalam = 0): string | null {
  if (Array.isArray(j)) return j.length && j[0] && typeof j[0] === "object" ? awal : null;
  if (!j || typeof j !== "object" || dalam > 3) return null;
  for (const [k, v] of Object.entries(j)) {
    const r = deteksiJalur(v, awal ? `${awal}.${k}` : k, dalam + 1);
    if (r !== null) return r;
  }
  return null;
}

/** Field tunggal di seluruh baris contoh beserta tebakan jenisnya. */
function bacaField(baris: Baris[]): FieldApi[] {
  const peta = new Map<string, any[]>();
  for (const r of baris) for (const [k, v] of Object.entries(r ?? {})) {
    if (v !== null && typeof v === "object") continue;
    if (!peta.has(k)) peta.set(k, []);
    if (teks(v) !== null) peta.get(k)!.push(v);
  }
  return [...peta].map(([field, v]) => ({
    field,
    jenis: v.length && v.every((x) => typeof x === "number") ? "angka" : v.length && v.every((x) => tanggal(x)) ? "tanggal" : "teks",
    contoh: v.length ? String(v[0]).slice(0, 60) : "",
  }));
}

/**
 * Mencoba satu permintaan dari konfigurasi yang belum tentu tersimpan, lalu
 * melaporkan field yang terbaca dan berapa nomor kontraknya yang cocok
 * dengan LOC — kunci yang salah ketahuan sebelum disimpan.
 */
export async function ujiSumber(s: Sumber): Promise<HasilUji> {
  const kosong: HasilUji = { ok: false, jumlah: 0, total: null, jalur: null, field: [], kunci: null, cocok: 0, pesan: null };
  if (!s.url) return { ...kosong, pesan: "Alamat API belum diisi." };
  const cabang = s.per_cabang
    ? (await q<{ branch_id: string }>(`SELECT branch_id FROM cabang_api WHERE aktif ORDER BY branch_id LIMIT 3`)).map((c) => c.branch_id) : [null];
  if (!cabang.length) return { ...kosong, pesan: "Belum ada kode cabang aktif di master." };
  try {
    // Cabang pertama bisa saja kosong; dicoba sampai tiga.
    for (const bid of cabang) {
      const j = await ambilHalaman(s, bid, tanggalHariIni(), 1);
      const dariIsian = s.jalur_data ? telusuri(j, s.jalur_data) : undefined;
      const jalur = Array.isArray(dariIsian) ? s.jalur_data : deteksiJalur(j);
      const baris = jalur === null ? [] : bacaBaris(j, { ...s, jalur_data: jalur || null });
      if (!baris.length) continue;
      const field = bacaField(baris);
      const kunci = s.field_kunci && field.some((f) => f.field === s.field_kunci) ? s.field_kunci
        : field.find((f) => /^(agreement|contract|kontrak)[_ ]?(no|number|nomor)?$/i.test(f.field) || /^no[_ ]?(agreement|kontrak)$/i.test(f.field))?.field ?? null;
      let cocok = 0;
      if (kunci) {
        const nomor = [...new Set(baris.map((r) => teks(r[kunci])).filter(Boolean))];
        const [r] = await q<{ n: number }>(`SELECT count(DISTINCT agreement_no)::int AS n FROM data_mentah WHERE agreement_no = ANY($1::text[])`, [nomor]);
        cocok = r?.n ?? 0;
      }
      return { ok: true, jumlah: baris.length, total: bacaTotal(j, s), jalur: jalur || null, field, kunci, cocok, pesan: null };
    }
    return { ...kosong, pesan: "Permintaan berhasil, tapi tidak ada baris yang terbaca." };
  } catch (e) {
    return { ...kosong, pesan: e instanceof Error ? e.message : String(e) };
  }
}
