import { q } from "./db";

/**
 * Pencocokan nama collector di RAL ke NIK karyawan.
 *
 * Nama dibandingkan dengan dua sumber sekaligus: Pengguna & Akses dan API
 * karyawan (ejaannya sering lebih dekat ke RAL). Tanda baca diabaikan.
 *
 *  1. Satu karyawan bernama itu → dia, di cabang mana pun (PIC bisa dirotasi),
 *     kecuali ada pemetaan manual, yang selalu didahulukan.
 *  2. Beberapa karyawan bernama sama → dipastikan per kontrak lewat Collection
 *     Group RAL. Cabang di API didahulukan karena mengikuti rotasi; cabang di
 *     Pengguna & Akses hanya cadangan.
 *  3. Cabang tidak memastikan → pemetaan manual, kalau ada.
 */
export type Karyawan = { nik: string; nama: string; jabatan: string | null; cabang: string | null };
type Data = Karyawan & { kunci: Set<string>; cabangApi: Set<string>; cabangUser: string };
export type Cocok = { nik: string | null; cara: "peta" | "nama" | "cabang" | null; calon: Karyawan[] };

export const kunciNama = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
/** Pasangan kunciNama() di SQL. */
export const SQL_KUNCI_NAMA = (x: string) => `btrim(regexp_replace(upper(COALESCE(${x}, '')), '[^A-Z0-9]+', ' ', 'g'))`;
/** "CG SURABAYA 2", "CG_SURABAYA 2", "SURABAYA 2" → "SURABAYA2" */
export const kunciCabang = (s: unknown) => String(s ?? "").toUpperCase().replace(/^\s*(CG|SMF)[_ ]+/, "").replace(/[^A-Z0-9]/g, "");

const pasangan = (s: string) => { const t = s.replace(/ /g, ""); const m = new Map<string, number>(); for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); m.set(k, (m.get(k) ?? 0) + 1); } return m; };
/** Kemiripan dua nama, 0–1 (koefisien Dice atas pasangan huruf). */
export function mirip(a: string, b: string) {
  const x = pasangan(a), y = pasangan(b);
  let sama = 0, n = 0;
  for (const [k, v] of x) { sama += Math.min(v, y.get(k) ?? 0); n += v; }
  for (const v of y.values()) n += v;
  return n ? (2 * sama) / n : 0;
}

export async function muatPencocok() {
  const [orang, peta] = await Promise.all([
    q<any>(`SELECT u.nik, u.nama, k.nama AS nama_api, COALESCE(k.jabatan, u.jabatan) AS jabatan, u.cabang AS cabang_user, k.cabang AS cabang_api, k.area_tagih
              FROM app_user u LEFT JOIN karyawan_api k ON k.nik = u.nik WHERE u.nama IS NOT NULL OR k.nama IS NOT NULL`),
    q<any>(`SELECT nama_norm, nik FROM collector_peta`),
  ]);
  const semua: Data[] = orang.map((o) => ({
    nik: o.nik, nama: o.nama_api ?? o.nama, jabatan: o.jabatan, cabang: o.cabang_api ?? o.cabang_user,
    kunci: new Set([kunciNama(o.nama), kunciNama(o.nama_api)].filter(Boolean)),
    cabangApi: new Set([kunciCabang(o.cabang_api), kunciCabang(o.area_tagih)].filter(Boolean)), cabangUser: kunciCabang(o.cabang_user),
  }));
  const perNama = new Map<string, Data[]>();
  for (const o of semua) for (const k of o.kunci) perNama.set(k, [...(perNama.get(k) ?? []), o]);
  const perNik = new Map(semua.map((o) => [o.nik, o]));
  const mPeta = new Map<string, string>(peta.map((p) => [kunciNama(p.nama_norm), p.nik]));
  const ringkas = ({ nik, nama, jabatan, cabang }: Data): Karyawan => ({ nik, nama, jabatan, cabang });

  return {
    karyawan: (nik: string): Karyawan | null => { const o = perNik.get(nik); return o ? ringkas(o) : null; },
    /** Semua ejaan nama milik satu NIK, termasuk yang dipetakan kepadanya. */
    ejaan: (nik: string) => [...new Set([...(perNik.get(nik)?.kunci ?? []), ...[...mPeta].filter(([, n]) => n === nik).map(([k]) => k)])],
    cocokkan(nama: unknown, collectionGroup: unknown): Cocok {
      const k = kunciNama(nama), dipetakan = mPeta.get(k), ada = k ? perNama.get(k) ?? [] : [];
      const calon = ada.map(ringkas);
      if (ada.length > 1) {
        const cg = kunciCabang(collectionGroup);
        const api = ada.filter((o) => o.cabangApi.has(cg));
        const pilih = api.length ? api : ada.filter((o) => !o.cabangApi.size && o.cabangUser === cg);
        if (cg && pilih.length === 1) return { nik: pilih[0].nik, cara: "cabang", calon };
      }
      if (dipetakan) return { nik: dipetakan, cara: "peta", calon };
      return ada.length === 1 ? { nik: ada[0].nik, cara: "nama", calon } : { nik: null, cara: null, calon };
    },
    /** Karyawan dengan nama paling mirip; di luar cabang RAL syaratnya lebih ketat. Hanya usulan. */
    saran(nama: unknown, collectionGroup: string[]): Karyawan | null {
      const k = kunciNama(nama), cg = new Set(collectionGroup.map(kunciCabang));
      let terbaik: Data | null = null, nilai = 0;
      for (const o of semua) {
        const secabang = cg.has(o.cabangUser) || [...o.cabangApi].some((c) => cg.has(c));
        const s = Math.max(...[...o.kunci].map((x) => mirip(k, x)));
        if (s >= (secabang ? 0.7 : 0.88) && s + (secabang ? 0.1 : 0) > nilai) { terbaik = o; nilai = s + (secabang ? 0.1 : 0); }
      }
      return terbaik ? ringkas(terbaik) : null;
    },
  };
}
