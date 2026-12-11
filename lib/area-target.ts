/**
 * Target penyelesaian & growth delinquency per Area (unggah Excel).
 * Kolom: Periode (YYYY-MM) | Area | Produk | Target Penyelesaian |
 *        Growth Delinquency (%) | Growth Aset (%)
 * Growth Aset opsional, dipakai untuk penalty Growth Delinquensi R2
 * (bab IX.B: growth delinquensi > growth aset -> penalty 5%).
 */
import * as XLSX from "xlsx";
import { q } from "./db";

export const KOLOM = ["Periode", "Area", "Produk", "Target Penyelesaian", "Growth Delinquency (%)", "Growth Aset (%)"];

export async function buatTemplate(periode: string): Promise<Buffer> {
  const area = await q<any>(`SELECT DISTINCT area FROM cabang_api WHERE aktif AND area IS NOT NULL ORDER BY area`);
  const produk = ["R2", "R4"];
  const data = area.flatMap((a: any) => produk.map((p) => [periode.slice(0, 7), a.area, p, "", "", ""]));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([KOLOM, ...data]), "TARGET AREA");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Petunjuk"],
    ["Periode: format YYYY-MM, contoh 2026-12."],
    ["Area & Produk wajib. Kolom angka boleh dikosongkan."],
    ["Growth dalam persen, contoh 2,5 berarti 2,5%."],
    ["Baris dengan Periode+Area+Produk yang sama menimpa data sebelumnya."],
  ]), "Petunjuk");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const angka = (v: unknown): number | null => {
  if (v === "" || v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  let t = String(v).replace(/%/g, "").trim();
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");   // format Indonesia 1.234,5
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export async function simpanFile(buf: ArrayBuffer, oleh: string) {
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
  const kepala = (rows[0] ?? []).map((h) => String(h).trim().toLowerCase());
  const idx = (awal: string) => kepala.findIndex((h) => h.startsWith(awal));
  const iP = idx("periode"), iA = idx("area"), iPr = idx("produk"), iT = idx("target"), iG = idx("growth del"), iGa = idx("growth aset");
  if (iP < 0 || iA < 0 || iPr < 0) throw new Error("Kolom Periode, Area, dan Produk wajib ada.");

  const galat: string[] = []; let simpan = 0;
  for (let r = 1; r < rows.length; r++) {
    const b = rows[r];
    const area = String(b[iA] ?? "").trim();
    const produk = String(b[iPr] ?? "").trim().toUpperCase();
    if (!area && !produk) continue;
    let per = b[iP] instanceof Date ? (b[iP] as Date).toISOString().slice(0, 7) : String(b[iP] ?? "").trim().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(per)) { galat.push(`Baris ${r + 1}: periode "${b[iP]}" tidak valid`); continue; }
    if (!area || !produk) { galat.push(`Baris ${r + 1}: Area/Produk kosong`); continue; }
    await q(
      `INSERT INTO area_target (periode, area, produk, target_penyelesaian, growth_delq, growth_aset, diunggah_oleh, diunggah_pada)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       ON CONFLICT (periode, area, produk) DO UPDATE SET target_penyelesaian = EXCLUDED.target_penyelesaian,
         growth_delq = EXCLUDED.growth_delq, growth_aset = EXCLUDED.growth_aset,
         diunggah_oleh = EXCLUDED.diunggah_oleh, diunggah_pada = now()`,
      [`${per}-01`, area, produk, iT >= 0 ? angka(b[iT]) : null, iG >= 0 ? angka(b[iG]) : null,
       iGa >= 0 ? angka(b[iGa]) : null, oleh]);
    simpan++;
  }
  return { simpan, galat };
}
