import Link from "next/link";

/** Pindah antara gabungan nasional dan lembar satu cabang. */
export default function AlihTampilan({ kini, labelCabang }: { kini: "nasional" | "cabang"; labelCabang: string }) {
  return (
    <nav className="rpk-segmen" aria-label="Cakupan">
      <Link href="/rpk?tampil=nasional" aria-current={kini === "nasional" ? "page" : undefined}>Nasional</Link>
      <Link href="/rpk?tampil=cabang" aria-current={kini === "cabang" ? "page" : undefined}>{labelCabang}</Link>
    </nav>
  );
}
