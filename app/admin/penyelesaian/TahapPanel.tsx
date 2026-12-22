"use client";

import { useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import { rentangTgl, rp } from "@/lib/format";

type Tahap = { tahap: number; dari: string; sampai: string; kontrak: number; total: string; pic: number; diproses: number; dihitung: string | null };
type Isi = { tahap: number | null; dari: string; sampai: string };

/** Range tanggal pembayaran tengah bulan untuk satu periode. */
export default function TahapPanel({ periode, periodeLabel }: { periode: string; periodeLabel: string }) {
  const [data, setData] = useState<Tahap[] | null>(null);
  const [isi, setIsi] = useState<Isi[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const [y, m] = periode.split("-").map(Number);
  const iso = (d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  const akhir = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const terap = (t: Tahap[]) => { setData(t); setIsi(t.map(({ tahap, dari, sampai }) => ({ tahap, dari, sampai }))); };

  useEffect(() => {
    let usang = false;
    setData(null); setPesan(null);
    fetch(`/api/admin/penyelesaian/tahap?periode=${periode}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (usang) return;
      if (r.ok) terap(j.tahap); else setPesan({ t: j.error ?? "Gagal memuat range tanggal.", nada: "bad" });
    }).catch(() => { if (!usang) setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); });
    return () => { usang = true; };
  }, [periode]);

  const berubah = !!data && JSON.stringify(isi) !== JSON.stringify(data.map(({ tahap, dari, sampai }) => ({ tahap, dari, sampai })));
  const terakhir = isi.reduce((a, x) => (x.sampai > a ? x.sampai : a), "");
  const mulai = terakhir ? Number(terakhir.slice(8)) + 1 : 1;
  const ubah = (i: number, p: Partial<Isi>) => setIsi(isi.map((x, k) => (k === i ? { ...x, ...p } : x)));

  async function simpan() {
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch("/api/admin/penyelesaian/tahap", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode, tahap: isi }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? `Gagal menyimpan (HTTP ${r.status}).`, nada: "bad" }); return; }
      terap(j.tahap); setPesan(j.catatan ? { t: `Range tersimpan. ${j.catatan}`, nada: "warn" } : { t: "Range tersimpan dan insentif sudah dihitung ulang.", nada: "good" });
    } catch { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); } finally { setSibuk(false); }
  }

  return (
    <section className="card ts-kartu mb">
      <header className="ts-kepala">
        <div><h3>Range tanggal pembayaran {periodeLabel}</h3></div>
        <button type="button" className="btn ghost sm" disabled={!data || sibuk || mulai >= akhir || isi.length >= 5} onClick={() => setIsi([...isi, { tahap: null, dari: iso(mulai), sampai: iso(Math.max(mulai, Math.min(akhir - 1, mulai + 19))) }])}><Ikon nama="plus" ukuran={14} /> Tambah range</button>
      </header>
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}
      {!data ? !pesan && <p className="muted" role="status">Memuat…</p> : (
        <div className="ts-grup">
          {isi.map((x, i) => {
            const d = data.find((t) => t.tahap === x.tahap);
            const kunci = !!d?.diproses;
            const sama = d && d.dari === x.dari && d.sampai === x.sampai;
            const nama = x.tahap ? `Tahap ${x.tahap}` : "Tahap baru";
            return (
              <div className="ts-baris" key={x.tahap ?? `baru-${i}`}>
                <div className="ts-baris-teks"><b>{nama}</b>
                  {sama && <small>{d.kontrak} kontrak · {d.pic} PIC · {rp(Number(d.total))}{d.diproses ? ` · ${d.diproses} PIC sudah mengajukan` : d.dihitung && d.dihitung > d.sampai ? " · pengajuan terbuka" : ` · pengajuan terbuka setelah hitung ulang sesudah ${rentangTgl(d.sampai, d.sampai)}`}</small>}</div>
                <div className="ts-baris-kendali"><span className="ts-tahap">
                  <input type="date" aria-label={`${nama}, tanggal awal`} value={x.dari} min={iso(1)} max={iso(akhir - 1)} disabled={kunci || sibuk} onChange={(e) => ubah(i, { dari: e.target.value })} />
                  <span>s.d.</span>
                  <input type="date" aria-label={`${nama}, tanggal akhir`} value={x.sampai} min={x.dari || iso(1)} max={iso(akhir - 1)} disabled={kunci || sibuk} onChange={(e) => ubah(i, { sampai: e.target.value })} />
                  <button type="button" className="btn ghost sm" aria-label={`Hapus ${nama}`} disabled={kunci || sibuk} title={kunci ? "Sudah ada pengajuan di tahap ini" : undefined} onClick={() => setIsi(isi.filter((_, k) => k !== i))}><Ikon nama="trash" ukuran={14} /></button>
                </span></div>
              </div>
            );
          })}
          <div className="ts-baris">
            <div className="ts-baris-teks"><b>Akhir bulan</b><small>Sisa kontrak dan kekurangan progresif, setelah data EOM terbit</small></div>
            <div className="ts-baris-kendali"><span className="muted small">Otomatis</span></div>
          </div>
        </div>
      )}
      {berubah && (
        <div className="ts-tahap-kaki">
          <button type="button" className="btn ghost" disabled={sibuk} onClick={() => { terap(data!); setPesan(null); }}>Batalkan</button>
          <button type="button" className="btn" disabled={sibuk} onClick={simpan}>{sibuk ? "Menyimpan & menghitung…" : "Simpan range"}</button>
        </div>
      )}
    </section>
  );
}
