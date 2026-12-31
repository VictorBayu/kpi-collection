"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Ikon from "@/components/Ikon";
import KotakCari from "@/components/KotakCari";
import Pilih from "@/components/Pilih";
import { waktu } from "@/lib/format";
import { gabungPotensi, hariIniJakarta, pivotPotensi, tampilTanggal, type HasilPotensi } from "@/lib/rpk";
import { alirkanExcel, namaBerkas, TIPE_XLSX, type KolomExcel } from "@/lib/excel-rpk";
import Unduh from "./Unduh";

type Data = { posisi: string | null; periode: string; pada: string; hasil: HasilPotensi[]; daftar: string[] };
const nf = (n: number) => Math.round(n).toLocaleString("id-ID");

/** Potensi per cabang dengan tanggal ke samping. Aturannya diatur di CRUD Kolom RPK. */
export default function PotensiNasional({ segmen }: { segmen: ReactNode }) {
  const [pilih, setPilih] = useState("semua");
  const [posisi, setPosisi] = useState("");
  const [ukuran, setUkuran] = useState("");
  const [cari, setCari] = useState("");
  const [ulang, setUlang] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [muat, setMuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const wadah = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const c = new AbortController();
    setMuat(true); setGalat(null);
    fetch("/api/rpk/nasional", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ potensi: true, posisi: posisi || undefined }), signal: c.signal })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "Gagal memuat potensi."); setData(j); setMuat(false); })
      .catch((e) => { if (!c.signal.aborted) { setGalat(e instanceof TypeError ? "Koneksi terputus. Coba lagi." : e.message); setMuat(false); } });
    return () => c.abort();
  }, [posisi, ulang]);

  useLayoutEffect(() => {
    const ukur = () => { const w = wadah.current; if (w) w.style.height = Math.max(320, window.innerHeight - (w.getBoundingClientRect().top + window.scrollY) - 20) + "px"; };
    ukur();
    const o = new ResizeObserver(ukur);
    if (wadah.current?.previousElementSibling) o.observe(wadah.current.previousElementSibling);
    window.addEventListener("resize", ukur);
    return () => { o.disconnect(); window.removeEventListener("resize", ukur); };
  }, []);

  const gabung = useMemo(() => data ? gabungPotensi(data.hasil) : null, [data]);
  const h = (pilih === "semua" ? gabung : data?.hasil.find((x) => String(x.rpk.id) === pilih)) ?? data?.hasil[0];
  // Nilai diingat menurut kodenya: tiap RPK bisa punya daftar nilai yang berbeda.
  const n = h ? h.nilai.findIndex((x) => x.kode === ukuran) + 1 : 0;
  const tabel = useMemo(() => {
    if (!h || !data) return null;
    const t = pivotPotensi(h, data.periode, n), kata = cari.trim().toLowerCase();
    const baris = kata ? t.baris.filter((b) => b.kunci.some((k) => String(k ?? "").toLowerCase().includes(kata))) : t.baris;
    return { tanggal: t.tanggal, baris, jumlah: t.tanggal.map((_, i) => baris.reduce((a, b) => a + b.isi[i], 0)), total: baris.reduce((a, b) => a + b.total, 0) };
  }, [h, data, n, cari]);
  const bulan = data?.periode.slice(0, 7), hariIni = hariIniJakarta();
  const kepala = (t: string) => t.slice(0, 7) === bulan ? String(+t.slice(8)) : tampilTanggal(t).slice(0, 6);
  const sel = (v: number) => v ? nf(v) : "";

  const excel = () => {
    const tipe = n ? "rupiah" : "angka";
    const kolom: KolomExcel[] = [{ label: "Cabang", lebar: 150, tipe: "teks" }, ...h!.kelompok.map((k): KolomExcel => ({ label: k.label, lebar: 120, tipe: "teks" })),
      ...tabel!.tanggal.map((t): KolomExcel => ({ label: tampilTanggal(t).slice(0, 6), lebar: n ? 100 : 64, tipe })), { label: "Total", lebar: 110, tipe }];
    return new Response(alirkanExcel({ nama: `Potensi ${h!.rpk.nama}`, kolom, beku: 1 + h!.kelompok.length, isi: [tabel!.baris.map((b) => [...b.kunci, ...b.isi.map((v) => v || null), b.total])] }), { headers: { "content-type": TIPE_XLSX } }).blob();
  };

  return (
    <>
      <div className="rpk-atas">
        <div className="rpk-alat">
          {segmen}
          {data && data.hasil.length > 1 && (
            <div className="rpk-segmen" role="group" aria-label="RPK">
              {gabung && <button aria-pressed={h === gabung} onClick={() => setPilih("semua")}>Semua</button>}
              {data.hasil.map((x) => <button key={x.rpk.id} aria-pressed={x === h} onClick={() => setPilih(String(x.rpk.id))}>{x.rpk.nama}</button>)}
            </div>
          )}
          {h && h.nilai.length > 0 && <div className="rpk-ukuran"><Pilih cari={false} nilai={n ? ukuran : "kontrak"} onPilih={(v) => setUkuran(v === "kontrak" ? "" : v)} opsi={[{ nilai: "kontrak", label: "Jumlah kontrak" }, ...h.nilai.map((x) => ({ nilai: x.kode, label: x.label }))]} /></div>}
          {data && data.daftar.length > 0 && <div className="rpk-ukuran"><Pilih nilai={posisi || "kini"} onPilih={(v) => setPosisi(v === "kini" ? "" : v)} opsi={[{ nilai: "kini", label: "Posisi saat ini" }, ...data.daftar.map((t) => ({ nilai: t, label: `Posisi ${tampilTanggal(t)}` }))]} /></div>}
          <KotakCari nilai={cari} onUbah={setCari} lebar={200} placeholder="Cari cabang" />
          <button className="icobtn-t rpk-ulang" aria-label="Muat ulang data" title={data ? `Dihitung ${waktu(data.pada)}` : "Muat ulang data"} onClick={() => setUlang((x) => x + 1)}><Ikon nama="refresh" ukuran={17} /></button>
          <Unduh jumlah={muat ? 0 : tabel?.baris.length ?? 0} satuan="baris" nama={namaBerkas("Potensi RPK", h?.rpk.nama, n ? h!.nilai[n - 1].label : null, data?.posisi ?? bulan)} buat={excel} onGalat={setGalat} />
        </div>
        {galat && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span><button className="btn ghost sm" onClick={() => setUlang((x) => x + 1)}>Coba lagi</button></div>}
      </div>
      <div className={"rpk-lembar rpk-ringkas rpk-potensi" + (muat && data ? " muat" : "")} ref={wadah} tabIndex={0} aria-label="Potensi per cabang dan tanggal" aria-busy={muat}>
        {h && tabel && tabel.baris.length > 0 && (
          <table>
            <thead><tr><th scope="col">Cabang</th>{h.kelompok.map((k) => <th scope="col" key={k.kode}>{k.label}</th>)}
              {tabel.tanggal.map((t) => <th scope="col" key={t} className={"r" + (t === hariIni ? " kini" : "")} title={tampilTanggal(t)}>{kepala(t)}</th>)}<th scope="col" className="r total">Total</th></tr></thead>
            <tbody>{tabel.baris.map((b, i) => (
              <tr key={i}><th scope="row">{b.kunci[0]}</th>{b.kunci.slice(1).map((k, c) => <td key={c}>{k ?? "(kosong)"}</td>)}
                {b.isi.map((v, c) => <td key={c} className="r num">{sel(v)}</td>)}<td className="r num total">{nf(b.total)}</td></tr>
            ))}</tbody>
            <tfoot><tr><th scope="row">Total</th>{h.kelompok.map((k) => <td key={k.kode} />)}{tabel.jumlah.map((v, c) => <td key={c} className="r num">{sel(v)}</td>)}<td className="r num total">{nf(tabel.total)}</td></tr></tfoot>
          </table>
        )}
        {!data && !galat && <div className="rpk-kosong">Memuat…</div>}
        {tabel && !tabel.baris.length && <div className="rpk-kosong"><b>{cari ? "Tidak ada cabang yang cocok" : "Belum ada kontrak yang masuk potensi"}</b></div>}
      </div>
    </>
  );
}
