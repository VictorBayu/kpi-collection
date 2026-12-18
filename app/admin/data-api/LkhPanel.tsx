"use client";

import { useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman, { KartuMetrik, TitikStatus } from "@/components/JudulHalaman";
import KotakCari from "@/components/KotakCari";

type Log = { id: number; rym: string; mulai: string; selesai: string | null; jumlah_baris: number | null;
  pemicu: string; cabang_gagal: string[] | null; pesan: string | null };
type Ringkas = { aktivitas: number; kontrak: number; pic: number; cabang: number; visit: number; terakhir: string | null } | null;
type Baris = Record<string, any>;

const waktu = (s: string | null) =>
  s ? new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
const tgl = (s: string | null) => (s ? new Date(s).toLocaleDateString("id-ID", { day: "2-digit", month: "short" }) : "—");
const rp = (n: any) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("id-ID"));
const namaBulan = (r: string) => new Date(Number(r.slice(0, 4)), Number(r.slice(4)) - 1, 1)
  .toLocaleDateString("id-ID", { month: "long", year: "numeric" });

/** Tab LKH di menu Data API: tarik manual, riwayat tarikan, dan isi data LKH. */
export default function LkhPanel() {
  const [log, setLog] = useState<Log[]>([]);
  const [ringkas, setRingkas] = useState<Ringkas>(null);
  const [bulanAda, setBulanAda] = useState<string[]>([]);
  const [daftarCabang, setDaftarCabang] = useState<{ branch_id: string; cabang: string }[]>([]);
  const [rym, setRym] = useState("");
  const [cabang, setCabang] = useState("");
  const [cari, setCari] = useState("");
  const [hal, setHal] = useState(0);
  const [data, setData] = useState<{ baris: Baris[]; total: number; per: number } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ teks: string; nada: "good" | "bad" | "info" } | null>(null);

  async function muatRingkas(bulan = rym) {
    const r = await fetch(`/api/admin/lkh${bulan ? `?rym=${bulan}` : ""}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setPesan({ teks: j.error ?? "Gagal memuat status LKH.", nada: "bad" }); return; }
    setLog(j.log ?? []); setRingkas(j.ringkas ?? null); setBulanAda(j.bulanAda ?? []);
    setDaftarCabang(j.cabang ?? []); if (!bulan && j.rym) setRym(j.rym);
  }
  useEffect(() => { muatRingkas(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rym) return;
    const t = setTimeout(async () => {
      const p = new URLSearchParams({ data: "1", rym, hal: String(hal) });
      if (cabang) p.set("cabang", cabang);
      if (cari.trim()) p.set("q", cari.trim());
      const r = await fetch(`/api/admin/lkh?${p}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (r.ok) setData(j);
    }, 250);
    return () => clearTimeout(t);
  }, [rym, cabang, cari, hal]);

  async function tarik() {
    setSibuk(true); setPesan({ teks: "Menarik LKH semua cabang aktif… bisa beberapa menit.", nada: "info" });
    try {
      const r = await fetch("/api/admin/lkh", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setPesan({ teks: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" });
      else setPesan({
        teks: `${j.jumlahBaris.toLocaleString("id-ID")} aktivitas dari ${j.cabangDiminta} cabang${j.cabangGagal.length ? `, ${j.cabangGagal.length} cabang gagal` : ""}.`,
        nada: j.cabangGagal.length ? "bad" : "good" });
      await muatRingkas(); setHal(0);
    } finally { setSibuk(false); }
  }

  async function bersihkan() {
    if (!confirm("Hapus riwayat penarikan LKH? Yang terakhir tetap disimpan. Data aktivitas LKH tidak terhapus.")) return;
    setSibuk(true);
    try {
      const r = await fetch("/api/admin/lkh?riwayat=1", { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setPesan({ teks: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" });
      else setPesan({ teks: `Berhasil menghapus ${j.dihapus} catatan riwayat.`, nada: "good" });
      await muatRingkas();
    } finally { setSibuk(false); }
  }

  const akhir = log[0];
  const totalHal = data ? Math.max(1, Math.ceil(data.total / data.per)) : 1;

  return (
    <>
      <JudulHalaman
        meta={<><TitikStatus nada={!akhir ? "netral" : akhir.cabang_gagal?.length ? "bad" : "good"} />
          {!akhir ? "belum pernah ditarik" : akhir.cabang_gagal?.length ? "ada cabang gagal" : "tarikan terakhir berhasil"}</>}
        judul="Data LKH & riwayat penarikan"
        aksi={<button className="btn" disabled={sibuk} onClick={tarik}>
          <Ikon nama="download" ukuran={16} /> {sibuk ? "Menarik…" : "Tarik LKH sekarang"}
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
                     catatan={akhir ? `${akhir.pemicu.startsWith("manual") ? "manual" : "terjadwal"} · ${akhir.selesai ? "selesai" : "berjalan / terputus"}` : "Belum ada"}
                     ikon={<Ikon nama="clock" ukuran={20} />} nada="accent" />
        <KartuMetrik label={`Aktivitas ${rym ? namaBulan(rym) : ""}`} nilai={rp(ringkas?.aktivitas ?? 0)} satuan="baris"
                     catatan={`${rp(ringkas?.visit ?? 0)} visit`} ikon={<Ikon nama="database" ukuran={20} />} nada="accent" />
        <KartuMetrik label="Kontrak tersentuh" nilai={rp(ringkas?.kontrak ?? 0)} satuan="kontrak"
                     catatan={`${rp(ringkas?.pic ?? 0)} PIC`} ikon={<Ikon nama="chart" ukuran={20} />} nada="good" />
        <KartuMetrik label="Cabang berisi data" nilai={ringkas?.cabang ?? 0} satuan={`/ ${daftarCabang.length} aktif`}
                     catatan={akhir?.cabang_gagal?.length ? `${akhir.cabang_gagal.length} gagal di tarikan terakhir` : "Tidak ada yang gagal"}
                     ikon={<Ikon nama="building" ukuran={20} />} nada={akhir?.cabang_gagal?.length ? "bad" : "netral"} />
      </div>

      <section className="card mt lk-kartu">
        <div className="lk-kepala">
          <h3>Data LKH</h3>
          <div className="pr-alat">
            <label className="pr-pilih"><span className="muted">Bulan</span>
              <select value={rym} onChange={(e) => { setRym(e.target.value); setHal(0); muatRingkas(e.target.value); }}>
                {bulanAda.map((b) => <option key={b} value={b}>{namaBulan(b)}</option>)}
              </select>
            </label>
            <label className="pr-pilih"><span className="muted">Cabang</span>
              <select value={cabang} onChange={(e) => { setCabang(e.target.value); setHal(0); }}>
                <option value="">Semua cabang</option>
                {daftarCabang.map((c) => <option key={c.branch_id} value={c.branch_id}>{c.cabang}</option>)}
              </select>
            </label>
            <KotakCari nilai={cari} onUbah={(v) => { setCari(v); setHal(0); }} placeholder="No. kontrak, NIK, collector, hasil" />
            <span className="muted pr-jumlah">{data ? `${rp(data.total)} aktivitas` : "memuat…"}</span>
          </div>
        </div>
        <div className="pr-scroll lk-scroll">
          <table className="pa-tabel pr-tbl">
            <thead><tr>
              <th>Tanggal aktivitas</th><th>Cabang</th><th className="pr-pic">Collector</th><th>Jabatan</th>
              <th>No. kontrak</th><th>Produk</th><th>Tipe</th><th>Hasil</th><th>Interaksi</th><th>Kategori</th>
              <th>Jatuh tempo</th><th className="r">OVD</th><th className="r">Bucket</th><th>PTP</th><th>Tgl bayar</th>
              <th className="r">Nominal bayar</th><th className="r">Angsuran</th><th className="r">OS pokok</th><th>Kode aktivitas</th>
            </tr></thead>
            <tbody>
              {data?.baris.map((b) => (
                <tr key={b.activity_code}>
                  <td className="num">{waktu(b.tanggal_aktifitas)}</td>
                  <td>{b.cabang ?? b.branch_id}</td>
                  <td className="pr-pic"><div className="pr-nama">{(b.nama_collector ?? "").replace(/^\d+\s*-\s*/, "") || "—"}</div><div className="pr-nik num">{b.nik ?? "—"}</div></td>
                  <td>{b.jabatan ?? "—"}</td>
                  <td className="num">{b.agreement_no ?? "—"}</td><td>{b.product ?? "—"}</td>
                  <td>{b.tipe_aktifitas ?? "—"}</td><td>{b.hasil_aktifitas ?? "—"}</td><td>{b.interaksi_by ?? "—"}</td>
                  <td>{b.case_category ?? "—"}</td>
                  <td className="num">{tgl(b.due_date)}</td>
                  <td className="r num">{b.ovd_days ?? "—"}</td><td className="r num">{b.bucket_ovd ?? "—"}</td>
                  <td className="num">{tgl(b.ptp_date)}</td><td className="num">{tgl(b.tgl_bayar)}</td>
                  <td className="r num">{rp(b.nominal_bayar)}</td><td className="r num">{rp(b.installment_amount)}</td>
                  <td className="r num">{rp(b.outstanding_principal)}</td>
                  <td className="num muted">{b.activity_code}</td>
                </tr>
              ))}
              {data && !data.baris.length && <tr><td colSpan={19} className="empty">Tidak ada data LKH</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pa-pager">
          <span className="faint">
            {data?.total ? <>Menampilkan <b>{hal * data.per + 1}–{Math.min((hal + 1) * data.per, data.total)}</b> dari <b>{rp(data.total)}</b></> : "—"}
          </span>
          {totalHal > 1 && (
            <div className="pa-pager-btn">
              <button className="btn ghost sm" disabled={hal === 0} onClick={() => setHal(hal - 1)}>← Sebelumnya</button>
              <span className="faint num">{hal + 1} / {totalHal}</span>
              <button className="btn ghost sm" disabled={hal >= totalHal - 1} onClick={() => setHal(hal + 1)}>Berikutnya →</button>
            </div>
          )}
        </div>
      </section>

      <section className="card mt lk-kartu">
        <div className="lk-kepala"><h3>Riwayat penarikan LKH</h3>
          <span className="muted">Jadwal: <code className="num">/api/cron/tarik-lkh?token=CRON_SECRET</code></span>
          {log.length > 1 && (
            <button className="btn ghost sm" disabled={sibuk} onClick={bersihkan}>
              <Ikon nama="trash" ukuran={14} /> Bersihkan riwayat
            </button>
          )}</div>
        <div className="pr-scroll lk-scroll-kecil">
          <table className="pa-tabel pr-tbl">
            <thead><tr><th>Waktu mulai</th><th>Bulan</th><th>Pemicu</th><th>Status</th><th className="r">Aktivitas</th><th className="r">Durasi</th><th className="pr-lebar">Cabang gagal</th></tr></thead>
            <tbody>
              {log.map((l) => {
                const gagal = l.cabang_gagal?.length ?? 0;
                const dur = l.selesai ? Math.round((new Date(l.selesai).getTime() - new Date(l.mulai).getTime()) / 1000) : null;
                return (
                  <tr key={l.id}>
                    <td className="num">{waktu(l.mulai)}</td><td className="num">{l.rym}</td>
                    <td>{l.pemicu.startsWith("manual") ? `manual (${l.pemicu.slice(7)})` : l.pemicu}</td>
                    <td><span className={"pa-status " + (!l.selesai ? "warn" : gagal ? "bad" : "good")}>{!l.selesai ? "terputus" : gagal ? `${gagal} gagal` : "berhasil"}</span></td>
                    <td className="r num">{rp(l.jumlah_baris)}</td>
                    <td className="r num">{dur === null ? "—" : `${dur} dtk`}</td>
                    <td className="muted pr-lebar">{gagal ? l.cabang_gagal!.join("; ") : "—"}</td>
                  </tr>
                );
              })}
              {!log.length && <tr><td colSpan={7} className="empty">Belum ada riwayat</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
