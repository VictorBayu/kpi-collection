"use client";

import { useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman, { KartuMetrik, TitikStatus } from "@/components/JudulHalaman";

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const waktu = (s: string) => { const d = new Date(s); return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`; };
const n = (v: any) => (Number(v) || 0).toLocaleString("id-ID");
const rp = (v: any) => (v === null || v === undefined || v === "" ? "—" : "Rp" + Math.round(Number(v)).toLocaleString("id-ID"));

/** Tab WO di menu Data API: LOC khusus kontrak WO (show_wo_only=true). */
export default function WoPanel() {
  const [data, setData] = useState<any>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ teks: string; nada: "good" | "bad" | "info" } | null>(null);

  async function muat() {
    const r = await fetch("/api/admin/data-api/wo", { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }
  useEffect(() => { muat(); }, []);

  async function tarik() {
    setSibuk(true); setPesan({ teks: "Menarik LOC WO semua cabang aktif… bisa beberapa menit.", nada: "info" });
    try {
      const r = await fetch("/api/admin/data-api/wo", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      const t = j.tarik;
      if (!r.ok || !t) setPesan({ teks: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" });
      else if (!t.berhasil) setPesan({ teks: `Tarikan WO gagal: ${t.pesan ?? "tanpa keterangan"}. Data WO sebelumnya tetap utuh.`, nada: "bad" });
      else setPesan({ teks: `${n(t.jumlahBaris)} baris WO dari ${t.cabangSukses} cabang tersimpan (${Math.round(t.durasiMs / 1000)} dtk).`, nada: "good" });
      await muat();
    } finally { setSibuk(false); }
  }

  async function bersihkan() {
    if (!confirm("Hapus riwayat penarikan WO? Yang terakhir tetap disimpan. Data WO tidak terhapus.")) return;
    setSibuk(true);
    try {
      const r = await fetch("/api/admin/data-api/wo?riwayat=1", { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      setPesan(r.ok ? { teks: `Berhasil menghapus ${j.dihapus} catatan riwayat.`, nada: "good" } : { teks: j.error ?? "Gagal", nada: "bad" });
      await muat();
    } finally { setSibuk(false); }
  }

  const rg = data?.ringkas ?? {};
  const log: any[] = data?.riwayat ?? [];
  const akhir = log[0];

  return (
    <>
      <JudulHalaman
        meta={<><TitikStatus nada={!akhir ? "netral" : akhir.berhasil ? "good" : "bad"} />
          {!akhir ? "belum pernah ditarik" : akhir.berhasil ? "tarikan terakhir berhasil" : "tarikan terakhir gagal"}</>}
        judul="Data LOC WO & riwayat penarikan"
        aksi={<button className="btn" disabled={sibuk} onClick={tarik}>
          <Ikon nama="download" ukuran={16} /> {sibuk ? "Menarik…" : "Tarik WO sekarang"}
        </button>}
      />

      {pesan && (
        <div className={"alert-box da-pesan " + pesan.nada} role="status">
          <span className="alert-ikon">{pesan.nada === "good" ? "✓" : pesan.nada === "bad" ? "!" : "i"}</span>
          <span>{pesan.teks}</span>
          {!sibuk && <button className="alert-tutup" onClick={() => setPesan(null)} aria-label="Tutup pesan">×</button>}
        </div>
      )}

      <div className="km-grid">
        <KartuMetrik label="Penarikan terakhir" nilai={<span className="km-teks">{akhir ? waktu(akhir.mulai) : "—"}</span>}
                     catatan={akhir ? `${akhir.dipicu_oleh === "manual" ? "manual" : "terjadwal"} · ${akhir.selesai ? "selesai" : "berjalan / terputus"}` : "Belum ada"}
                     ikon={<Ikon nama="clock" ukuran={20} />} nada="accent" />
        <KartuMetrik label="Baris WO" nilai={n(rg.baris)} satuan="baris" catatan={rg.terakhir ? `data ${waktu(rg.terakhir)}` : "belum ada data"}
                     ikon={<Ikon nama="database" ukuran={20} />} nada="accent" />
        <KartuMetrik label="Kontrak WO" nilai={n(rg.kontrak)} satuan="kontrak" catatan={`${n(rg.cabang_terisi)} cabang terisi`}
                     ikon={<Ikon nama="chart" ukuran={20} />} nada="good" />
        <KartuMetrik label="Cabang gagal" nilai={akhir?.cabang_gagal?.length ?? 0} catatan={akhir?.pesan ? String(akhir.pesan).slice(0, 60) : "tarikan terakhir"}
                     ikon={<Ikon nama="building" ukuran={20} />} nada={akhir?.cabang_gagal?.length ? "bad" : "netral"} />
      </div>

      <section className="card mt lk-kartu">
        <div className="lk-kepala"><h3>OD Movement kontrak WO</h3>
          <span className="muted">Dipakai Insentif Penyelesaian skema D (Tarik/Lunas WO). Mapping kolom sama dengan LOC.</span></div>
        {data?.perMovement?.length ? (
          <ul className="pn-chip">{data.perMovement.map((m: any) => <li key={m.od_movement}>{m.od_movement} <b className="num">{n(m.n)}</b></li>)}</ul>
        ) : <p className="muted">Belum ada data WO. Tekan “Tarik WO sekarang”.</p>}
      </section>

      {data?.contoh?.length > 0 && (
        <section className="card mt lk-kartu">
          <div className="lk-kepala"><h3>Contoh data WO</h3><span className="muted">50 baris pertama</span></div>
          <div className="pr-scroll lk-scroll-kecil">
            <table className="pa-tabel pr-tbl">
              <thead><tr><th>Agreement No</th><th>Cabang</th><th>Produk</th><th>OD Movement</th><th>Status WO</th><th className="r">OVD awal</th><th className="r">OSP</th><th className="r">Cash In</th><th>Status kontrak</th><th>Executor RAL</th></tr></thead>
              <tbody>
                {data.contoh.map((r: any) => (
                  <tr key={r.agreement_no + r.branch_id}>
                    <td className="num">{r.agreement_no}</td><td>{r.cabang ?? r.branch_id}</td><td>{r.product}</td><td>{r.od_movement ?? "—"}</td>
                    <td>{r.status_wo_awal ?? r.status_wo_harian ?? "—"}</td><td className="r num">{r.ovd_awal_bulan ?? "—"}</td>
                    <td className="r num">{rp(r.outstanding_principal)}</td><td className="r num">{rp(r.cash_in)}</td>
                    <td>{r.contract_status_hari ?? "—"}</td><td>{r.executor_name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card mt lk-kartu">
        <div className="lk-kepala"><h3>Riwayat penarikan WO</h3>
          <span className="muted">Jadwal: <code className="num">/api/cron/tarik-wo?token=CRON_SECRET</code></span>
          {log.length > 1 && <button className="btn ghost sm" disabled={sibuk} onClick={bersihkan}><Ikon nama="trash" ukuran={14} /> Bersihkan riwayat</button>}
        </div>
        <div className="pr-scroll lk-scroll-kecil">
          <table className="pa-tabel pr-tbl">
            <thead><tr><th>Waktu mulai</th><th>Pemicu</th><th>Status</th><th className="r">Baris</th><th className="r">Cabang</th><th className="r">Durasi</th><th className="pr-lebar">Keterangan</th></tr></thead>
            <tbody>
              {log.map((l) => (
                <tr key={l.id}>
                  <td>{waktu(l.mulai)}</td><td>{l.dipicu_oleh}</td>
                  <td><span className={"pa-status " + (!l.selesai ? "warn" : l.berhasil ? "good" : "bad")}>{!l.selesai ? "berjalan" : l.berhasil ? "berhasil" : "gagal"}</span></td>
                  <td className="r num">{n(l.jumlah_baris)}</td><td className="r num">{l.cabang_sukses ?? 0}/{l.cabang_diminta}</td>
                  <td className="r num">{l.durasi_ms ? `${Math.round(l.durasi_ms / 1000)} dtk` : "—"}</td>
                  <td className="pr-lebar">{l.pesan ?? (l.cabang_gagal?.length ? l.cabang_gagal.join(", ") : "—")}</td>
                </tr>
              ))}
              {!log.length && <tr><td colSpan={7} className="empty">Belum ada riwayat</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
