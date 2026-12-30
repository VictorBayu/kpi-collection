"use client";

import { useCallback, useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import { KUNCI_RPK, NAMA_ASAL, NAMA_TIPE, type KolomLoc, type KolomRpk } from "@/lib/rpk";
import FormKolom, { type Contoh, type Draf } from "./FormKolom";
import AksesNasional, { type PenggunaNasional } from "./AksesNasional";
import Pilih from "@/components/Pilih";
import type { Hitung } from "./AturanKontrak";
import DaftarRpk, { type KelompokHitung } from "./DaftarRpk";

type Data = { kolom: KolomRpk[]; kelompok: KelompokHitung[]; jabatan: string[]; beku: number; nasional: PenggunaNasional[]; loc: KolomLoc[]; contoh: Contoh[]; terisi: Record<string, number>; hitung: Hitung };

/** Ringkasan isi kolom untuk tabel. */
function ringkas(k: KolomRpk) {
  if (k.asal === "rumus") return k.rumus ?? "";
  if (k.tipe === "pilihan") return (k.opsi.daftar ?? []).join(", ");
  if (k.tipe === "daftar_tanggal") return `${k.opsi.mulai === "hari_ini" ? "Hari ini" : "Tanggal 1"} s.d. ${k.opsi.sampai === "akhir_depan" ? "akhir bulan depan" : "akhir bulan berjalan"}`;
  return k.asal === "loc" ? k.kode : "";
}

const BARU: Record<KolomRpk["asal"], Draf> = {
  loc: { baru: true, kode: "", label: "", asal: "loc", tipe: "teks", opsi: {}, rumus: null, wajib: false, tampil: true, lebar: 150 },
  isian: { baru: true, kode: "", label: "", asal: "isian", tipe: "pilihan", opsi: {}, rumus: null, wajib: true, tampil: true, lebar: 150 },
  rumus: { baru: true, kode: "", label: "", asal: "rumus", tipe: "teks", opsi: {}, rumus: "", wajib: false, tampil: true, lebar: 150 },
};

export default function Client() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<"kolom" | "kontrak" | "nasional">("kolom");
  const [draf, setDraf] = useState<Draf | null>(null);
  const [pesan, setPesan] = useState<{ teks: string; buruk?: boolean } | null>(null);
  const [seret, setSeret] = useState<string | null>(null);

  const muat = useCallback(async () => {
    const r = await fetch("/api/admin/rpk-kolom", { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok || !j) { setPesan({ teks: j?.error ?? "Gagal memuat. Periksa koneksi lalu muat ulang.", buruk: true }); return; }
    setData(j);
  }, []);
  useEffect(() => { muat(); }, [muat]);

  /** Mengembalikan pesan galat, atau null bila berhasil. */
  async function kirim(cara: string, badan?: unknown, query = ""): Promise<string | null> {
    const r = await fetch("/api/admin/rpk-kolom" + query, { method: cara, headers: { "content-type": "application/json" }, body: badan ? JSON.stringify(badan) : undefined }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    return r?.ok ? null : j?.error ?? "Gagal menyimpan. Periksa koneksi lalu coba lagi.";
  }

  async function simpanUrutan(kolom: KolomRpk[]) {
    setData((d) => d && { ...d, kolom });
    const g = await kirim("PUT", { urutan: kolom.map((k) => k.kode) });
    if (g) { setPesan({ teks: g, buruk: true }); muat(); }
  }
  function geser(kode: string, ke: number) {
    if (!data) return;
    const dari = data.kolom.findIndex((k) => k.kode === kode);
    // Agreement No selalu pertama karena dibekukan di kiri lembar.
    if (dari < 1 || ke < 1 || ke >= data.kolom.length || dari === ke) return;
    const k = [...data.kolom];
    k.splice(ke, 0, ...k.splice(dari, 1));
    simpanUrutan(k);
  }
  async function simpanBeku(beku: number) {
    setData((d) => d && { ...d, beku });
    const g = await kirim("PUT", { beku });
    if (g) { setPesan({ teks: g, buruk: true }); muat(); }
  }
  const tampil = data?.kolom.filter((k) => k.tampil) ?? [];
  async function alihTampil(k: KolomRpk) {
    setData((d) => d && { ...d, kolom: d.kolom.map((x) => x.kode === k.kode ? { ...x, tampil: !x.tampil } : x) });
    const g = await kirim("POST", { ...k, tampil: !k.tampil });
    if (g) { setPesan({ teks: g, buruk: true }); muat(); }
  }
  async function simpan(d: Draf) {
    const g = await kirim("POST", d);
    if (!g) { setDraf(null); setPesan({ teks: `Kolom ${d.label.trim()} tersimpan.` }); await muat(); }
    return g;
  }
  async function hapus(d: Draf) {
    const g = await kirim("DELETE", undefined, `?kode=${encodeURIComponent(d.kode)}`);
    if (!g) { setDraf(null); setPesan({ teks: `Kolom ${d.label} dihapus.` }); await muat(); }
    return g;
  }

  return (
    <>
      <JudulHalaman eyebrow="Setting" judul="CRUD Kolom RPK"
        aksi={tab === "kolom" && data ? (
          <>
            <button className="btn ghost" onClick={() => setDraf(BARU.loc)}><Ikon nama="database" ukuran={16} /> Tambah LOC</button>
            <button className="btn ghost" onClick={() => setDraf(BARU.isian)}><Ikon nama="pencil" ukuran={16} /> Tambah isian</button>
            <button className="btn" onClick={() => setDraf(BARU.rumus)}><Ikon nama="formula" ukuran={16} /> Tambah rumus</button>
          </>
        ) : undefined} />

      {pesan && (
        <div className={"alert-box ka-pesan " + (pesan.buruk ? "bad" : "good")} role="status">
          <span className="alert-ikon">{pesan.buruk ? "!" : "✓"}</span><span>{pesan.teks}</span>
          <button className="alert-tutup" onClick={() => setPesan(null)} aria-label="Tutup pesan">×</button>
        </div>
      )}

      <div className="rpk-segmen rk-tab" role="group" aria-label="Bagian pengaturan">
        <button aria-pressed={tab === "kolom"} onClick={() => setTab("kolom")}>Kolom {data && <span className="num">{data.kolom.length}</span>}</button>
        <button aria-pressed={tab === "kontrak"} onClick={() => setTab("kontrak")}>Kontrak yang muncul {data && <span className="num">{data.hitung.kontrak.toLocaleString("id-ID")}</span>}</button>
        <button aria-pressed={tab === "nasional"} onClick={() => setTab("nasional")}>Akses nasional {data && <span className="num">{data.nasional.length}</span>}</button>
      </div>

      {!data ? (!pesan && <div className="card empty">Memuat…</div>) : tab === "kontrak" ? (
        <DaftarRpk kelompok={data.kelompok} jabatan={data.jabatan} loc={data.loc} onUbah={muat}
          onHapus={async (id) => { const g = await kirim("DELETE", undefined, `?kelompok=${id}`); if (!g) await muat(); return g; }} />
      ) : tab === "nasional" ? (
        <AksesNasional daftar={data.nasional} onUbah={async (nik, hapus) => { const g = await kirim("PUT", { nasional: { nik, hapus } }); if (!g) await muat(); return g; }} />
      ) : (
        <section className="card rpk-atur">
          <div className="rpk-beku">
            <span>Bekukan kolom sampai</span>
            <Pilih cari={false} nilai={String(Math.min(data.beku, tampil.length))} onPilih={(v) => simpanBeku(Number(v))}
                   opsi={[{ nilai: "0", label: "Tidak dibekukan" }, ...tampil.slice(0, 10).map((k, i) => ({ nilai: String(i + 1), label: `Kolom ${i + 1}: ${k.label}` }))]} />
          </div>
          <div className="tabel-scroll">
            <table className="pa-tabel">
              <thead><tr><th>Urutan</th><th>Kolom</th><th>Asal</th><th>Tipe</th><th>Isi</th><th>Tampil</th><th className="r">Aksi</th></tr></thead>
              <tbody>
                {data.kolom.map((k, i) => {
                  const kunci = k.kode === KUNCI_RPK;
                  return (
                    <tr key={k.kode} className={(k.tampil ? "" : "mati") + (seret === k.kode ? " diseret" : "")} draggable={!kunci}
                        onDragStart={(e) => { setSeret(k.kode); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setSeret(null)}
                        onDragOver={(e) => { if (seret && !kunci) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (seret) geser(seret, i); setSeret(null); }}>
                      <td><div className="rpk-geser">
                        <button disabled={i <= 1} aria-label={`Naikkan ${k.label}`} onClick={() => geser(k.kode, i - 1)}>↑</button>
                        <button disabled={kunci || i === data.kolom.length - 1} aria-label={`Turunkan ${k.label}`} onClick={() => geser(k.kode, i + 1)}>↓</button>
                      </div></td>
                      <td><b className="rpk-nama">{k.label}</b>{tampil.indexOf(k) >= 0 && tampil.indexOf(k) < data.beku && <span className="rpk-diam">Beku</span>}{k.wajib && <span className="rpk-wajib">Wajib</span>}</td>
                      <td><span className={"rpk-asal " + k.asal}>{NAMA_ASAL[k.asal]}</span></td>
                      <td>{NAMA_TIPE[k.tipe]}</td>
                      <td className={"rpk-isi" + (k.asal === "isian" ? "" : " num")} title={ringkas(k)}>{ringkas(k)}</td>
                      <td><button className="rpk-saklar" role="switch" aria-checked={k.tampil} disabled={kunci} aria-label={`Tampilkan ${k.label}`} onClick={() => alihTampil(k)}><i /></button></td>
                      <td className="r"><button className="btn ghost sm" onClick={() => setDraf({ ...k, baru: false })}>Ubah</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {draf && data && (
        <FormKolom key={draf.kode || draf.asal} awal={draf} kolom={data.kolom} loc={data.loc} contoh={data.contoh} terisi={data.terisi[draf.kode] ?? 0}
                   onSimpan={simpan} onHapus={hapus} onTutup={() => setDraf(null)} />
      )}
    </>
  );
}
