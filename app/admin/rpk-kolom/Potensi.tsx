"use client";

import { useCallback, useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import Pilih from "@/components/Pilih";
import { waktu } from "@/lib/format";
import { tampilTanggal, type KolomPotensi, type PotensiRpk } from "@/lib/rpk";
import Syarat, { inti, NilaiBanyak, TambahSyarat } from "./Syarat";

type Hitung = { kontrak: number; cabang: number; tanpaTanggal: number };
type Satu = { id: number; nama: string; potensi: PotensiRpk; hitung: Hitung | null; galat: string | null };
type Data = { kolom: KolomPotensi[]; kelompok: Satu[]; terakhir: { posisi: string; pada: string } | null; kunci: boolean; kirim: boolean };
const nf = (n: number | undefined) => n === undefined ? "–" : n.toLocaleString("id-ID");
const sidik = (p: PotensiRpk) => JSON.stringify([p.tanggal, p.kelompok, p.nilai, inti(p.aturan)]);

/** Aturan potensi tiap RPK dan alamat pengambilannya untuk sistem luar. */
export default function Potensi() {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [pilih, setPilih] = useState<number | null>(null);
  const muat = useCallback(async () => {
    setGalat(null);
    const r = await fetch("/api/admin/rpk-potensi", { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok && j) setData(j); else setGalat(j?.error ?? "Gagal memuat. Periksa koneksi lalu coba lagi.");
  }, []);
  useEffect(() => { muat(); }, [muat]);

  if (!data) return galat
    ? <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span><button className="btn ghost sm" onClick={muat}>Coba lagi</button></div>
    : <div className="card empty">Memuat…</div>;
  const kini = pilih ?? data.kelompok[0]?.id;
  return (
    <>
      <div className="rpk-kelompok">
        <div className="rpk-segmen" role="group" aria-label="RPK">
          {data.kelompok.map((k) => <button key={k.id} aria-pressed={kini === k.id} onClick={() => setPilih(k.id)}>{k.nama} <span className="num">{nf(k.hitung?.kontrak)}</span></button>)}
        </div>
      </div>
      {/* Semua tetap terpasang supaya perubahan yang belum disimpan tidak hilang saat berpindah. */}
      {data.kelompok.map((k) => (
        <div key={k.id} hidden={kini !== k.id}>
          <Aturan awal={k} kolom={data.kolom} onTersimpan={(potensi, hitung) => setData((d) => d && { ...d, kelompok: d.kelompok.map((x) => x.id === k.id ? { ...x, potensi, hitung, galat: null } : x) })} />
        </div>
      ))}
      <Integrasi data={data} />
    </>
  );
}

function Aturan({ awal, kolom, onTersimpan }: { awal: Satu; kolom: KolomPotensi[]; onTersimpan: (p: PotensiRpk, h: Hitung) => void }) {
  const [p, setP] = useState(awal.potensi);
  const [hitung, setHitung] = useState(awal.hitung);
  const [galat, setGalat] = useState(awal.galat);
  const [sibuk, setSibuk] = useState(false);
  const [ok, setOk] = useState(false);
  const berubah = sidik(p) !== sidik(awal.potensi);
  const label = (k: string) => kolom.find((x) => x.kolom === k)?.label ?? k;
  const tanggal = kolom.filter((k) => k.asal === "isian" && k.jenis === "tanggal");
  const ubah = (x: Partial<PotensiRpk>) => { setOk(false); setP((y) => ({ ...y, ...x })); };

  const kirim = async (uji: boolean) => {
    const r = await fetch("/api/admin/rpk-potensi", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: awal.id, potensi: p, uji }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    return r?.ok ? { j } : { galat: (j?.error ?? "Koneksi terputus. Coba lagi.") as string };
  };
  // Jumlahnya ikut berubah selama aturan disusun, sebelum disimpan.
  useEffect(() => {
    if (!berubah) { setHitung(awal.hitung); setGalat(awal.galat); return; }
    let hidup = true;
    const t = setTimeout(async () => {
      const x = await kirim(true);
      if (!hidup) return;
      if (x.galat) setGalat(x.galat); else { setGalat(null); setHitung(x.j.hitung); }
    }, 500);
    return () => { hidup = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  async function simpan() {
    setSibuk(true);
    const x = await kirim(false);
    setSibuk(false);
    if (x.galat) { setGalat(x.galat); return; }
    setGalat(null); setOk(true); setP(x.j.potensi); setHitung(x.j.hitung); onTersimpan(x.j.potensi, x.j.hitung);
  }

  return (
    <section className="card rpk-aturan">
      <div className="rpk-angka" role="status">
        <div><b className="num">{nf(hitung?.kontrak)}</b><span>kontrak masuk potensi</span></div>
        <div><b className="num">{nf(hitung?.cabang)}</b><span>cabang</span></div>
        <div><b className="num">{nf(hitung?.tanpaTanggal)}</b><span>lolos syarat, belum bertanggal</span></div>
      </div>
      <Syarat aturan={p.aturan} kolom={kolom} kosong="Tanpa syarat, semua kontrak bertanggal dihitung." onUbah={(aturan) => ubah({ aturan })} />
      <TambahSyarat aturan={p.aturan} onUbah={(aturan) => ubah({ aturan })} />
      <div className="rpk-susun">
        <span>Tanggal</span>
        <div className="rpk-s-nilai"><Pilih cari={false} opsi={tanggal.map((k) => ({ nilai: k.kolom, label: k.label }))} nilai={p.tanggal} placeholder="Pilih kolom tanggal" onPilih={(v) => ubah({ tanggal: v })} /></div>
        <span>Kelompok</span>
        <div className="rpk-s-nilai"><span className="rpk-tetap">Cabang</span><span className="rpk-tetap">RPK</span>
          <NilaiBanyak nilai={p.kelompok} pilihan={kolom.filter((k) => k.kelompok).map((k) => k.kolom)} label={label} maks={5} kosong="Tambah" onUbah={(kelompok) => ubah({ kelompok })} /></div>
        <span>Nilai</span>
        <div className="rpk-s-nilai"><span className="rpk-tetap">Jumlah kontrak</span>
          <NilaiBanyak nilai={p.nilai} pilihan={kolom.filter((k) => k.jenis === "angka").map((k) => k.kolom)} label={label} maks={5} kosong="Tambah" onUbah={(nilai) => ubah({ nilai })} /></div>
      </div>
      {galat && <div className="alert-box warn" role="alert"><span className="alert-ikon">!</span><span>{galat}</span></div>}
      <div className="rpk-aksi">
        <span role="status">{ok && !berubah && "Tersimpan"}</span>
        {berubah && <button type="button" className="btn ghost" onClick={() => setP(awal.potensi)}>Batal</button>}
        <button type="button" className="btn" disabled={!berubah || sibuk || !!galat} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
      </div>
    </section>
  );
}

function Integrasi({ data }: { data: Data }) {
  const [salin, setSalin] = useState(false);
  const [asal, setAsal] = useState("");
  useEffect(() => setAsal(window.location.origin), []);
  const alamat = `${asal}/api/eksternal/potensi`;
  return (
    <section className="card rpk-sambung">
      <h2>Sistem luar</h2>
      <dl>
        <dt>Alamat API</dt>
        <dd><code>{alamat}</code><button type="button" className="icobtn-t" aria-label="Salin alamat API" title="Salin" onClick={() => navigator.clipboard.writeText(alamat).then(() => { setSalin(true); setTimeout(() => setSalin(false), 2000); }).catch(() => {})}><Ikon nama={salin ? "check" : "copy"} ukuran={16} /></button><span className="rpk-sr" role="status">{salin && "Alamat tersalin"}</span></dd>
        <dt>API key</dt><dd>{data.kunci ? "Terpasang" : "Belum diset (POTENSI_API_KEY)"}</dd>
        <dt>Simpanan harian</dt><dd>{data.terakhir ? `${tampilTanggal(data.terakhir.posisi)}, disimpan ${waktu(data.terakhir.pada)}` : "Belum ada"}</dd>
        <dt>Kirim otomatis</dt><dd>{data.kirim ? "Aktif" : "Tidak aktif"}</dd>
      </dl>
    </section>
  );
}
