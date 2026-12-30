"use client";

import { useState } from "react";
import Ikon from "@/components/Ikon";
import type { KelompokRpk, KolomLoc } from "@/lib/rpk";
import AturanKontrak, { type Hitung } from "./AturanKontrak";

export type KelompokHitung = KelompokRpk & { hitung: Hitung };
const NOL: Hitung = { kontrak: 0, cabang: 0, terbanyak: 0, semua: 0 };

/** Daftar RPK (Front, End, dan seterusnya) beserta pengaturannya. */
export default function DaftarRpk({ kelompok, jabatan, loc, onUbah, onHapus }: {
  kelompok: KelompokHitung[]; jabatan: string[]; loc: KolomLoc[]; onUbah: () => void; onHapus: (id: number) => Promise<string | null>;
}) {
  const [pilih, setPilih] = useState(kelompok[0]?.id ?? 0);
  const [draf, setDraf] = useState<number | null>(null);
  const semua: KelompokHitung[] = draf === null ? kelompok
    : [...kelompok, { id: draf, nama: "", jabatan: [], aturan: { gabung: "dan", syarat: [{ kolom: "bucket_awal_bulan", operator: "termasuk", nilai: [] }] }, tata: null, hitung: { ...NOL, semua: kelompok[0]?.hitung.semua ?? 0 } }];
  const dipakai = new Set(kelompok.flatMap((k) => k.jabatan));
  // id 0 = aturan lama yang masih berlaku untuk semua BCH.
  const lewat = kelompok.some((k) => k.id === 0) ? [] : jabatan.filter((j) => !dipakai.has(j));

  return (
    <>
      <div className="rpk-kelompok">
        <div className="rpk-segmen" role="group" aria-label="RPK">
          {semua.map((k) => <button key={k.id} aria-pressed={pilih === k.id} onClick={() => setPilih(k.id)}>{k.nama || "RPK baru"} {k.id >= 0 && <span className="num">{k.hitung.kontrak.toLocaleString("id-ID")}</span>}</button>)}
        </div>
        <button type="button" className="btn ghost" disabled={draf !== null} onClick={() => { setDraf(-1); setPilih(-1); }}><Ikon nama="plus" ukuran={16} /> Tambah RPK</button>
      </div>
      {lewat.length > 0 && <div className="alert-box warn" role="status"><span className="alert-ikon">!</span><span>{lewat.join(", ")} belum masuk RPK mana pun, jadi lembarnya kosong.</span></div>}
      {/* Semua tetap terpasang supaya perubahan yang belum disimpan tidak hilang saat berpindah. */}
      {semua.map((k) => (
        <div key={k.id} hidden={pilih !== k.id}>
          <AturanKontrak awal={k} hitungAwal={k.hitung} loc={loc} jabatan={jabatan}
            onTersimpan={(x) => { if (k.id <= 0) { setDraf(null); setPilih(x.id); } onUbah(); }}
            onHapus={k.id < 0 ? async () => { setDraf(null); setPilih(kelompok[0]?.id ?? 0); return null; }
              : k.id > 0 && kelompok.length > 1 ? async () => { const g = await onHapus(k.id); if (!g) setPilih(kelompok.find((x) => x.id !== k.id)!.id); return g; } : undefined} />
        </div>
      ))}
    </>
  );
}
