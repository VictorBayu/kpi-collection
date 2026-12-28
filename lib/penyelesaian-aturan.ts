/**
 * Aturan insentif penyelesaian yang dipakai server dan layar. Tanpa akses
 * database, supaya layar pengaturan memakai rumus yang sama dengan mesin.
 */

/** RAL dipakai mulai sekian hari sebelum tanggal 1 periode. */
export const RAL_HARI = 17;

/** Rentang Start Date RAL untuk sebuah periode (YYYY-MM-01), sampai akhir bulan. */
export function jendelaRal(periode: string, hariSebelum: number) {
  const [y, m] = periode.split("-").map(Number);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { dari: iso(Date.UTC(y, m - 1, 1) - hariSebelum * 86400000), sampai: iso(Date.UTC(y, m, 0)) };
}

/** Batas awal tanggal pelunasan: tanggal 1 periode itu, atau tanggal tetap bila otomatisnya dimatikan. */
export const lunasMulai = (periode: string, st: { lunas_otomatis: boolean; lunas_mulai: string }) =>
  st.lunas_otomatis ? `${periode.slice(0, 7)}-01` : st.lunas_mulai;

export const tglGaring = (iso: string) => iso.split("-").reverse().join("/");

/** Kalimat alasan versi lama; hasil yang terkunci sejak diajukan masih menyimpannya. */
const LAMA: [RegExp, string][] = [
  [/^tidak ada RAL dalam jendela periode$/, "Tidak ada RAL dalam periode perhitungan"],
  [/^potong funding \(E\.2i\)$/, "Kontrak Potong Funding"],
  [/^klaim asuransi \(E\.2h\)$/, "Kontrak Klaim Asuransi"],
  [/^biaya pihak ketiga \((.*)\)$/, "Biaya Pihak Ketiga ($1)"],
  [/^pelunasan sebelum (\S+) tidak dihitung$/, "Pelunasan < $1"],
];
const TOLAK_HO = "ditolak saat validasi: ";
const potong = (s: string | null | undefined) => {
  const t = s ?? "", i = t.toLowerCase().indexOf(TOLAK_HO);   // keterangan HO bisa memuat "; "
  return [...(i < 0 ? t : t.slice(0, i)).split("; "), ...(i < 0 ? [] : [t.slice(i)])].filter(Boolean);
};

/** Samakan kalimat alasan lama dan baru, tanpa pengulangan. Baris "catatan: …" dibiarkan. */
export function rapikanAlasan(s: string | null): string | null {
  const isi = potong(s).map((a) => {
    if (a.startsWith("catatan")) return a;
    for (const [pola, ganti] of LAMA) if (pola.test(a)) return a.replace(pola, ganti);
    return a.charAt(0).toUpperCase() + a.slice(1);
  });
  return isi.length ? [...new Set(isi)].join("; ") : null;
}

export const dibayar = (r: { berhak: boolean; insentif_akhir: unknown }) => r.berhak && Number(r.insentif_akhir) > 0;

/** Kelompok alasan satu kontrak yang tidak dibayar; bisa lebih dari satu. */
export function kelompokAlasan(r: { berhak: boolean; insentif_akhir: unknown; alasan: string | null }): string[] {
  if (dibayar(r)) return [];
  if (r.berhak) return [(r.alasan ?? "").includes("Cash In kosong") ? "Cash In kosong" : "Nominal insentif nol"];
  const k = potong(rapikanAlasan(r.alasan)).filter((a) => !a.startsWith("catatan")).map((a) =>
    a.toLowerCase().startsWith(TOLAK_HO) ? "Ditolak HO"
      : /^Nama collector ".*" dipakai/.test(a) ? "Nama collector dipakai lebih dari satu karyawan"
        : /^Nama collector ".*" belum dikenali/.test(a) ? "Nama collector belum dikenali" : a);
  return k.length ? [...new Set(k)] : ["Tanpa keterangan"];
}
