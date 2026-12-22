"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TahapPic } from "@/lib/penyelesaian-pic";
import { rp, namaPeriode, namaTahap, rentangTgl } from "@/lib/format";

/** Tombol PIC untuk mengajukan insentif penyelesaiannya sendiri ke HO, per tahap. */
export default function AjukanPenyelesaian({ periode, t, adaTahap }: { periode: string; t: Pick<TahapPic, "tahap" | "dari" | "sampai" | "status" | "siap" | "tutup" | "total">; adaTahap: boolean }) {
  const router = useRouter();
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  if (t.status !== "estimasi" || t.total <= 0) return null;
  if (t.tutup) return <span className="muted small">Ikut pengajuan akhir bulan</span>;

  async function kirim() {
    const apa = t.dari && t.sampai ? `${namaTahap(t.tahap)} (${rentangTgl(t.dari, t.sampai)})` : adaTahap ? `akhir bulan ${namaPeriode(periode)}` : namaPeriode(periode);
    if (!confirm(`Ajukan insentif penyelesaian ${apa} sebesar ${rp(t.total)} ke Head Office?`)) return;
    setSibuk(true); setGalat(null);
    try {
      const r = await fetch("/api/penyelesaian/ajukan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode, tahap: t.tahap, total: t.total }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setGalat(j.error ?? "Gagal mengajukan."); else router.refresh();
    } catch { setGalat("Gagal terhubung ke server."); } finally { setSibuk(false); }
  }
  return (
    <span className="ps-ajukan">
      {galat ? <span className="ps-galat" role="alert">{galat}</span> : !t.siap && <span className="muted small">{t.sampai ? `Bisa diajukan setelah ${rentangTgl(t.sampai, t.sampai)} dan dihitung ulang` : "Bisa diajukan setelah data akhir bulan final"}</span>}
      <button type="button" className="btn primary" disabled={sibuk || !t.siap} onClick={kirim}>{sibuk ? "Mengajukan…" : "Ajukan ke HO"}</button>
    </span>
  );
}
