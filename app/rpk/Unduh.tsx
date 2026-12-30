"use client";

import { useState } from "react";
import Ikon from "@/components/Ikon";

/** Tombol unduh Excel; berkasnya disusun `buat` lalu disimpan browser. */
export default function Unduh({ jumlah, satuan = "kontrak", nama, buat, onGalat }: {
  jumlah: number; satuan?: string; nama: string; buat: () => Promise<Blob>; onGalat: (pesan: string) => void;
}) {
  const [sibuk, setSibuk] = useState(false);
  async function unduh() {
    setSibuk(true);
    try {
      const url = URL.createObjectURL(await buat());
      const a = document.createElement("a");
      a.href = url; a.download = nama;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e: any) {
      onGalat(e instanceof TypeError || !e?.message ? "Unduhan terputus. Coba lagi." : e.message);
    } finally { setSibuk(false); }
  }
  return (
    <button type="button" className="rpk-unduh" disabled={sibuk || !jumlah} aria-busy={sibuk} onClick={unduh}
            title={`Unduh ${jumlah.toLocaleString("id-ID")} ${satuan} yang tampil`}>
      <Ikon nama="download" ukuran={16} /> {sibuk ? "Menyiapkan…" : "Unduh Excel"}
    </button>
  );
}
