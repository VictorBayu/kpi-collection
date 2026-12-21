/**
 * Target Indicator — tipe & aturan yang dipakai bersama server dan browser.
 *
 * "Target" sebuah pendaftaran (indikator × jabatan × produk × periode) adalah:
 *   - pita  : rentang nilai → poin KPI 1–5 (peran kpi/reguler/tier/…)
 *   - nominal: rentang nilai → rupiah (peran reward/penalty/nominal)
 * Keduanya disimpan di indikator_pita / indikator_nominal — tabel yang sama
 * yang dibaca & ditulis Create Indicator, jadi tidak ada salinan yang bisa
 * berbeda.
 */

export type Pita = { nilai_min: number | null; nilai_max: number | null; poin_min: number; poin_max: number };
/** kelas null = semua grading cabang; large/medium/small = khusus grading itu. */
export type Nominal = { nilai_min: number | null; nilai_max: number | null; nominal: number; kelas: string | null };
export const LABEL_KELAS: Record<string, string> = { large: "Large", medium: "Medium", small: "Small" };

export type BarisTarget = {
  id: string; periode: string; indikatorId: string; indikator: string; satuan: string | null; kaliSeratus: boolean;
  alias: string; produk: string; peran: string; sumber: "manual" | "target_tier"; bucket: string | null;
  pita: Pita[]; nominal: Nominal[];
  diubahPada: string | null; diubahOleh: string | null; jmlUbah: number;
};

export type BarisRiwayat = {
  id: number; periode: string; indikator: string; alias: string; produk: string; jenis: "pita" | "nominal";
  sebelum: any[]; sesudah: any[]; alasan: string | null; sumber: string; diubahOleh: string | null; diubahPada: string;
};

export const jenisTarget = (peran: string): "pita" | "nominal" =>
  ["reward", "penalty", "nominal"].includes(peran) ? "nominal" : "pita";

const angka = (v: unknown) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

/** Batas nilai saat poin mencapai k (interpolasi di dalam pita). null bila tak tercapai. */
export function batasKpi(pita: Pita[], k: number): number | null {
  for (const p of pita) {
    if (p.poin_min === p.poin_max) {
      if (p.poin_min === k && p.nilai_min !== null) return p.nilai_min;
      continue;
    }
    const lo = Math.min(p.poin_min, p.poin_max), hi = Math.max(p.poin_min, p.poin_max);
    if (k < lo || k > hi || p.nilai_min === null || p.nilai_max === null) continue;
    const t = (k - p.poin_min) / (p.poin_max - p.poin_min);
    return p.nilai_min + (p.nilai_max - p.nilai_min) * t;
  }
  return null;
}

/** "Makin besar makin baik" bila poin naik seiring nilai. */
export function arahPita(pita: Pita[]): "naik" | "turun" {
  const a = pita[0], b = pita[pita.length - 1];
  return !a || !b ? "naik" : (b.poin_max >= a.poin_min ? "naik" : "turun");
}

/** Aturan yang sama dengan Create Indicator: urut kecil → besar, tidak tumpang tindih. */
export function bersihkanPita(raw: any[], label: string): Pita[] {
  const hasil: Pita[] = [];
  let akhir: number | null = null;
  raw.forEach((p, i) => {
    const lo = angka(p?.nilai_min), hi = angka(p?.nilai_max), pmin = angka(p?.poin_min), pmax = angka(p?.poin_max);
    if (pmin === null || pmax === null) return;
    const lbl = label ? `${label} — pita ke-${i + 1}` : `Pita ke-${i + 1}`;
    if (pmin < 0 || pmax < 0 || pmin > 5 || pmax > 5) throw new Error(`${lbl}: poin harus di antara 0 dan 5.`);
    if (lo !== null && hi !== null && lo >= hi) throw new Error(`${lbl}: "Dari" (${lo}) harus lebih kecil dari "Sampai" (${hi}).`);
    if (akhir !== null && lo !== null && lo < akhir) throw new Error(`${lbl}: mulai ${lo}, padahal pita sebelumnya sampai ${akhir} — tumpang tindih.`);
    if (hi !== null) akhir = hi;
    hasil.push({ nilai_min: lo, nilai_max: hi, poin_min: pmin, poin_max: pmax });
  });
  if (!hasil.length) throw new Error(`${label}: minimal satu pita berisi poin.`);
  return hasil;
}

export function bersihkanNominal(raw: any[], label: string): Nominal[] {
  const hasil: Nominal[] = [];
  raw.forEach((n, i) => {
    const rp = angka(n?.nominal);
    if (rp === null) return;
    const lo = angka(n?.nilai_min), hi = angka(n?.nilai_max);
    if (lo !== null && hi !== null && hi < lo) throw new Error(`${label ? label + " — " : ""}Pita nominal ke-${i + 1}: batas atas lebih kecil dari batas bawah.`);
    if (rp < 0) throw new Error(`${label ? label + " — " : ""}Pita nominal ke-${i + 1}: nominal tidak boleh negatif.`);
    const kelas = ["large", "medium", "small"].includes(n?.kelas) ? n.kelas : null;
    hasil.push({ nilai_min: lo, nilai_max: hi, nominal: rp, kelas });
  });
  if (!hasil.length) throw new Error(`${label}: minimal satu pita nominal.`);
  return hasil;
}

export const samaTarget = (a: any[], b: any[]) => JSON.stringify(a) === JSON.stringify(b);

/** Ringkasan satu baris teks untuk riwayat/ekspor. */
export function teksTarget(jenis: "pita" | "nominal", isi: any[], persen = false): string {
  const f = (v: number | null) => (v === null ? "∞" : `${v.toLocaleString("id-ID")}${persen ? "%" : ""}`);
  if (jenis === "nominal") {
    return isi.map((n: Nominal) => `${n.kelas ? `[${LABEL_KELAS[n.kelas] ?? n.kelas}] ` : ""}${f(n.nilai_min)}–${f(n.nilai_max)}: Rp ${Number(n.nominal).toLocaleString("id-ID")}`).join(" | ");
  }
  return isi.map((p: Pita) => `${f(p.nilai_min)}–${f(p.nilai_max)} → ${p.poin_min}${p.poin_max !== p.poin_min ? "–" + p.poin_max : ""}`).join(" | ");
}

export const LABEL_PERAN: Record<string, string> = {
  kpi: "KPI insentif", reguler: "Reguler", tier: "Tier", nominal: "Nominal", reward: "Reward", penalty: "Penalty", pendukung: "Pendukung",
};
export const LABEL_BUCKET: Record<string, string> = {
  coll1_30: "Coll 1–30", delq0: "Delq 0", delq30: "Delq 30", delq60: "Delq 60", delq90: "Delq 90",
};
