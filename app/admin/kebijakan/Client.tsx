"use client";

import { useEffect, useState } from "react";
import JudulHalaman from "@/components/JudulHalaman";
import { namaPeriode } from "@/lib/format";
import AturanKebijakan from "./AturanKebijakan";

type HM = { periode: string; tgl_half_month: string | null; catatan: string | null; diubah_oleh: string | null };
type Penanda = { id: string; nik: string; nama: string | null; jabatan: string | null; cabang: string | null;
  jenis: "okaru" | "resign_fraud"; tanggal: string; keterangan: string | null };

const JENIS: Record<string, string> = { okaru: "Karyawan baru (OKARU)", resign_fraud: "Resign karena fraud/integritas" };

export default function Client() {
  const [hm, setHm] = useState<HM[]>([]);
  const [penanda, setPenanda] = useState<Penanda[]>([]);
  const [pesan, setPesan] = useState<string | null>(null);
  const [tglHm, setTglHm] = useState("");
  const [baru, setBaru] = useState({ nik: "", jenis: "okaru", tanggal: "", keterangan: "" });
  const [area, setArea] = useState<any[]>([]);
  const [hasilUnggah, setHasilUnggah] = useState<string | null>(null);
  const muatArea = async () => {
    const r = await fetch("/api/admin/kebijakan/area-target");
    if (r.ok) setArea((await r.json()).baris);
  };
  useEffect(() => { muatArea(); }, []);
  const unggah = async (f: File) => {
    setHasilUnggah(null);
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch("/api/admin/kebijakan/area-target", { method: "POST", body: fd });
    const j = await r.json();
    if (!r.ok) { setHasilUnggah(j.error ?? "Gagal mengunggah"); return; }
    setHasilUnggah(`${j.simpan} baris tersimpan${j.galat.length ? ` · ${j.galat.length} baris ditolak: ${j.galat.slice(0, 5).join("; ")}` : ""}`);
    await muatArea();
  };

  const muat = async () => {
    const r = await fetch("/api/admin/kebijakan");
    const j = await r.json();
    if (!r.ok) { setPesan(j.error ?? "Gagal memuat"); return; }
    setHm(j.halfMonth); setPenanda(j.penanda);
  };
  useEffect(() => { muat(); }, []);

  const kirim = async (body: any) => {
    setPesan(null);
    const r = await fetch("/api/admin/kebijakan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) { setPesan(j.error ?? "Gagal menyimpan"); return false; }
    await muat(); return true;
  };
  const hapus = async (qs: string) => {
    const r = await fetch(`/api/admin/kebijakan?${qs}`, { method: "DELETE" });
    if (!r.ok) setPesan((await r.json()).error ?? "Gagal menghapus");
    await muat();
  };

  return (
    <>
      <JudulHalaman judul="Pengaturan Kebijakan" />
      {pesan && <div className="alert bad mt">{pesan}</div>}

      <AturanKebijakan />

      <section className="card card-pad mt">
        <h3>Tanggal Half Month</h3>
        <div className="pr-tab mt">
          <label className="field">Tanggal
            <input type="date" value={tglHm} onChange={(e) => setTglHm(e.target.value)} />
          </label>
          <button className="btn" disabled={!tglHm}
                  onClick={async () => { if (await kirim({ aksi: "half_month", tgl: tglHm })) setTglHm(""); }}>Simpan</button>
        </div>
        <div className="tabel-scroll mt">
          <table className="pa-tabel">
            <thead><tr><th>Periode</th><th>Tanggal Half Month</th><th>Diubah oleh</th><th /></tr></thead>
            <tbody>
              {hm.map((h) => (
                <tr key={h.periode}>
                  <td>{namaPeriode(h.periode)}</td><td className="num">{h.tgl_half_month ?? "—"}</td>
                  <td>{h.diubah_oleh ?? "—"}</td>
                  <td className="r"><button className="btn ghost sm" onClick={() => hapus(`periode=${h.periode}`)}>Hapus</button></td>
                </tr>
              ))}
              {!hm.length && <tr><td colSpan={4} className="empty">Belum ada tanggal Half Month</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card card-pad mt">
        <h3>Target penyelesaian & growth per Area</h3>
        <div className="pr-tab mt">
          <a className="btn ghost" href="/api/admin/kebijakan/area-target?template=1">Unduh template</a>
          <label className="btn">Unggah Excel
            <input type="file" accept=".xlsx,.xls" hidden
                   onChange={(e) => { const f = e.target.files?.[0]; if (f) unggah(f); e.target.value = ""; }} />
          </label>
        </div>
        {hasilUnggah && <p className="muted mt">{hasilUnggah}</p>}
        <div className="tabel-scroll mt">
          <table className="pa-tabel">
            <thead><tr><th>Periode</th><th>Area</th><th>Produk</th><th className="r">Target penyelesaian</th>
              <th className="r">Growth delinquency</th><th className="r">Growth aset</th><th>Diunggah oleh</th></tr></thead>
            <tbody>
              {area.map((a) => (
                <tr key={`${a.periode}|${a.area}|${a.produk}`}>
                  <td>{namaPeriode(a.periode)}</td><td>{a.area}</td><td>{a.produk}</td>
                  <td className="r num">{a.target_penyelesaian === null ? "—" : Number(a.target_penyelesaian).toLocaleString("id-ID")}</td>
                  <td className="r num">{a.growth_delq === null ? "—" : `${Number(a.growth_delq)}%`}</td>
                  <td className="r num">{a.growth_aset === null ? "—" : `${Number(a.growth_aset)}%`}</td>
                  <td>{a.diunggah_oleh ?? "—"}</td>
                </tr>
              ))}
              {!area.length && <tr><td colSpan={7} className="empty">Belum ada data</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card card-pad mt">
        <h3>Penanda karyawan</h3>
        <div className="pr-tab mt">
          <label className="field">NIK
            <input value={baru.nik} onChange={(e) => setBaru({ ...baru, nik: e.target.value })} />
          </label>
          <label className="field">Jenis
            <select value={baru.jenis} onChange={(e) => setBaru({ ...baru, jenis: e.target.value })}>
              <option value="okaru">{JENIS.okaru}</option>
              <option value="resign_fraud">{JENIS.resign_fraud}</option>
            </select>
          </label>
          <label className="field">{baru.jenis === "okaru" ? "Tanggal efektif (setelah OKARU)" : "Tanggal resign"}
            <input type="date" value={baru.tanggal} onChange={(e) => setBaru({ ...baru, tanggal: e.target.value })} />
          </label>
          <label className="field">Keterangan
            <input value={baru.keterangan} onChange={(e) => setBaru({ ...baru, keterangan: e.target.value })} />
          </label>
          <button className="btn" disabled={!baru.nik || !baru.tanggal}
                  onClick={async () => { if (await kirim({ aksi: "penanda", ...baru })) setBaru({ nik: "", jenis: "okaru", tanggal: "", keterangan: "" }); }}>
            Simpan
          </button>
        </div>
        <div className="tabel-scroll mt">
          <table className="pa-tabel">
            <thead><tr><th>NIK</th><th>Nama</th><th>Jabatan</th><th>Cabang</th><th>Jenis</th><th>Tanggal</th><th>Keterangan</th><th /></tr></thead>
            <tbody>
              {penanda.map((p) => (
                <tr key={p.id}>
                  <td className="num">{p.nik}</td><td>{p.nama ?? "—"}</td><td>{p.jabatan ?? "—"}</td><td>{p.cabang ?? "—"}</td>
                  <td>{JENIS[p.jenis]}</td><td className="num">{p.tanggal}</td><td>{p.keterangan ?? ""}</td>
                  <td className="r"><button className="btn ghost sm" onClick={() => hapus(`id=${p.id}`)}>Hapus</button></td>
                </tr>
              ))}
              {!penanda.length && <tr><td colSpan={8} className="empty">Belum ada penanda</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
