"use client";

import Pilih from "@/components/Pilih";

export type RpkRingkas = { id: string; nama: string };

/** Memilih satu RPK (Front, End) atau gabungannya. Hanya muncul bila ada pilihannya. */
export default function PilihRpk({ kelompok, nilai, onPilih }: { kelompok: RpkRingkas[]; nilai: string; onPilih: (id: string) => void }) {
  if (kelompok.length < 2) return null;
  return (
    <div className="rpk-pilih">
      <Pilih cari={false} nilai={nilai || "semua"} onPilih={(v) => onPilih(v === "semua" ? "" : v)}
             opsi={[{ nilai: "semua", label: "Semua RPK" }, ...kelompok.map((k) => ({ nilai: k.id, label: `RPK ${k.nama}` }))]} />
    </div>
  );
}
