"use client";

import { useEffect, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";

type Kolom = { kolom: string; label: string; jenis: Jenis; field_api: string | null; ditarik: boolean };
type Jenis = "angka" | "teks" | "tanggal";
type Log = { mulai: string; durasi_ms: number | null; berhasil: boolean; baris: number; pesan: string | null; pemicu: string };
type Header = { nama: string; nilai: string };
type Sumber = {
  kode: string; nama: string; url: string; metode: string; header: Header[]; field_kunci: string | null; tabel: string;
  per_cabang: boolean; param_cabang: string | null; param_tanggal: string | null; format_tanggal: string; param_halaman: string | null; param_ukuran: string | null;
  ukuran_halaman: number; jalur_data: string | null; aktif: boolean; token_cron: string | null;
  ditarik_pada: string | null; baris_terakhir: number | null; galat: string | null; kolom: Kolom[]; log: Log[];
};
type Bawaan = { kode: string; nama: string; url: string; urlAsli: string; cron: string; tabel: string; oleh: string | null };
type Data = { sumber: Sumber[]; bawaan: Bawaan[] };
type Uji = { ok: boolean; jumlah: number; total: number | null; jalur: string | null; field: { field: string; jenis: Jenis; contoh: string }[]; kunci: string | null; cocok: number; pesan: string | null };
type BarisField = { field: string; jenis: Jenis; contoh: string; kolom: string | null; pilih: boolean };
type Draf = {
  nama: string; url: string; metode: string; header: Header[]; field_kunci: string; per_cabang: boolean; param_cabang: string; param_tanggal: string; format_tanggal: string;
  param_halaman: string; param_ukuran: string; ukuran_halaman: string; jalur_data: string; aktif: boolean; field: BarisField[];
};
const BARU = "baru";
const FORMAT = ["YYYY-MM-DD", "YYYYMMDD", "DD-MM-YYYY", "YYYYMM", "YYYY-MM"];
const drafBaru = (): Draf => ({ nama: "", url: "", metode: "GET", header: [], field_kunci: "", per_cabang: true, param_cabang: "BranchID", param_tanggal: "", format_tanggal: FORMAT[0],
  param_halaman: "page", param_ukuran: "page_size", ukuran_halaman: "300", jalur_data: "data", aktif: true, field: [] });
const drafDari = (s: Sumber): Draf => ({ nama: s.nama, url: s.url ?? "", metode: s.metode, header: s.header, field_kunci: s.field_kunci ?? "", per_cabang: s.per_cabang,
  param_cabang: s.param_cabang ?? "", param_tanggal: s.param_tanggal ?? "", format_tanggal: s.format_tanggal, param_halaman: s.param_halaman ?? "", param_ukuran: s.param_ukuran ?? "",
  ukuran_halaman: String(s.ukuran_halaman), jalur_data: s.jalur_data ?? "", aktif: s.aktif,
  field: s.kolom.filter((k) => k.field_api).map((k) => ({ field: k.field_api!, jenis: k.jenis, contoh: "", kolom: k.kolom, pilih: k.ditarik })) });
const waktu = (s: string) => new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
const n = (v: number) => v.toLocaleString("id-ID");

function Salin({ teks }: { teks: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="btn ghost sm" onClick={async () => { try { await navigator.clipboard.writeText(teks); setOk(true); setTimeout(() => setOk(false), 1500); } catch { prompt("Salin alamat ini:", teks); } }}>
      <Ikon nama={ok ? "check" : "copy"} ukuran={14} /> {ok ? "Tersalin" : "Salin"}
    </button>
  );
}

/** Source API: buat dan ubah sumber data API, lalu ambil alamat cron-nya. */
export default function Client({ kodeAwal }: { kodeAwal: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [pilih, setPilih] = useState(kodeAwal ?? "loc");
  const [draf, setDraf] = useState<Draf>(drafBaru);
  const [asal, setAsal] = useState("");
  const [uji, setUji] = useState<Uji | null>(null);
  const [cari, setCari] = useState("");
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const [host, setHost] = useState("");
  const urut = useRef(0);

  const bawaan = data?.bawaan.find((b) => b.kode === pilih);
  const sumber = data?.sumber.find((s) => s.kode === pilih);
  const berubah = !bawaan && JSON.stringify(draf) !== asal;

  function isi(d: Data, kode: string) {
    const b = d.bawaan.find((x) => x.kode === kode), s = d.sumber.find((x) => x.kode === kode);
    const baru = b ? { ...drafBaru(), url: b.url } : s ? drafDari(s) : drafBaru();
    urut.current++; setPilih(b || s ? kode : BARU); setDraf(baru); setAsal(JSON.stringify(baru)); setUji(null); setCari("");
  }
  useEffect(() => {
    setHost(location.origin);
    fetch("/api/admin/source-api", { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? "Gagal memuat.", nada: "bad" }); return; }
      setData(j); isi(j, kodeAwal ?? "loc");
    }).catch(() => setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function buka(kode: string) {
    if (!data || (berubah && !confirm("Perubahan belum disimpan. Tinggalkan?"))) return;
    setPesan(null); isi(data, kode);
  }
  const ubah = (p: Partial<Draf>) => setDraf((d) => ({ ...d, ...p }));
  const ubahField = (f: string, p: Partial<BarisField>) => setDraf((d) => ({ ...d, field: d.field.map((x) => (x.field === f ? { ...x, ...p } : x)) }));

  async function kirim(apa: string, metode: string, badan?: unknown, qs = "") {
    setSibuk(apa); setPesan(null);
    try {
      const r = await fetch("/api/admin/source-api" + qs, { method: metode, headers: { "content-type": "application/json" }, body: badan ? JSON.stringify(badan) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? `Gagal (HTTP ${r.status}).`, nada: "bad" }); return null; }
      return j;
    } catch { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); return null; } finally { setSibuk(null); }
  }

  async function jalankanUji() {
    const ini = ++urut.current;
    const j: Uji | null = await kirim("uji", "PATCH", { aksi: "uji", kode: sumber?.kode, draf });
    if (!j || ini !== urut.current) return;
    setUji(j);
    if (!j.ok) return;
    setDraf((d) => {
      const ada = new Map(d.field.map((f) => [f.field, f]));
      const pertama = !d.field.length;
      return { ...d, jalur_data: j.jalur ?? "", field_kunci: j.kunci ?? d.field_kunci, field: [
        ...j.field.map((f) => { const a = ada.get(f.field); return a ? { ...a, contoh: f.contoh, jenis: a.kolom ? a.jenis : f.jenis } : { ...f, kolom: null, pilih: pertama }; }),
        ...d.field.filter((f) => f.kolom && !j.field.some((x) => x.field === f.field)),
      ] };
    });
  }
  async function simpan() {
    const j = bawaan
      ? await kirim("simpan", "POST", { bawaan: bawaan.kode, url: draf.url.trim() === bawaan.urlAsli ? null : draf.url })
      : await kirim("simpan", "POST", { ...draf, kode: sumber?.kode, field: draf.field.filter((f) => f.pilih).map((f) => ({ field: f.field, jenis: f.jenis })) });
    if (!j) return;
    setData(j); isi(j, bawaan?.kode ?? j.kode);
    setPesan({ t: sumber || bawaan ? "Perubahan tersimpan." : "Sumber dibuat. Tarik sekarang untuk memastikan, lalu pasang alamat cron-nya.", nada: "good" });
  }
  async function tarik() {
    const j = await kirim("tarik", "PATCH", { aksi: "tarik", kode: sumber!.kode });
    if (!j) return;
    setData(j); const h = j.hasil;
    setPesan({ t: h.berhasil ? `${n(h.baris)} kontrak tersimpan.${h.pesan ? ` Catatan: ${h.pesan}.` : ""}` : `Tarikan gagal: ${h.pesan}`, nada: h.berhasil ? (h.pesan ? "warn" : "good") : "bad" });
  }

  const kandidat = draf.field.filter((f) => f.field !== draf.field_kunci);
  const terlihat = kandidat.filter((f) => !cari || `${f.field} ${f.kolom ?? ""}`.toLowerCase().includes(cari.toLowerCase()));
  const terpilih = kandidat.filter((f) => f.pilih).length;
  const cron = bawaan ? `${host}${bawaan.cron}?token=CRON_SECRET` : sumber ? `${host}/api/cron/sumber/${sumber.kode}?token=${sumber.token_cron ?? ""}` : "";
  const bisaSimpan = bawaan ? draf.url.trim() !== bawaan.url && !!draf.url.trim() : berubah && !!draf.nama.trim() && !!draf.field_kunci && terpilih > 0;
  const isian = (label: string, kunci: keyof Draf, ph = "") => (
    <label className="field"><span>{label}</span><input value={draf[kunci] as string} placeholder={ph} onChange={(e) => ubah({ [kunci]: e.target.value } as Partial<Draf>)} /></label>
  );
  const entri = (kode: string, nama: string, titik: string, label: string) => (
    <li key={kode} className={pilih === kode ? "pilih" : ""}>
      <button type="button" className="mm-entri" aria-current={pilih === kode || undefined} onClick={() => buka(kode)}>
        <Ikon nama={kode === BARU ? "plus" : "plug"} ukuran={16} /><span>{nama}</span>
        {titik && <i className={"titik-status " + titik} role="img" aria-label={label} title={label} />}
      </button>
    </li>
  );

  return (
    <>
      <JudulHalaman judul="Source API" aksi={<button type="button" className="btn" disabled={!data} onClick={() => buka(BARU)}><Ikon nama="plus" ukuran={15} /> Source API baru</button>} />
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}
      {!data ? !pesan && <p className="muted" role="status">Memuat…</p> : (
        <div className="card mm sa">
          <nav className="mm-kiri" aria-label="Daftar source API">
            <header className="mm-kepala"><h2>Bawaan</h2></header>
            <ul>{data.bawaan.map((b) => entri(b.kode, b.nama, "", ""))}</ul>
            <header className="mm-kepala"><h2>Buatan sendiri</h2></header>
            <ul>
              {data.sumber.map((s) => entri(s.kode, s.nama, !s.aktif ? "netral" : s.galat ? "bad" : s.ditarik_pada ? "good" : "warn",
                !s.aktif ? "Nonaktif" : s.galat ? "Tarikan terakhir gagal" : s.ditarik_pada ? "Tarikan terakhir berhasil" : "Belum pernah ditarik"))}
              {pilih === BARU && entri(BARU, draf.nama || "Source API baru", "", "")}
              {!data.sumber.length && pilih !== BARU && <li className="muted small">Belum ada</li>}
            </ul>
          </nav>

          <section className="sa-isi" aria-label="Rincian source API">
            <div className="sa-blok">
              <div className="sa-judul"><h3>{bawaan ? bawaan.nama : sumber ? sumber.nama : "Source API baru"}</h3>
                {sumber && <label className="ind-cek"><input type="checkbox" checked={draf.aktif} onChange={(e) => ubah({ aktif: e.target.checked })} /> Aktif</label>}</div>
              {!bawaan && <label className="field sa-nama"><span>Nama</span><input value={draf.nama} maxLength={80} placeholder="mis. Pembayaran" onChange={(e) => ubah({ nama: e.target.value })} /></label>}
              <div className="sa-alamat">
                {!bawaan && <label className="field"><span>Metode</span><select value={draf.metode} onChange={(e) => ubah({ metode: e.target.value })}><option>GET</option><option>POST</option></select></label>}
                <label className="field sa-url"><span>Alamat API</span><input type="url" value={draf.url} placeholder="https://api2-collar.smartfinance.co.id/api/v1/…" onChange={(e) => ubah({ url: e.target.value })} /></label>
                {!bawaan && <button type="button" className="btn" disabled={!!sibuk || !draf.url.trim()} onClick={jalankanUji}><Ikon nama="plug" ukuran={14} /> {sibuk === "uji" ? "Menguji…" : "Uji"}</button>}
              </div>
              {bawaan && draf.url !== bawaan.urlAsli && <button type="button" className="mm-asli" onClick={() => ubah({ url: bawaan.urlAsli })}><Ikon nama="refresh" ukuran={12} /> Kembalikan alamat asli</button>}
              {uji && (uji.ok
                ? <p className={"sa-hasil " + (uji.cocok ? "good" : "warn")} role="status">{n(uji.jumlah)} baris terbaca{uji.total ? ` dari ${n(uji.total)}` : ""} (satu cabang). {uji.kunci ? <><b>{n(uji.cocok)}</b> nomor kontrak cocok dengan LOC.</> : "Pilih field nomor kontraknya."}</p>
                : <p className="sa-hasil bad" role="alert">{uji.pesan}</p>)}
              {!bawaan && (
                <details className="sa-lanjut">
                  <summary><Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" /> Parameter dan header</summary>
                  <label className="ind-cek"><input type="checkbox" checked={draf.per_cabang} onChange={(e) => ubah({ per_cabang: e.target.checked })} /> Diminta per cabang</label>
                  <div className="sa-grid">
                    {draf.per_cabang && isian("Parameter cabang", "param_cabang", "BranchID")}
                    {isian("Parameter tanggal", "param_tanggal", "kosong = tidak dikirim")}
                    {draf.param_tanggal && <label className="field"><span>Format tanggal</span><select value={draf.format_tanggal} onChange={(e) => ubah({ format_tanggal: e.target.value })}>{FORMAT.map((f) => <option key={f}>{f}</option>)}</select></label>}
                    {isian("Parameter halaman", "param_halaman", "kosong = satu halaman")}
                    {isian("Parameter ukuran", "param_ukuran", "page_size")}
                    {isian("Baris per halaman", "ukuran_halaman", "300")}
                    {isian("Letak data di respons", "jalur_data", "data")}
                  </div>
                  {draf.header.map((h, i) => (
                    <div className="sa-header" key={i}>
                      <input value={h.nama} placeholder="Authorization" aria-label="Nama header" onChange={(e) => ubah({ header: draf.header.map((x, k) => (k === i ? { ...x, nama: e.target.value } : x)) })} />
                      <input value={h.nilai} placeholder="Nilai" aria-label={`Nilai header ${h.nama}`} autoComplete="off" onFocus={(e) => e.target.select()} onChange={(e) => ubah({ header: draf.header.map((x, k) => (k === i ? { ...x, nilai: e.target.value } : x)) })} />
                      <button type="button" className="btn ghost sm" aria-label={`Hapus header ${h.nama}`} onClick={() => ubah({ header: draf.header.filter((_, k) => k !== i) })}><Ikon nama="trash" ukuran={14} /></button>
                    </div>))}
                  <button type="button" className="mm-tambah" onClick={() => ubah({ header: [...draf.header, { nama: "", nilai: "" }] })}><Ikon nama="plus" ukuran={14} /> Header</button>
                </details>
              )}
            </div>

            {!bawaan && (
              <div className="sa-blok">
                <div className="sa-judul"><h3>Field yang diambil</h3>{kandidat.length > 0 && <span className="muted small">{terpilih} dari {kandidat.length}</span>}</div>
                {!draf.field.length ? <p className="muted small">Uji alamatnya dulu untuk melihat field yang tersedia.</p> : (
                  <>
                    <div className="sa-alat">
                      <label className="field"><span>Nomor kontrak</span><select value={draf.field_kunci} onChange={(e) => ubah({ field_kunci: e.target.value })}>
                        <option value="">Pilih field…</option>
                        {draf.field_kunci && !draf.field.some((f) => f.field === draf.field_kunci) && <option>{draf.field_kunci}</option>}
                        {draf.field.map((f) => <option key={f.field}>{f.field}</option>)}</select></label>
                      <label className="field"><span>Cari field</span><input type="search" value={cari} onChange={(e) => setCari(e.target.value)} /></label>
                      <button type="button" className="btn ghost sm" onClick={() => { const semua = terlihat.every((f) => f.pilih), s = new Set(terlihat.map((f) => f.field)); ubah({ field: draf.field.map((f) => (s.has(f.field) ? { ...f, pilih: !semua } : f)) }); }}>{terlihat.every((f) => f.pilih) ? "Lepas semua" : "Pilih semua"}</button>
                    </div>
                    <div className="ps-scroll sa-tabel">
                      <table className="ps-tabel">
                        <thead><tr><th><span className="sr-only">Ambil</span></th><th>Field</th><th>Jenis</th><th>Contoh</th><th>Kolom</th></tr></thead>
                        <tbody>{terlihat.map((f) => (
                          <tr key={f.field}>
                            <td><input type="checkbox" aria-label={`Ambil ${f.field}`} checked={f.pilih} onChange={(e) => ubahField(f.field, { pilih: e.target.checked })} /></td>
                            <td><b>{f.field}</b></td>
                            <td>{f.kolom ? f.jenis : <select aria-label={`Jenis ${f.field}`} value={f.jenis} onChange={(e) => ubahField(f.field, { jenis: e.target.value as Jenis })}><option value="teks">teks</option><option value="angka">angka</option><option value="tanggal">tanggal</option></select>}</td>
                            <td className="num muted sa-contoh" title={f.contoh}>{f.contoh || "—"}</td>
                            <td className="num muted">{f.kolom ?? "baru"}</td>
                          </tr>))}</tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

            {(sumber || bawaan) && (
              <div className="sa-blok">
                <div className="sa-judul"><h3>Alamat cron-job.org</h3>
                  {sumber && <button type="button" className="btn ghost sm" disabled={!!sibuk} onClick={async () => { if (!confirm("Ganti token? Alamat lama langsung tidak berlaku dan jadwal di cron-job.org harus diperbarui.")) return; const j = await kirim("token", "PATCH", { aksi: "token", kode: sumber.kode }); if (j) { setData(j); setPesan({ t: "Token diganti. Perbarui alamatnya di cron-job.org.", nada: "warn" }); } }}>Ganti token</button>}
                </div>
                <div className="sa-cron"><code>{cron}</code><Salin teks={cron} /></div>
                {bawaan && <p className="muted small">Ganti CRON_SECRET dengan nilai di Environment Variables Vercel.</p>}
              </div>
            )}

            {sumber && (
              <div className="sa-blok">
                <div className="sa-judul"><h3>Riwayat tarikan</h3><button type="button" className="btn ghost sm" disabled={!!sibuk || berubah} title={berubah ? "Simpan perubahan dulu" : undefined} onClick={tarik}><Ikon nama="refresh" ukuran={14} /> {sibuk === "tarik" ? "Menarik…" : "Tarik sekarang"}</button></div>
                {sumber.log.length ? (
                  <ul className="sa-log">{sumber.log.map((l) => (
                    <li key={l.mulai}><span className={"pa-status " + (l.berhasil ? "good" : "bad")}>{l.berhasil ? "Berhasil" : "Gagal"}</span><span>{waktu(l.mulai)} · {l.pemicu === "cron" ? "terjadwal" : "manual"}{l.durasi_ms ? ` · ${Math.round(l.durasi_ms / 1000)} dtk` : ""}</span><b className="num">{n(l.baris)} kontrak</b>{l.pesan && <small>{l.pesan}</small>}</li>))}</ul>
                ) : <p className="muted small">Belum pernah ditarik.</p>}
              </div>
            )}

            <footer className="sa-kaki">
              {sumber && <button type="button" className="btn danger" disabled={!!sibuk} onClick={async () => { if (!confirm(`Hapus source API "${sumber.nama}" beserta pendaftaran kolomnya? Tabel datanya dibiarkan.`)) return; const j = await kirim("hapus", "DELETE", undefined, `?kode=${sumber.kode}`); if (j) { setData(j); isi(j, "loc"); setPesan({ t: "Source API dihapus. Hapus juga jadwalnya di cron-job.org.", nada: "good" }); } }}>Hapus</button>}
              <span />
              <button type="button" className="btn primary" disabled={!!sibuk || !bisaSimpan} onClick={simpan}>{sibuk === "simpan" ? "Menyimpan…" : sumber || bawaan ? "Simpan perubahan" : "Buat source API"}</button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
