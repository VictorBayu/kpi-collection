import { keTgl } from "./rpk-rumus";
import type { KolomRpk, Sel } from "./rpk";

/**
 * Warna header kolom rumus dan penanda isian yang perlu dicek cabang.
 * Murni: dipakai lembar cabang, layar pengaturan, dan API.
 */
export type SetelanTampilan = { warnaRumus: string; pd: number; odm1: string[] };
export const TAMPILAN_BAWAAN: SetelanTampilan = { warnaRumus: "#CCFBF1", pd: 50, odm1: ["Stay", "Flow"] };
export const WARNA_SIAP: [string, string][] = [
  ["#CCFBF1", "Toska"], ["#BAE6FD", "Biru langit"], ["#E9D5FF", "Ungu"], ["#FBCFE8", "Merah muda"], ["#FEF08A", "Kuning"], ["#E2E8F0", "Abu-abu"], ["#0F766E", "Toska tua"],
];
export const AMBANG_PD = [10, 20, 30, 40, 50, 60, 70, 80, 90];
export const warnaSah = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);

const terang = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Warna tulisan di atas latar itu; selalu minimal 4,5 : 1, warna apa pun yang dipilih. */
export function warnaTulisan(latar: string): string {
  const l = terang(latar);
  if ((l + 0.05) / (terang("#0F172A") + 0.05) >= 4.5) return "#0F172A";
  return 1.05 / (l + 0.05) >= 4.5 ? "#FFFFFF" : "#000000";
}
/** Properti CSS untuk lembar; dipakai `.rpk-kol.rumus`. */
export const gayaRumus = (warna: string) => ({ "--rumus": warna, "--rumus-tulisan": warnaTulisan(warna) }) as Record<string, string>;

export const KOLOM_TANGGAL = "i_tanggal_janji_bayar", KOLOM_PLAN = "i_realisasi";
const BAYAR_LALU = "tgl_value_akhir_lalu", JATUH_TEMPO = "due_date_harian", SKOR = "collectionscore", ODM1 = "odm1";

/** Kolom LOC yang harus ikut diambil supaya penandanya bisa dihitung. */
export const kebutuhanPenanda = (kolom: KolomRpk[]): string[] => kolom.filter((k) => k.tampil)
  .flatMap((k) => k.kode === KOLOM_TANGGAL ? [BAYAR_LALU, JATUH_TEMPO] : k.kode === KOLOM_PLAN ? [SKOR, ODM1] : []);

export type KodePenanda = "bayar_lalu" | "jatuh_tempo" | "pd_tinggi" | "pd_rendah";
export type Kategori = { kode: KodePenanda; label: string; ringkas: string; gawat?: boolean };
/** Kategori tiap kolom, dengan batas yang sedang berlaku. */
export const kategoriPenanda = (s: SetelanTampilan): Record<string, Kategori[]> => ({
  [KOLOM_TANGGAL]: [
    { kode: "bayar_lalu", label: "Tidak sama dengan Tanggal Bayar Akhir Lalu", ringkas: "Beda dari Bayar Akhir Lalu" },
    { kode: "jatuh_tempo", label: "Tidak sama dengan Jatuh Tempo Harian", ringkas: "Beda dari Jatuh Tempo" },
  ],
  [KOLOM_PLAN]: [
    { kode: "pd_tinggi", label: `Probability Default ≥ ${s.pd}%, hanya Bayar\u00a01`, ringkas: `PD ≥ ${s.pd}%, Bayar 1`, gawat: true },
    { kode: "pd_rendah", label: `Probability Default < ${s.pd}%, ODM1 ${s.odm1.join("/")}, hanya Bayar\u00a01`, ringkas: `PD < ${s.pd}%, Bayar 1` },
  ],
});

/** "60% - <70%" → 60; "0,6" atau "0.6" → 60; kosong → null. */
export function bacaPd(v: Sel): number | null {
  const x = /(\d+(?:[.,]\d+)?)\s*(%?)/.exec(String(v ?? ""));
  if (!x) return null;
  const n = Number(x[1].replace(",", "."));
  return !x[2] && n <= 1 ? n * 100 : n;
}

export type Tanda = { kode: KodePenanda; ket: string };
/**
 * Pemeriksa isian per baris. Bagian yang hanya bergantung pada LOC dihitung
 * sekali di awal, jadi memeriksa ulang ribuan isian tiap kali sel diubah tetap
 * ringan dan tidak menyentuh server.
 */
export function pemeriksa(medan: string[], baris: Sel[][], hariIni: string, s: SetelanTampilan) {
  const [iBayar, iTempo, iSkor, iOdm] = [BAYAR_LALU, JATUH_TEMPO, SKOR, ODM1].map((k) => medan.indexOf(k));
  const akhir = new Date(Date.UTC(+hariIni.slice(0, 4), +hariIni.slice(5, 7), 0)).getUTCDate();
  // Yang dibandingkan tanggalnya saja di bulan berjalan, sama seperti rumus rekomendasi; tanggal 31 menjadi akhir bulan.
  const hari = (b: Sel[], i: number) => { const t = i < 0 || b[i] === null ? null : keTgl(b[i]); return t ? Math.min(+t.iso.slice(8, 10), akhir) : null; };
  const odm = new Set(s.odm1.map((x) => x.trim().toLowerCase()));
  const acuan = baris.map((b) => {
    const pd = iSkor < 0 ? null : bacaPd(b[iSkor]);
    const plan: KodePenanda | null = pd === null ? null : pd >= s.pd ? "pd_tinggi" : iOdm >= 0 && odm.has(String(b[iOdm] ?? "").trim().toLowerCase()) ? "pd_rendah" : null;
    return { bayar: hari(b, iBayar), tempo: hari(b, iTempo), plan, skor: iSkor < 0 ? "" : String(b[iSkor] ?? "") };
  });
  return (r: number, kolom: string, v: Sel | undefined): Tanda | null => {
    const a = acuan[r];
    if (!a || v === null || v === undefined || v === "") return null;
    if (kolom === KOLOM_PLAN) return a.plan && v === "Bayar 1" ? { kode: a.plan, ket: `Probability Default ${a.skor}` } : null;
    if (kolom !== KOLOM_TANGGAL || (a.bayar === null && a.tempo === null)) return null;
    const d = +String(v).slice(8, 10);
    const jBayar = a.bayar === null ? Infinity : Math.abs(d - a.bayar), jTempo = a.tempo === null ? Infinity : Math.abs(d - a.tempo);
    // Acuannya yang paling dekat dengan isian; bila sama dekat, tanggal bayar akhir lalu.
    if (Math.min(jBayar, jTempo) === 0) return null;
    return jBayar <= jTempo ? { kode: "bayar_lalu", ket: `Bayar akhir lalu tanggal ${a.bayar}` } : { kode: "jatuh_tempo", ket: `Jatuh tempo tanggal ${a.tempo}` };
  };
}
