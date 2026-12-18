import { q } from "./db";
import { gabungKonfig } from "./diagram-katalog";

/** Konfigurasi semua diagram: bawaan kode ditimpa baris diagram_setting. */
export async function muatKonfigDiagram() {
  const rows = await q<any>(`SELECT kode, judul, deskripsi, tampil, urutan, konfigurasi FROM diagram_setting`).catch(() => []);
  return gabungKonfig(rows);
}
