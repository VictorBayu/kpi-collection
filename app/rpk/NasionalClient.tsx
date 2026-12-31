"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulMenu from "@/components/JudulMenu";
import KotakCari from "@/components/KotakCari";
import Pager from "@/components/Pager";
import { namaPeriode, waktu } from "@/lib/format";
import { berangka, hariIniJakarta, kolomBeku, tampilSel, tampilTanggal, type KolomRpk, type Sel } from "@/lib/rpk";
import type { BarisNasional, SaringNasional, StatusNasional } from "@/lib/rpk-nasional";
import { alirkanExcel, namaBerkas, TIPE_XLSX, type KolomExcel } from "@/lib/excel-rpk";
import AlihTampilan from "./AlihTampilan";
import RiwayatKontrak from "./RiwayatKontrak";
import PilihRpk, { type RpkRingkas } from "./PilihRpk";
import PotensiNasional from "./PotensiNasional";
import Unduh from "./Unduh";
import SaringKolom, { type Saring } from "./SaringKolom";

const LEBAR_NO = 60, PER_HAL = 100;
type Data = { kolom: KolomRpk[]; beku: number; periode: string; posisi: string | null; simpanan: string[]; hal: number; total: number; baris: BarisNasional[] };
type Cabang = { cabang: string; area: string; kontrak: number; terisi: number; lengkap: number; terakhir: string | null };
type Panel = { kode: string; kotak: DOMRect; isi: { v: Sel; t: string; n: number }[] | null; bebas: boolean };
const nf = (n: number) => n.toLocaleString("id-ID");
const STATUS: [StatusNasional, string][] = [["terisi", "Sudah diisi"], ["lengkap", "Lengkap"], ["belum", "Belum lengkap"], ["semua", "Semua kontrak"]];

const KOLOM_PROGRES: KolomExcel[] = [
  { label: "Cabang", lebar: 150, tipe: "teks" }, { label: "Area", lebar: 180, tipe: "teks" }, { label: "Kontrak", lebar: 80, tipe: "angka" },
  { label: "Sudah Diisi", lebar: 90, tipe: "angka" }, { label: "Lengkap", lebar: 80, tipe: "angka" }, { label: "Progres Lengkap", lebar: 90, tipe: "persen" },
  { label: "Isian Terakhir", lebar: 130, tipe: "waktu" },
];

async function minta(badan: unknown, signal?: AbortSignal) {
  const r = await fetch("/api/rpk/nasional", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(badan), signal });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Gagal memuat data.");
  return j;
}

/** Gabungan rencana semua cabang untuk Head Office. Hanya baca. */
export default function NasionalClient({ labelCabang, kelompok }: { labelCabang: string; kelompok: RpkRingkas[] }) {
  const [bagian, setBagian] = useState<"kontrak" | "cabang" | "potensi">("kontrak");
  const [rpk, setRpk] = useState("");
  const [status, setStatus] = useState<StatusNasional>("terisi");
  const [posisi, setPosisi] = useState("");
  const [awal, setAwal] = useState<string | null>(null);
  const [lihat, setLihat] = useState<string | null>(null);
  const [ketik, setKetik] = useState("");
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState<Record<string, Saring>>({});
  const [urut, setUrut] = useState<{ kode: string; turun: boolean } | null>(null);
  const [hal, setHal] = useState(0);
  const [ulang, setUlang] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [cabang, setCabang] = useState<Cabang[] | null>(null);
  const [muat, setMuat] = useState(true);
  const [galat, setGalat] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [lebar, setLebar] = useState(1200);
  const wadah = useRef<HTMLDivElement>(null);
  // Teks tampil → nilai asli di database, supaya filter dikirim dengan nilai aslinya.
  const asli = useRef<Record<string, Map<string, Sel[]>>>({});

  useEffect(() => { const t = setTimeout(() => { setCari(ketik); setHal(0); }, 400); return () => clearTimeout(t); }, [ketik]);

  const permintaan = useCallback(() => ({
    kelompok: rpk, posisi: posisi || undefined, status, cari, urut, hal,
    saring: Object.fromEntries(Object.entries(saring).map(([k, s]): [string, SaringNasional] =>
      [k, { min: s.min, maks: s.maks, teks: s.teks, pilih: s.pilih && [...s.pilih].flatMap((t) => asli.current[k]?.get(t) ?? [t]) }])),
  }), [rpk, posisi, status, cari, urut, hal, saring]);

  useEffect(() => {
    const c = new AbortController();
    setMuat(true); setGalat(null);
    minta(permintaan(), c.signal).then((j) => { setData(j); setMuat(false); wadah.current?.scrollTo({ top: 0 }); })
      .catch((e) => { if (!c.signal.aborted) { setGalat(e.message); setMuat(false); } });
    return () => c.abort();
  }, [permintaan, ulang]);
  useEffect(() => {
    const c = new AbortController();
    setCabang(null);
    minta({ ringkas: true, kelompok: rpk, posisi: posisi || undefined }, c.signal).then((j) => { setCabang(j.cabang); setAwal(j.awal); }).catch(() => {});
    return () => c.abort();
  }, [ulang, rpk, posisi]);

  useLayoutEffect(() => {
    const ukur = () => {
      const w = wadah.current;
      if (!w) return;
      w.style.height = Math.max(320, window.innerHeight - (w.getBoundingClientRect().top + window.scrollY) - (bagian === "kontrak" ? 64 : 20)) + "px";
      setLebar(w.clientWidth);
    };
    ukur();
    const o = new ResizeObserver(ukur);
    if (wadah.current?.previousElementSibling) o.observe(wadah.current.previousElementSibling);
    window.addEventListener("resize", ukur);
    return () => { o.disconnect(); window.removeEventListener("resize", ukur); };
  }, [bagian]);

  async function buka(k: KolomRpk, el: HTMLElement) {
    if (panel?.kode === k.kode) { setPanel(null); return; }
    const kotak = el.getBoundingClientRect();
    setPanel({ kode: k.kode, kotak, isi: null, bebas: false });
    try {
      const j = await minta({ ...permintaan(), nilai: k.kode });
      const isi = (j.isi as { v: Sel; n: number }[]).map((x) => ({ ...x, t: tampilSel(x.v, k.tipe) }));
      const peta = new Map<string, Sel[]>();
      isi.forEach((x) => peta.set(x.t, [...(peta.get(x.t) ?? []), x.v]));
      asli.current[k.kode] = peta;
      setPanel((p) => p?.kode === k.kode ? { ...p, isi, bebas: j.bebas } : p);
    } catch (e: any) { setPanel(null); setGalat(e.message); }
  }
  const ganti = (f: () => void) => { f(); setHal(0); setPanel(null); };
  const lihatCabang = (c: string) => ganti(() => {
    asli.current.n_cabang = new Map([[c, [c]]]);
    setSaring((s) => ({ ...s, n_cabang: { pilih: new Set([c]) } })); setStatus("terisi"); setBagian("kontrak");
  });

  async function excelKontrak() {
    const r = await fetch("/api/rpk/nasional/unduh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(permintaan()) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Gagal menyusun Excel. Coba lagi.");
    return r.blob();
  }
  // Riwayat hanya memuat kontrak yang diisi, jadi jumlah seluruh kontrak pada tanggal lama tidak diketahui.
  const TOTAL = [2, 5];
  const excelProgres = () => new Response(alirkanExcel({ nama: "Progres Cabang", kolom: KOLOM_PROGRES.filter((_, i) => !posisi || !TOTAL.includes(i)), beku: 1,
    isi: [(cabang ?? []).map((c) => [c.cabang, c.area, c.kontrak, c.terisi, c.lengkap, c.kontrak ? c.lengkap / c.kontrak : 0, c.terakhir].filter((_, i) => !posisi || !TOTAL.includes(i)))] }),
    { headers: { "content-type": TIPE_XLSX } }).blob();
  const namaRpk = kelompok.find((k) => k.id === rpk)?.nama;
  const bulan = posisi || data?.periode.slice(0, 7);

  const kolom = data?.kolom ?? [];
  const beku = kolomBeku(kolom, data?.beku ?? 0, lebar);
  const kiri = kolom.map((_, c) => LEBAR_NO + kolom.slice(0, c).reduce((a, k) => a + k.lebar, 0));
  const templat = `${LEBAR_NO}px ${kolom.map((k) => k.lebar + "px").join(" ")}`;
  const lebarTotal = LEBAR_NO + kolom.reduce((a, k) => a + k.lebar, 0);
  const kelas = (c: number) => c < beku ? (c === beku - 1 ? " beku batas" : " beku") : "";
  const tersaring = kolom.filter((k) => saring[k.kode]);
  const jml = (f: (c: Cabang) => number) => (cabang ?? []).reduce((a, c) => a + f(c), 0);
  const total = jml((c) => posisi ? c.terisi : c.kontrak), lengkap = jml((c) => c.lengkap), terisi = jml((c) => c.terisi);
  const aktif = (cabang ?? []).filter((c) => c.terisi).length;

  const segmen = (
    <div className="rpk-segmen" role="group" aria-label="Bagian">
      <button aria-pressed={bagian === "kontrak"} onClick={() => setBagian("kontrak")}>Kontrak</button>
      <button aria-pressed={bagian === "cabang"} onClick={() => { setBagian("cabang"); setPanel(null); }}>Progres cabang</button>
      <button aria-pressed={bagian === "potensi"} onClick={() => { setBagian("potensi"); setPanel(null); }}>Potensi</button>
    </div>
  );

  return (
    <>
      <div className="rpk-atas">
        <div className="rpk-kepala">
          <div>
            <h1><JudulMenu asli="Rencana Penanganan Kontrak" /></h1>
            <p>{data ? namaPeriode(data.periode) : "…"} · Nasional{posisi && <> · posisi {tampilTanggal(posisi)}</>}{cabang && <> · {aktif}{!posisi && ` dari ${cabang.length}`} cabang sudah mengisi</>}</p>
          </div>
          <AlihTampilan kini="nasional" labelCabang={labelCabang} />
          {bagian !== "potensi" && <PilihRpk kelompok={kelompok} nilai={rpk} onPilih={(v) => ganti(() => setRpk(v))} />}
          {bagian !== "potensi" && awal && (
            <div className={"rpk-posisi" + (posisi ? " aktif" : "")}>
              <label><span>Posisi tanggal</span><input type="date" min={awal} max={hariIniJakarta()} value={posisi}
                onChange={(e) => { const v = e.target.value; if (!v || (v >= awal && v <= hariIniJakarta())) ganti(() => { setPosisi(v); if (v && status === "semua") setStatus("terisi"); }); }} /></label>
              {posisi && <button type="button" onClick={() => ganti(() => setPosisi(""))}>Kembali ke saat ini</button>}
            </div>
          )}
          {cabang && bagian !== "potensi" && (
            <div className="rpk-progres" role="img" aria-label={`${lengkap} dari ${total} kontrak lengkap`}>
              <span><b className="num">{nf(lengkap)}</b> dari <span className="num">{nf(total)}</span> lengkap</span>
              <i><i style={{ width: (total ? lengkap / total * 100 : 0) + "%" }} /></i>
            </div>
          )}
        </div>
        {bagian !== "potensi" && <div className="rpk-alat">
          {segmen}
          {bagian === "kontrak" && (
            <>
              <div className="rpk-segmen" role="group" aria-label="Status pengisian">
                {STATUS.filter(([v]) => !posisi || v !== "semua").map(([v, l]) => (
                  <button key={v} aria-pressed={status === v} onClick={() => ganti(() => setStatus(v))}>{l}{cabang && <> <span className="num">{nf(v === "terisi" ? terisi : v === "lengkap" ? lengkap : v === "belum" ? total - lengkap : total)}</span></>}</button>
                ))}
              </div>
              <KotakCari nilai={ketik} onUbah={setKetik} lebar={220} placeholder="Cari di semua kolom" />
              {tersaring.map((k) => (
                <span className="rpk-chip" key={k.kode}>
                  <button onClick={(e) => buka(k, e.currentTarget)}>{k.label}</button>
                  <button aria-label={`Hapus filter ${k.label}`} onClick={() => ganti(() => setSaring(({ [k.kode]: _, ...s }) => s))}>×</button>
                </span>
              ))}
              {(tersaring.length > 0 || ketik) && <button className="rpk-bersih" onClick={() => ganti(() => { setSaring({}); setKetik(""); setCari(""); })}>Hapus filter</button>}
            </>
          )}
          <button className="icobtn-t rpk-ulang" aria-label="Muat ulang data" title="Muat ulang data" onClick={() => setUlang((n) => n + 1)}><Ikon nama="refresh" ukuran={17} /></button>
          {bagian === "kontrak"
            ? <Unduh jumlah={muat ? 0 : data?.total ?? 0} nama={namaBerkas("RPK Nasional", namaRpk, bulan)} buat={excelKontrak} onGalat={setGalat} />
            : <Unduh jumlah={cabang?.length ?? 0} satuan="cabang" nama={namaBerkas("Progres RPK", namaRpk, bulan)} buat={excelProgres} onGalat={setGalat} />}
        </div>}
        {galat && bagian !== "potensi" && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span><button className="btn ghost sm" onClick={() => setUlang((n) => n + 1)}>Coba lagi</button></div>}
      </div>

      {bagian === "potensi" ? <PotensiNasional segmen={segmen} /> : bagian === "cabang" ? (
        <div className="rpk-lembar rpk-ringkas" ref={wadah} key="cabang">
          <table>
            <thead><tr><th>Cabang</th><th>Area</th>{!posisi && <th className="r">Kontrak</th>}<th className="r">Sudah diisi</th><th className="r">Lengkap</th>{!posisi && <th>Progres lengkap</th>}<th>Isian terakhir</th></tr></thead>
            <tbody>
              {(cabang ?? []).map((c) => {
                const p = c.kontrak ? c.lengkap / c.kontrak * 100 : 0;
                return (
                  <tr key={c.cabang}>
                    <td><button className="rpk-tautan" onClick={() => lihatCabang(c.cabang)}>{c.cabang}</button></td><td>{c.area}</td>
                    {!posisi && <td className="r num">{nf(c.kontrak)}</td>}<td className="r num">{nf(c.terisi)}</td><td className="r num">{nf(c.lengkap)}</td>
                    {!posisi && <td><span className="rpk-bilah"><i><i style={{ width: p + "%" }} /></i><span className="num">{p > 0 && p < 1 ? "<1" : Math.floor(p)}%</span></span></td>}
                    <td>{c.terakhir ? waktu(c.terakhir) : <span className="muted">Belum mengisi</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!cabang && <div className="rpk-kosong">Memuat…</div>}
          {cabang && !cabang.length && <div className="rpk-kosong"><b>Belum ada cabang yang mengisi sampai tanggal ini</b></div>}
        </div>
      ) : (
        <>
          <div className={"rpk-lembar baca" + (muat && data ? " muat" : "")} ref={wadah} key="kontrak" tabIndex={0} role="grid" aria-label="Rencana penanganan kontrak nasional" aria-busy={muat}
               aria-readonly aria-rowcount={(data?.total ?? 0) + 1} aria-colcount={kolom.length + 1} onScroll={() => setPanel(null)}>
            {kolom.length > 0 && (
              <div className="rpk-baris kepala" role="row" aria-rowindex={1} style={{ gridTemplateColumns: templat, width: lebarTotal, height: 48 }}>
                <div className="rpk-no" role="columnheader" aria-label="Nomor" />
                {kolom.map((k, c) => (
                  <div key={k.kode} role="columnheader" className={"rpk-kol " + k.asal + kelas(c)} style={c < beku ? { left: kiri[c] } : undefined}
                       aria-sort={urut?.kode === k.kode ? (urut.turun ? "descending" : "ascending") : undefined}>
                    <span title={posisi && k.asal === "loc" && !k.kode.startsWith("n_") && k.kode !== "agreement_no" && !data?.simpanan.includes(k.kode) ? `${k.label} (data LOC saat ini)` : k.label}>{k.label}</span>
                    <button className={saring[k.kode] || urut?.kode === k.kode ? "on" : ""} aria-label={`Filter dan urutkan ${k.label}`} aria-haspopup="dialog" onClick={(e) => buka(k, e.currentTarget)}>
                      {urut?.kode === k.kode && !saring[k.kode] ? (urut.turun ? "↓" : "↑") : <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><path d="M2 4h10M4 7h6M6 10h2" /></svg>}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {data?.baris.map((b, i) => (
              <div key={i} className="rpk-baris alur" role="row" aria-rowindex={data.hal * PER_HAL + i + 2} style={{ gridTemplateColumns: templat, width: lebarTotal, height: 36 }}>
                <div className={"rpk-no " + b.status} role="rowheader" title={b.oleh ? `Terakhir diubah ${b.oleh}, ${waktu(b.pada)}` : undefined}>
                  {b.status === "lengkap" ? <><Ikon nama="check" ukuran={15} tebal={2.6} /><span className="rpk-sr">Lengkap</span></> : <span className="num">{nf(data.hal * PER_HAL + i + 1)}</span>}
                </div>
                {kolom.map((k, c) => {
                  const t = tampilSel(b.sel[c], k.tipe);
                  if (k.kode === "n_update" && t) return <div key={k.kode} role="gridcell" className={"rpk-sel loc kanan" + kelas(c)}><button type="button" className="rpk-tautan" aria-label={`${t} kali update, lihat riwayat ${b.no}`} onClick={() => setLihat(b.no)}>{t}</button></div>;
                  const pil = k.asal === "isian" && (k.tipe === "pilihan" || k.tipe === "daftar_tanggal") && t;
                  return <div key={k.kode} role="gridcell" title={t || undefined} className={`rpk-sel ${k.asal}${berangka(k.tipe) ? " kanan" : ""}${kelas(c)}`} style={c < beku ? { left: kiri[c] } : undefined}><span className={pil ? "rpk-pil" : undefined}>{t}</span></div>;
                })}
              </div>
            ))}
            {!data && !galat && <div className="rpk-kosong">Memuat…</div>}
            {data && !data.baris.length && <div className="rpk-kosong"><b>{status === "terisi" && !tersaring.length && !cari ? (posisi ? "Belum ada cabang yang mengisi sampai tanggal ini" : "Belum ada cabang yang mengisi rencana bulan ini") : "Tidak ada kontrak yang cocok"}</b></div>}
          </div>
          {data && <Pager hal={data.hal} totalHal={Math.ceil(data.total / PER_HAL)} totalBaris={data.total} dariBaris={data.total ? data.hal * PER_HAL + 1 : 0} sampaiBaris={data.hal * PER_HAL + data.baris.length} satuan="kontrak" onPindah={setHal} />}
        </>
      )}

      {lihat && <RiwayatKontrak no={lihat} posisi={posisi} onTutup={() => setLihat(null)} />}
      {panel && (() => {
        const k = kolom.find((x) => x.kode === panel.kode);
        if (!k) return null;
        if (!panel.isi) return <div className="rpk-saring" role="status" style={{ left: Math.max(8, Math.min(panel.kotak.right - 280, window.innerWidth - 288)), top: panel.kotak.bottom + 6 }}>Memuat nilai…</div>;
        return <SaringKolom key={k.kode} kolom={k} kotak={panel.kotak} nilai={saring[k.kode]} baris={panel.isi} bebas={panel.bebas} arah={urut?.kode === k.kode ? (urut.turun ? "turun" : "naik") : null}
          onUrut={(a) => ganti(() => setUrut(a ? { kode: k.kode, turun: a === "turun" } : null))}
          onTerap={(s) => ganti(() => setSaring(({ [k.kode]: _, ...x }) => s ? { ...x, [k.kode]: s } : x))}
          onTutup={() => setPanel(null)} />;
      })()}
    </>
  );
}
