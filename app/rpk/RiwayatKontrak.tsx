"use client";

import { useEffect, useRef, useState } from "react";
import { waktu } from "@/lib/format";
import { tampilSel, tampilTanggal } from "@/lib/rpk";
import type { HariRiwayat } from "@/lib/rpk-riwayat";

/** Perubahan isian satu kontrak, per hari. */
export default function RiwayatKontrak({ no, posisi, onTutup }: { no: string; posisi: string; onTutup: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<{ hari: HariRiwayat[]; total: number } | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
    const c = new AbortController();
    fetch("/api/rpk/nasional", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ riwayat: no, posisi: posisi || undefined }), signal: c.signal })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "Gagal memuat riwayat."); setData(j); })
      .catch((e) => { if (!c.signal.aborted) setGalat(e instanceof TypeError ? "Koneksi terputus. Coba lagi." : e.message); });
    return () => c.abort();
  }, [no, posisi]);
  return (
    <dialog ref={ref} className="rpk-dialog lebar" onClose={onTutup} aria-labelledby="rpk-rk">
      <form method="dialog">
        <header><h2 id="rpk-rk">Riwayat <span className="num">{no}</span></h2><button className="pa-tutup" aria-label="Tutup">×</button></header>
        <div className="rpk-form rpk-jejak">
          {galat && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span></div>}
          {!data && !galat && <p className="muted">Memuat…</p>}
          {data && <p className="rpk-hasil">{data.total.toLocaleString("id-ID")} kali update di {data.hari.length} hari</p>}
          {data?.hari.map((h) => (
            <section key={h.tanggal}>
              <h3>{tampilTanggal(h.tanggal)}<small>{h.oleh}, terakhir {waktu(h.pada)}{h.kali > 0 && ` · ${h.kali} kali`}</small></h3>
              {h.ubah.length ? <dl>{h.ubah.map((u) => (
                <div key={u.label}><dt>{u.label}</dt><dd>{u.dari !== null && u.dari !== "" && <><s>{tampilSel(u.dari, u.tipe)}</s> → </>}<b>{tampilSel(u.ke, u.tipe) || "(dikosongkan)"}</b></dd></div>
              ))}</dl> : <p className="muted">Nilai akhirnya sama dengan hari sebelumnya.</p>}
            </section>
          ))}
        </div>
      </form>
    </dialog>
  );
}
