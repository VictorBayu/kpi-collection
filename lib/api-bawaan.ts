import { q } from "./db";

/** API yang penariknya khusus; hanya alamatnya yang bisa diubah dari layar. */
export type KodeBawaan = "loc" | "wo" | "lkh" | "karyawan" | "cg";
const DASAR = "https://api2-collar.smartfinance.co.id/api/v1";
export const API_BAWAAN: { kode: KodeBawaan; nama: string; url: string; cron: string; tabel: string }[] = [
  { kode: "loc", nama: "LOC", url: `${DASAR}/getsaldoawalloc`, cron: "/api/cron/tarik", tabel: "data_mentah" },
  { kode: "wo", nama: "LOC WO", url: `${DASAR}/getsaldoawalloc?show_wo_only=true`, cron: "/api/cron/tarik-wo", tabel: "data_mentah_wo" },
  { kode: "lkh", nama: "LKH", url: `${DASAR}/getreportlkh`, cron: "/api/cron/tarik-lkh", tabel: "lkh_aktivitas" },
  { kode: "karyawan", nama: "Karyawan", url: `${DASAR}/employee-assignments?limit=all`, cron: "/api/cron/tarik-karyawan", tabel: "karyawan_api" },
  { kode: "cg", nama: "Collection Group", url: `${DASAR}/getAllListCollectionGroup`, cron: "/api/cron/tarik-karyawan", tabel: "karyawan_api" },
];

/** Alamat yang berlaku: yang diatur admin, atau bawaan kode. */
export async function alamatBawaan(kode: KodeBawaan): Promise<string> {
  const [r] = await q<{ url: string }>(`SELECT url FROM api_bawaan WHERE kode = $1`, [kode]).catch(() => []);
  return r?.url ?? API_BAWAAN.find((a) => a.kode === kode)!.url;
}

/** Menempelkan parameter ke alamat yang mungkin sudah punya parameter sendiri. */
export function denganParam(url: string, param: Record<string, string | number>): string {
  const u = new URL(url);
  for (const [k, v] of Object.entries(param)) u.searchParams.set(k, String(v));
  return u.toString();
}
