/**
 * Pindah antara gabungan nasional dan lembar satu cabang. Tautan biasa, bukan
 * Link: perpindahan di halaman yang sama kadang berhenti sebelum layarnya berganti.
 */
export default function AlihTampilan({ kini, labelCabang }: { kini: "nasional" | "cabang"; labelCabang: string }) {
  return (
    <nav className="rpk-segmen" aria-label="Cakupan">
      <a href="/rpk?tampil=nasional" aria-current={kini === "nasional" ? "page" : undefined}>Nasional</a>
      <a href="/rpk?tampil=cabang" aria-current={kini === "cabang" ? "page" : undefined}>{labelCabang}</a>
    </nav>
  );
}
