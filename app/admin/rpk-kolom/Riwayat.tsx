"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import Pilih from "@/components/Pilih";
import { tampilTanggal, type KolomLoc, type KolomRpk, type SetelanRiwayat } from "@/lib/rpk";
import { NilaiBanyak } from "./Syarat";

type Data = { riwayat: SetelanRiwayat; ukuran: { baris: number; awal: string | null; ukuran: number } };
const LAMA = [3, 6, 12, 24];
/** Selalu ada di tiap catatan, jadi ditampilkan tetapi tidak bisa dilepas. */
const TETAP = ["Cabang", "RPK", "Tanggal", "Diubah oleh", "Diubah pada", "Jumlah Update"];
const Terkunci = ({ nama }: { nama: string }) => <span className="rpk-tetap" title="Selalu disimpan"><Ikon nama="lock" ukuran={13} />{nama}</span>;
const mb = (n: number) => (n / 1048576).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " MB";
const sidik = (s: SetelanRiwayat) => JSON.stringify([[...s.tanpa].sort(), s.loc, s.bulan]);

/** Kolom yang riwayat hariannya disimpan, dan berapa lama. */
export default function Riwayat({ kolom, loc }: { kolom: KolomRpk[]; loc: KolomLoc[] }) {
  const [data, setData] = useState<Data | null>(null);
  const [s, setS] = useState<SetelanRiwayat | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [ok, setOk] = useState(false);
  const muat = useCallback(async () => {
    setGalat(null);
    const r = await fetch("/api/admin/rpk-kolom?riwayat=1", { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok && j) { setData(j); setS(j.riwayat); } else setGalat(j?.error ?? "Gagal memuat. Periksa koneksi lalu coba lagi.");
  }, []);
  useEffect(() => { muat(); }, [muat]);

  const peringatan = galat && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span>{!data && <button className="btn ghost sm" onClick={muat}>Coba lagi</button>}</div>;
  if (!data || !s) return peringatan || <div className="card empty">Memuat…</div>;
  const bagian = ([["isian", "Isian cabang"], ["rumus", "Kolom rumus"]] as const)
    .map(([asal, judul]) => [judul, kolom.filter((k) => k.asal === asal)] as const).filter(([, isi]) => isi.length);
  const berubah = sidik(s) !== sidik(data.riwayat);
  const label = (k: string) => kolom.find((x) => x.kode === k)?.label ?? loc.find((x) => x.kolom === k)?.label ?? k;
  const ubah = (x: Partial<SetelanRiwayat>) => { setOk(false); setGalat(null); setS({ ...s, ...x }); };
  async function simpan() {
    setSibuk(true);
    const r = await fetch("/api/admin/rpk-kolom", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ riwayat: s }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setSibuk(false);
    if (!r?.ok || !j) { setGalat(j?.error ?? "Gagal menyimpan. Periksa koneksi lalu coba lagi."); return; }
    setData((d) => d && { ...d, riwayat: j.riwayat }); setS(j.riwayat); setOk(true);
  }

  return (
    <section className="card rpk-aturan rpk-riwayat">
      <div className="rpk-angka">
        <div><b className="num">{data.ukuran.baris.toLocaleString("id-ID")}</b><span>catatan harian</span></div>
        <div><b className="num">{mb(data.ukuran.ukuran)}</b><span>ruang database</span></div>
        <div><b>{data.ukuran.awal ? tampilTanggal(data.ukuran.awal) : "–"}</b><span>catatan pertama</span></div>
      </div>
      {bagian.map(([judul, isi]) => (
        <Fragment key={judul}>
          <h2>{judul}</h2>
          <ul>
            {isi.map((k) => {
              const nyala = !s.tanpa.includes(k.kode);
              return (
                <li key={k.kode}><span>{k.label}</span>
                  <button type="button" className="rpk-saklar" role="switch" aria-checked={nyala} aria-label={`Simpan riwayat ${k.label}`}
                          onClick={() => ubah({ tanpa: nyala ? [...s.tanpa, k.kode] : s.tanpa.filter((x) => x !== k.kode) })}><i /></button></li>
              );
            })}
          </ul>
        </Fragment>
      ))}
      <h2>Kolom LOC yang ikut disimpan</h2>
      <div className="rpk-s-nilai">
        <Terkunci nama={label("agreement_no")} />
        <NilaiBanyak nilai={s.loc} pilihan={loc.filter((k) => k.kolom !== "agreement_no").map((k) => k.kolom)} label={label} maks={20} kosong="Tambah kolom" onUbah={(x) => ubah({ loc: x })} />
      </div>
      <h2>Selalu disimpan</h2>
      <div className="rpk-s-nilai">{TETAP.map((n) => <Terkunci key={n} nama={n} />)}</div>
      <h2>Lama disimpan</h2>
      <div className="rpk-lama"><Pilih cari={false} nilai={String(s.bulan)} opsi={LAMA.map((n) => ({ nilai: String(n), label: `${n} bulan` }))} onPilih={(v) => ubah({ bulan: Number(v) })} /></div>
      {s.bulan < data.riwayat.bulan && <div className="alert-box warn" role="status"><span className="alert-ikon">!</span><span>Catatan yang lebih lama dari {s.bulan} bulan akan dihapus permanen pada perawatan harian berikutnya.</span></div>}
      {peringatan}
      <div className="rpk-aksi">
        <span role="status">{ok && !berubah && "Tersimpan"}</span>
        {berubah && <button type="button" className="btn ghost" onClick={() => ubah(data.riwayat)}>Batal</button>}
        <button type="button" className="btn" disabled={!berubah || sibuk} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
      </div>
    </section>
  );
}
