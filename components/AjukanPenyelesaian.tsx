"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PenyelesaianPic } from "@/lib/penyelesaian-pic";
import { rp, namaPeriode } from "@/lib/format";

/** Tombol PIC untuk mengajukan insentif penyelesaiannya sendiri ke HO. */
export default function AjukanPenyelesaian({ data }: { data: PenyelesaianPic }) {
  const router = useRouter();
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const total = data.kontrak.filter((k) => k.berhak).reduce((a, k) => a + Number(k.insentif_akhir), 0);
  if (data.status !== "estimasi" || total <= 0) return null;

  async function kirim() {
    if (!confirm(`Ajukan insentif penyelesaian ${namaPeriode(data.periode)} sebesar ${rp(total)} ke Head Office?`)) return;
    setSibuk(true); setGalat(null);
    try {
      const r = await fetch("/api/penyelesaian/ajukan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode: data.periode, total }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setGalat(j.error ?? "Gagal mengajukan."); else router.refresh();
    } catch { setGalat("Gagal terhubung ke server."); } finally { setSibuk(false); }
  }
  return (
    <span className="ps-ajukan">
      {galat ? <span className="ps-galat" role="alert">{galat}</span> : !data.siap && <span className="muted small">Bisa diajukan setelah data akhir bulan final</span>}
      <button type="button" className="btn primary" disabled={sibuk || !data.siap} onClick={kirim}>{sibuk ? "Mengajukan…" : "Ajukan ke HO"}</button>
    </span>
  );
}
