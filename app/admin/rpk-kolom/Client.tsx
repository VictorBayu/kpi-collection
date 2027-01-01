"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import { KUNCI_RPK, NAMA_ASAL, NAMA_TIPE, terapkanTata, type KolomLoc, type KolomRpk, type TataKolom } from "@/lib/rpk";
import FormKolom, { type Contoh, type Draf } from "./FormKolom";
import AksesNasional, { type PenggunaNasional } from "./AksesNasional";
import Pilih from "@/components/Pilih";
import type { Hitung } from "./AturanKontrak";
import Potensi from "./Potensi";
import Riwayat from "./Riwayat";
import Tampilan from "./Tampilan";
import type { SetelanTampilan } from "@/lib/rpk-penanda";
import DaftarRpk, { type KelompokHitung } from "./DaftarRpk";

type Data = { kolom: KolomRpk[]; kelompok: KelompokHitung[]; jabatan: string[]; nasional: PenggunaNasional[]; loc: KolomLoc[]; contoh: Contoh[]; terisi: Record<string, number>; hitung: Hitung; tampilan: SetelanTampilan };

/** Ringkasan isi kolom untuk tabel. */
function ringkas(k: KolomRpk) {
  if (k.asal === "rumus") return k.rumus ?? "";
  if (k.tipe === "pilihan") return (k.opsi.label ? `${new Set(k.opsi.label.filter(Boolean)).size} label: ` : "") + (k.opsi.daftar ?? []).join(", ");
  if (k.tipe === "daftar_tanggal") return `${k.opsi.mulai === "hari_ini" ? "Hari ini" : "Tanggal 1"} s.d. ${k.opsi.sampai === "akhir_depan" ? "akhir bulan depan" : "akhir bulan berjalan"}`;
  return k.asal === "loc" ? k.kode : "";
}

const BARU: Record<KolomRpk["asal"], Omit<Draf, "rpk">> = {
  loc: { baru: true, kode: "", label: "", asal: "loc", tipe: "teks", opsi: {}, rumus: null, lebar: 150 },
  isian: { baru: true, kode: "", label: "", asal: "isian", tipe: "pilihan", opsi: {}, rumus: null, lebar: 150 },
  rumus: { baru: true, kode: "", label: "", asal: "rumus", tipe: "teks", opsi: {}, rumus: "", lebar: 150 },
};

export default function Client() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<"kolom" | "kontrak" | "potensi" | "riwayat" | "tampilan" | "nasional">("kolom");
  const [rpkPilih, setRpkPilih] = useState<number | null>(null);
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

  // RPK yang susunannya sedang diatur. Definisi kolomnya sendiri dipakai bersama.
  const rpk = data?.kelompok.find((k) => k.id === rpkPilih) ?? data?.kelompok[0];
  const tata = rpk?.tata ?? { beku: 0, kolom: [] };
  const kolom = data ? terapkanTata(data.kolom, tata) : [];
  const tampil = kolom.filter((k) => k.tampil);

  // Dikirim bergiliran: dua perubahan cepat tidak boleh sampai terbalik.
  const giliran = useRef<Promise<unknown>>(Promise.resolve());
  function simpanTata(baru: TataKolom) {
    const id = rpk!.id;
    setData((d) => d && { ...d, kelompok: d.kelompok.map((k) => k.id === id ? { ...k, tata: baru } : k) });
    giliran.current = giliran.current.then(async () => {
      const g = await kirim("PUT", { tata: { id, ...baru } });
      if (g) { setPesan({ teks: g, buruk: true }); await muat(); }
    });
  }
  const letak = (k: KolomRpk[]) => k.map((x) => ({ kode: x.kode, tampil: x.tampil, wajib: x.wajib }));
  function geser(kode: string, ke: number) {
    const dari = kolom.findIndex((k) => k.kode === kode);
    // Agreement No selalu pertama karena dibekukan di kiri lembar.
    if (dari < 1 || ke < 1 || ke >= kolom.length || dari === ke) return;
    const k = [...kolom];
    k.splice(ke, 0, ...k.splice(dari, 1));
    simpanTata({ ...tata, kolom: letak(k) });
  }
  const alihTampil = (kode: string) => simpanTata({ ...tata, kolom: letak(kolom).map((k) => k.kode === kode ? { ...k, tampil: !k.tampil } : k) });
  const bukaDraf = (d: Omit<Draf, "rpk">) => setDraf({ ...d, rpk: data!.kelompok.map((g) => {
    const x = d.baru ? { tampil: g.id === rpk!.id, wajib: d.asal === "isian" && g.id === rpk!.id } : g.tata!.kolom.find((t) => t.kode === d.kode);
    return { id: g.id, nama: g.nama, tampil: !!x?.tampil, wajib: !!x?.wajib };
  }) });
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
            <button className="btn ghost" onClick={() => bukaDraf(BARU.loc)}><Ikon nama="database" ukuran={16} /> Tambah LOC</button>
            <button className="btn ghost" onClick={() => bukaDraf(BARU.isian)}><Ikon nama="pencil" ukuran={16} /> Tambah isian</button>
            <button className="btn" onClick={() => bukaDraf(BARU.rumus)}><Ikon nama="formula" ukuran={16} /> Tambah rumus</button>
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
        <button aria-pressed={tab === "potensi"} onClick={() => setTab("potensi")}>Potensi</button>
        <button aria-pressed={tab === "riwayat"} onClick={() => setTab("riwayat")}>Riwayat</button>
        <button aria-pressed={tab === "tampilan"} onClick={() => setTab("tampilan")}>Tampilan &amp; penanda</button>
        <button aria-pressed={tab === "nasional"} onClick={() => setTab("nasional")}>Akses nasional {data && <span className="num">{data.nasional.length}</span>}</button>
      </div>

      {!data ? (!pesan && <div className="card empty">Memuat…</div>) : tab === "kontrak" ? (
        <DaftarRpk kelompok={data.kelompok} jabatan={data.jabatan} loc={data.loc} onUbah={muat}
          onHapus={async (id) => { const g = await kirim("DELETE", undefined, `?kelompok=${id}`); if (!g) await muat(); return g; }} />
      ) : tab === "potensi" ? (
        <Potensi />
      ) : tab === "riwayat" ? (
        <Riwayat kolom={data.kolom} loc={data.loc} />
      ) : tab === "tampilan" ? (
        <Tampilan awal={data.tampilan} onSimpan={async (t) => { const g = await kirim("PUT", { tampilan: t }); if (!g) setData((d) => d && { ...d, tampilan: { ...t, warnaRumus: t.warnaRumus.toUpperCase() } }); return g; }} />
      ) : tab === "nasional" ? (
        <AksesNasional daftar={data.nasional} onUbah={async (nik, hapus) => { const g = await kirim("PUT", { nasional: { nik, hapus } }); if (!g) await muat(); return g; }} />
      ) : (
        <>
        <div className="rpk-kelompok">
          <div className="rpk-segmen" role="group" aria-label="RPK">
            {data.kelompok.map((g) => <button key={g.id} aria-pressed={g.id === rpk!.id} onClick={() => setRpkPilih(g.id)}>{g.nama} <span className="num">{terapkanTata(data.kolom, g.tata).filter((k) => k.tampil).length}</span></button>)}
          </div>
        </div>
        <section className="card rpk-atur">
          <div className="rpk-beku">
            <span>Bekukan kolom sampai</span>
            <Pilih cari={false} nilai={String(Math.min(tata.beku, tampil.length))} onPilih={(v) => simpanTata({ ...tata, beku: Number(v) })}
                   opsi={[{ nilai: "0", label: "Tidak dibekukan" }, ...tampil.slice(0, 10).map((k, i) => ({ nilai: String(i + 1), label: `Kolom ${i + 1}: ${k.label}` }))]} />
          </div>
          <div className="tabel-scroll">
            <table className="pa-tabel">
              <thead><tr><th>Urutan</th><th>Kolom</th><th>Asal</th><th>Tipe</th><th>Isi</th><th>Tampil</th><th className="r">Aksi</th></tr></thead>
              <tbody>
                {kolom.map((k, i) => {
                  const kunci = k.kode === KUNCI_RPK;
                  return (
                    <tr key={k.kode} className={(k.tampil ? "" : "mati") + (seret === k.kode ? " diseret" : "")} draggable={!kunci}
                        onDragStart={(e) => { setSeret(k.kode); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setSeret(null)}
                        onDragOver={(e) => { if (seret && !kunci) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (seret) geser(seret, i); setSeret(null); }}>
                      <td><div className="rpk-geser">
                        <button disabled={i <= 1} aria-label={`Naikkan ${k.label}`} onClick={() => geser(k.kode, i - 1)}>↑</button>
                        <button disabled={kunci || i === kolom.length - 1} aria-label={`Turunkan ${k.label}`} onClick={() => geser(k.kode, i + 1)}>↓</button>
                      </div></td>
                      <td><b className="rpk-nama">{k.label}</b>{tampil.indexOf(k) >= 0 && tampil.indexOf(k) < tata.beku && <span className="rpk-diam">Beku</span>}{k.wajib && <span className="rpk-wajib">Wajib</span>}</td>
                      <td><span className={"rpk-asal " + k.asal}>{NAMA_ASAL[k.asal]}</span></td>
                      <td>{NAMA_TIPE[k.tipe]}</td>
                      <td className={"rpk-isi" + (k.asal === "isian" ? "" : " num")} title={ringkas(k)}>{ringkas(k)}</td>
                      <td><button className="rpk-saklar" role="switch" aria-checked={k.tampil} disabled={kunci} aria-label={`Tampilkan ${k.label}`} onClick={() => alihTampil(k.kode)}><i /></button></td>
                      <td className="r"><button className="btn ghost sm" onClick={() => bukaDraf({ ...k, baru: false })}>Ubah</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        </>
      )}

      {draf && data && (
        <FormKolom key={draf.kode || draf.asal} awal={draf} kolom={data.kolom} loc={data.loc} contoh={data.contoh} terisi={data.terisi[draf.kode] ?? 0}
                   onSimpan={simpan} onHapus={hapus} onTutup={() => setDraf(null)} />
      )}
    </>
  );
}
