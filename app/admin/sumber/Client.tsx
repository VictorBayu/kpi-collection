"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Ikon from "@/components/Ikon";
import JudulHalaman, { KartuMetrik, TitikStatus } from "@/components/JudulHalaman";

type Sumber = {
  kode: string; nama: string; jenis: "utama" | "api" | "unggah";
  tabel: string; kunci_gabung: string; field_kunci: string | null;
  url: string | null; metode: string; header: Record<string, string>;
  per_cabang: boolean;
  param_cabang: string | null; param_tanggal: string | null;
  param_halaman: string | null; param_ukuran: string | null;
  ukuran_halaman: number; jalur_data: string | null;
  aktif: boolean; urutan: number; keterangan: string | null;
  ditarik_pada: string | null; baris_terakhir: number | null; galat: string | null;
  jumlahKolom: number; jumlahBaris: number;
};

type Form = {
  baru: boolean; kode: string; nama: string; jenis: "api" | "unggah";
  kunci_gabung: string; field_kunci: string; url: string; metode: string;
  header: string; per_cabang: boolean;
  param_cabang: string; param_tanggal: string; param_halaman: string;
  param_ukuran: string; ukuran_halaman: string; jalur_data: string;
  aktif: boolean; urutan: string; keterangan: string;
};

const kosong = (): Form => ({
  baru: true, kode: "", nama: "", jenis: "unggah",
  kunci_gabung: "agreement_no", field_kunci: "", url: "", metode: "GET",
  header: "", per_cabang: true,
  param_cabang: "BranchID", param_tanggal: "", param_halaman: "page",
  param_ukuran: "page_size", ukuran_halaman: "300", jalur_data: "data",
  aktif: true, urutan: "100", keterangan: "",
});

const dariSumber = (s: Sumber): Form => ({
  baru: false, kode: s.kode, nama: s.nama,
  jenis: s.jenis === "unggah" ? "unggah" : "api",
  kunci_gabung: s.kunci_gabung, field_kunci: s.field_kunci ?? "",
  url: s.url ?? "", metode: s.metode,
  header: Object.keys(s.header ?? {}).length ? JSON.stringify(s.header, null, 2) : "",
  per_cabang: s.per_cabang,
  param_cabang: s.param_cabang ?? "", param_tanggal: s.param_tanggal ?? "",
  param_halaman: s.param_halaman ?? "", param_ukuran: s.param_ukuran ?? "",
  ukuran_halaman: String(s.ukuran_halaman), jalur_data: s.jalur_data ?? "",
  aktif: s.aktif, urutan: String(s.urutan), keterangan: s.keterangan ?? "",
});

/**
 * Registri sumber data.
 *
 * Dulu daftar sumber tertanam di kode dan hanya ada dua. Layar ini
 * memindahkannya jadi data: API kedua, ketiga, dan seterusnya cukup
 * didaftarkan di sini, lalu kolom-kolomnya ditambahkan lewat CRUD Kolom
 * API seperti kolom lain.
 *
 * Urutan kerjanya sengaja dibuat terlihat di layar — daftar, kolom, tarik
 * — karena tiga langkah itu mudah terlupa salah satunya, dan sumber yang
 * sudah terdaftar tapi belum punya kolom akan diam saja tanpa memberi
 * tahu apa yang kurang.
 */
export default function Client() {
  const [daftar, setDaftar] = useState<Sumber[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<string | null>(null);

  const segarkan = useCallback(async () => {
    const r = await fetch("/api/admin/sumber", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setPesan(j.error ?? "Gagal memuat."); return; }
    setDaftar(j.sumber ?? []);
  }, []);

  useEffect(() => { segarkan(); }, [segarkan]);

  const ubah = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));

  async function kirim(cara: string, badan?: unknown, url = "/api/admin/sumber") {
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch(url, {
        method: cara,
        headers: badan ? { "content-type": "application/json" } : undefined,
        body: badan ? JSON.stringify(badan) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan(j.error ?? "Gagal."); return null; }
      await segarkan();
      return j;
    } finally { setSibuk(false); }
  }

  async function simpan() {
    if (!form) return;
    let header: Record<string, string> = {};
    if (form.header.trim()) {
      try {
        header = JSON.parse(form.header);
        if (typeof header !== "object" || Array.isArray(header)) throw new Error();
      } catch {
        setPesan('Header harus JSON objek, mis. {"Authorization": "Bearer xxx"}.');
        return;
      }
    }
    const badan = {
      ...form, header,
      ukuran_halaman: Number(form.ukuran_halaman) || 300,
      urutan: Number(form.urutan) || 100,
    };
    const j = await kirim(form.baru ? "POST" : "PUT", badan);
    if (j) {
      setPesan(form.baru
        ? `Sumber "${form.kode}" terdaftar. Tabelnya dibuat: ${j.tabel}. Langkah berikutnya: tambahkan kolomnya di CRUD Kolom API.`
        : "Tersimpan.");
      setForm(null);
    }
  }

  async function tarik(kode: string) {
    if (!confirm(`Tarik data dari sumber "${kode}" sekarang?`)) return;
    const j = await kirim("PATCH", { kode, aksi: "tarik" });
    if (j) {
      setPesan(j.berhasil
        ? `Berhasil — ${Number(j.baris).toLocaleString("id-ID")} kontrak tersimpan dari ${j.cabangSukses}/${j.cabangDiminta} cabang.`
        : `Gagal: ${j.pesan}`);
    }
  }

  const waktu = (t: string | null) =>
    t ? new Date(t).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";

  const aktifN = daftar.filter((d) => d.aktif).length;
  const totalKolom = daftar.reduce((n, d) => n + (d.jumlahKolom || 0), 0);
  const nApi = daftar.filter((d) => d.jenis !== "unggah").length;
  const nUnggah = daftar.filter((d) => d.jenis === "unggah").length;
  const nGagal = daftar.filter((d) => d.galat).length;
  const berhasil = (t: string) => /Berhasil|Tersimpan|terdaftar|dihapus/.test(t);

  const LABEL_JENIS = { utama: "Utama", api: "API", unggah: "Unggah" } as const;

  return (
    <>
      <JudulHalaman
        eyebrow="Integrasi indikator"
        meta={<><TitikStatus nada={aktifN ? "good" : "netral"} /> {aktifN} sumber aktif</>}
        judul="Sumber Data"
        aksi={
          <>
            <button className="btn ghost" onClick={() => setForm(kosong())}><Ikon nama="plus" ukuran={16} tebal={2.2} /> Sumber Excel</button>
            <Link className="btn" href="/admin/source-api?kode=baru"><Ikon nama="plus" ukuran={16} tebal={2.2} /> Source API</Link>
          </>
        }
      />

      {pesan && (
        <div className={"alert-box mb " + (berhasil(pesan) ? "good" : "bad")} role="status">
          <span className="alert-ikon" aria-hidden>{berhasil(pesan) ? "✓" : "✕"}</span>
          <span>{pesan}</span>
          <button className="alert-tutup" aria-label="Tutup pesan" onClick={() => setPesan(null)}>×</button>
        </div>
      )}

      {form && (
        <section className="card sd-form mb">
          <div className="sd-form-kepala">
            <span className="sd-ikon accent"><Ikon nama={form.baru ? "plus" : "pencil"} ukuran={18} /></span>
            <div>
              <h3>{form.baru ? "Daftarkan sumber baru" : `Ubah sumber ${form.kode}`}</h3>
            </div>
          </div>
          <div className="card-pad">

          <div className="kolom-form">
            {form.baru && (
              <label className="field">
                <span>Kode</span>
                <input value={form.kode} placeholder="mis. api_bayar"
                       onChange={(e) => ubah({ kode: e.target.value.toLowerCase() })} />
              </label>
            )}
            <label className="field">
              <span>Nama</span>
              <input value={form.nama} placeholder="mis. API Pembayaran"
                     onChange={(e) => ubah({ nama: e.target.value })} />
            </label>
            {form.baru && (
              <label className="field">
                <span>Kunci gabung</span>
                <input value={form.kunci_gabung}
                       onChange={(e) => ubah({ kunci_gabung: e.target.value.toLowerCase() })} />
                <small className="faint">Kolom penghubung ke data utama. Tidak bisa diubah setelah tabelnya dibuat.</small>
              </label>
            )}
          </div>

          <label className="field mt">
            <span>Keterangan</span>
            <input value={form.keterangan} placeholder="untuk apa sumber ini dipakai"
                   onChange={(e) => ubah({ keterangan: e.target.value })} />
          </label>

          <label className="ind-cek mt">
            <input type="checkbox" checked={form.aktif}
                   onChange={(e) => ubah({ aktif: e.target.checked })} />
            Aktif
          </label>

          </div>
          <div className="sd-form-kaki">
            <button className="btn ghost" disabled={sibuk} onClick={() => setForm(null)}>Batal</button>
            <button className="btn" disabled={sibuk} onClick={simpan}>
              <Ikon nama="check" ukuran={16} tebal={2.2} /> {form.baru ? "Daftarkan sumber" : "Simpan perubahan"}
            </button>
          </div>
        </section>
      )}

      <div className="sd-daftar">
        {daftar.map((s) => (
          <article className={"sd-kartu" + (s.aktif ? "" : " nonaktif") + (s.galat ? " galat" : "")} key={s.kode}>
            <div className="sd-baris">
              <div className="sd-identitas">
                <span className={"sd-ikon " + (s.jenis === "unggah" ? "warn" : "accent")}>
                  <Ikon nama={s.jenis === "unggah" ? "sheet" : "database"} ukuran={22} />
                </span>
                <div className="sd-nama">
                  <div className="sd-nama-atas">
                    <h3>{s.nama}</h3>
                    <span className={"sd-jenis " + s.jenis}>{LABEL_JENIS[s.jenis]}</span>
                    {!s.aktif && <span className="sd-jenis mati">Nonaktif</span>}
                  </div>
                  <div className="sd-kode num">
                    <span>{s.kode}</span><span className="sd-sep">•</span><span>{s.tabel}</span>
                    <span className="sd-pk">{s.jenis === "utama" ? "PK" : "Lookup"}: {s.kunci_gabung}</span>
                  </div>
                </div>
              </div>

              <dl className="sd-metrik">
                <div>
                  <dt>Kolom</dt>
                  <dd><b className="num">{s.jumlahKolom}</b> atribut</dd>
                </div>
                <div>
                  <dt>Kontrak</dt>
                  <dd>
                    <b className="num">{s.jumlahBaris < 0 ? "—" : s.jumlahBaris.toLocaleString("id-ID")}</b>
                    {s.jumlahBaris >= 0 && " baris"}
                  </dd>
                </div>
                <div>
                  <dt>Penarikan terakhir</dt>
                  <dd className="sd-tarik">
                    {s.jenis === "unggah"
                      ? <><Ikon nama="file" ukuran={14} /> diisi dari Excel</>
                      : s.galat
                        ? <><TitikStatus nada="bad" /> <span className="num">{waktu(s.ditarik_pada)}</span> <span className="sd-gagal">· gagal</span></>
                        : <><TitikStatus nada={s.ditarik_pada ? "good" : "netral"} /> <span className="num">{waktu(s.ditarik_pada)}</span></>}
                  </dd>
                </div>
              </dl>

              <div className="sd-aksi">
                {s.jenis === "api" && (
                  <>
                    <button className="btn tint sm" disabled={sibuk}
                            onClick={() => tarik(s.kode)}><Ikon nama="refresh" ukuran={15} /> Tarik</button>
                  </>
                )}
                {s.jenis === "unggah"
                  ? <button className="btn tint sm" onClick={() => setForm(dariSumber(s))}><Ikon nama="pencil" ukuran={15} /> Ubah</button>
                  : <Link className="btn tint sm" href={`/admin/source-api?kode=${s.jenis === "utama" ? "loc" : s.kode}`}><Ikon nama="pencil" ukuran={15} /> Ubah</Link>}
                {s.jenis === "unggah" && (
                  <button className="btn tint-bad sm" disabled={sibuk}
                          onClick={async () => {
                            if (!confirm(`Hapus sumber "${s.kode}" dari daftar? Tabel datanya tidak ikut dihapus.`)) return;
                            const j = await kirim("DELETE", undefined,
                              `/api/admin/sumber?kode=${encodeURIComponent(s.kode)}`);
                            if (j) setPesan(`Sumber "${s.kode}" dihapus. Tabel ${j.tabelTersisa} dibiarkan apa adanya.`);
                          }}><Ikon nama="trash" ukuran={15} /> Hapus</button>
                )}
              </div>
            </div>

            {s.keterangan && <p className="sd-ket">{s.keterangan}</p>}

            {s.galat && (
              <div className="alert-box bad sd-sisip">
                <span className="alert-ikon" aria-hidden>✕</span>
                <span><b>Penarikan terakhir gagal.</b> {s.galat}</span>
              </div>
            )}

          </article>
        ))}
        {!daftar.length && (
          <div className="sd-kosong">
            <Ikon nama="database" ukuran={28} />
            <b>Registri sumber belum terisi</b>
            <span className="muted">Jalankan migrasi v21 dulu, lalu muat ulang halaman ini.</span>
          </div>
        )}
      </div>

      <section className="sd-panduan">
        <span className="sd-ikon accent"><Ikon nama="bulb" ukuran={20} /></span>
        <div className="sd-panduan-teks">
          <h3>Relasi dan pembuatan indikator</h3>
        </div>
        <div className="sd-panduan-aksi">
          <Link className="btn sekunder" href="/admin/kolom-api">Kelola kolom</Link>
          <Link className="btn" href="/admin/indikator">Buat indikator</Link>
        </div>
      </section>

      <div className="km-grid tiga">
        <KartuMetrik label="Total sumber terdaftar" nilai={daftar.length} satuan="unit"
                     catatan={`${nApi} API/utama · ${nUnggah} tabel unggah`}
                     ikon={<Ikon nama="network" ukuran={20} />} nada="accent" />
        <KartuMetrik label="Kolom siap pakai" nilai={totalKolom.toLocaleString("id-ID")} satuan="kolom"
                     catatan="Terdaftar di seluruh sumber"
                     ikon={<Ikon nama="columns" ukuran={20} />} nada="accent" />
        <KartuMetrik label="Kesehatan penarikan" nilai={`${daftar.length - nGagal}/${daftar.length}`} satuan="sehat"
                     catatan={nGagal ? `${nGagal} sumber gagal pada penarikan terakhir` : "Tidak ada penarikan yang gagal"}
                     ikon={<Ikon nama={nGagal ? "alert" : "checkCircle"} ukuran={20} />}
                     nada={nGagal ? "bad" : "good"} />
      </div>
    </>
  );
}
