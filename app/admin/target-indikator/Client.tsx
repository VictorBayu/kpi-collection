"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Ikon from "@/components/Ikon";
import JudulHalaman, { KartuMetrik } from "@/components/JudulHalaman";
import KotakCari from "@/components/KotakCari";
import {
  type BarisTarget, type BarisRiwayat, type Pita, type Nominal,
  batasKpi, arahPita, bersihkanPita, bersihkanNominal, jenisTarget, samaTarget, LABEL_PERAN, LABEL_BUCKET, LABEL_KELAS,
} from "@/lib/target-indikator";

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const fAngka = (v: number | null, persen = false) =>
  v === null ? "∞" : `${(Math.round(v * 100) / 100).toLocaleString("id-ID")}${persen ? "%" : ""}`;
const fRp = (v: number) =>
  v >= 1e9 ? `Rp${(v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`
  : v >= 1e6 ? `Rp${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 })} jt`
  : v >= 1e3 ? `Rp${(v / 1e3).toLocaleString("id-ID", { maximumFractionDigits: 1 })} rb` : `Rp${v.toLocaleString("id-ID")}`;
/** Batas pita nominal (rupiah outstanding/angka besar) diringkas: 75 jt, 1,5 M. */
const fBatas = (v: number | null, persen: boolean) => {
  if (v === null || persen) return fAngka(v, persen);
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`;
  if (a >= 1e6) return `${(v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  return fAngka(Math.round(v), false);
};
const fWaktu = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
};
const PER = 50;

/* ------------------------------------------------------------------ */
/* Ringkasan target dalam satu sel: tangga KPI 1–5 atau pita rupiah.   */
/* ------------------------------------------------------------------ */
function TanggaKpi({ pita, persen }: { pita: Pita[]; persen: boolean }) {
  return (
    <span className="ti-tangga" aria-label="Batas nilai untuk mencapai KPI 1 sampai 5">
      {[1, 2, 3, 4, 5].map((k) => (
        <span key={k} className={"ti-anak" + (k === 3 ? " acuan" : "")}>
          <i>KPI {k}</i><b className="num">{fAngka(batasKpi(pita, k), persen)}</b>
        </span>
      ))}
    </span>
  );
}
function PitaRupiah({ nominal, persen }: { nominal: Nominal[]; persen: boolean }) {
  const urutKelas = (k: string | null) => (k === "large" ? 0 : k === "medium" ? 1 : k === "small" ? 2 : 3);
  const urut = [...nominal].sort((a, b) => urutKelas(a.kelas) - urutKelas(b.kelas) || (a.nilai_min ?? -Infinity) - (b.nilai_min ?? -Infinity));
  return (
    <span className="ti-rupiah">
      {urut.map((n, i) => (
        <span key={i} className={n.kelas ? "berkelas " + n.kelas : undefined}><i>{n.kelas && <em>{LABEL_KELAS[n.kelas]}</em>}{n.nilai_min === null ? "<" : "≥"} {fBatas(n.nilai_min ?? n.nilai_max, persen)}</i><b className="num">{fRp(n.nominal)}</b></span>
      ))}
    </span>
  );
}
function SelTarget({ t }: { t: BarisTarget }) {
  if (t.sumber === "target_tier") {
    return <span className="ti-tier"><Ikon nama="link" ukuran={12} /> Target Tier · {LABEL_BUCKET[t.bucket ?? ""] ?? t.bucket ?? "—"}</span>;
  }
  const j = jenisTarget(t.peran);
  if (j === "pita") return t.pita.length ? <TanggaKpi pita={t.pita} persen={t.kaliSeratus} /> : <span className="muted">Tanpa pita</span>;
  return t.nominal.length ? <PitaRupiah nominal={t.nominal} persen={t.kaliSeratus} /> : <span className="muted">Tanpa pita nominal</span>;
}

/* ------------------------------------------------------------------ */
/* Pratinjau pita: garis poin terhadap nilai, lama (putus) vs baru.    */
/* ------------------------------------------------------------------ */
function Pratinjau({ lama, baru, persen }: { lama: Pita[]; baru: Pita[]; persen: boolean }) {
  const semua = [...lama, ...baru].flatMap((p) => [p.nilai_min, p.nilai_max]).filter((v): v is number => v !== null);
  if (!semua.length) return null;
  let lo = Math.min(...semua), hi = Math.max(...semua);
  const ruang = (hi - lo || 1) * 0.12; lo -= ruang; hi += ruang;
  const W = 520, H = 170, PL = 34, PR = 12, PT = 12, PB = 26;
  const x = (v: number) => PL + ((v - lo) / (hi - lo)) * (W - PL - PR);
  const y = (p: number) => PT + (1 - p / 5) * (H - PT - PB);
  const jalur = (pita: Pita[]) => pita.map((p) => {
    const a = p.nilai_min ?? lo, b = p.nilai_max ?? hi;
    return `M${x(a).toFixed(1)},${y(p.poin_min).toFixed(1)} L${x(b).toFixed(1)},${y(p.poin_max).toFixed(1)}`;
  }).join(" ");
  const tick = [lo + ruang, (lo + hi) / 2, hi - ruang];
  return (
    <svg className="ti-pratinjau" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Pratinjau poin terhadap nilai">
      {[1, 2, 3, 4, 5].map((k) => (
        <g key={k}>
          <line x1={PL} x2={W - PR} y1={y(k)} y2={y(k)} className={k === 3 ? "garis3" : "kisi"} />
          <text x={PL - 8} y={y(k) + 4} textAnchor="end">{k}</text>
        </g>
      ))}
      {tick.map((v, i) => <text key={i} x={x(v)} y={H - 8} textAnchor="middle">{fAngka(v, persen)}</text>)}
      <path d={jalur(lama)} className="lama" />
      <path d={jalur(baru)} className="baru" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
type Draf = { nilai_min: string; nilai_max: string; a: string; b: string };
const keDraf = (t: BarisTarget): Draf[] => jenisTarget(t.peran) === "pita"
  ? t.pita.map((p) => ({ nilai_min: p.nilai_min?.toString() ?? "", nilai_max: p.nilai_max?.toString() ?? "", a: String(p.poin_min), b: String(p.poin_max) }))
  : t.nominal.map((n) => ({ nilai_min: n.nilai_min?.toString() ?? "", nilai_max: n.nilai_max?.toString() ?? "", a: String(n.nominal), b: n.kelas ?? "" }));
const dariDraf = (j: "pita" | "nominal", d: Draf[]) => j === "pita"
  ? d.map((r) => ({ nilai_min: r.nilai_min, nilai_max: r.nilai_max, poin_min: r.a, poin_max: r.b }))
  : d.map((r) => ({ nilai_min: r.nilai_min, nilai_max: r.nilai_max, nominal: r.a, kelas: r.b || null }));

function Laci({ t, semua, periodeLabel, onTutup, onSimpan }: {
  t: BarisTarget; semua: BarisTarget[]; periodeLabel: string;
  onTutup: () => void; onSimpan: (ids: string[], isi: any[], alasan: string, hitungUlang: boolean) => Promise<string | null>;
}) {
  const jenis = jenisTarget(t.peran);
  const [draf, setDraf] = useState<Draf[]>(() => keDraf(t));
  const [alasan, setAlasan] = useState("");
  const [ikut, setIkut] = useState<Set<string>>(new Set());
  const [hitung, setHitung] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !sibuk) onTutup(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onTutup, sibuk]);

  const lamaIsi = jenis === "pita" ? t.pita : t.nominal;
  const hasil = useMemo(() => {
    try {
      const isi = jenis === "pita" ? bersihkanPita(dariDraf(jenis, draf), "") : bersihkanNominal(dariDraf(jenis, draf), "");
      return { isi, galat: null as string | null };
    } catch (e: any) { return { isi: null, galat: e.message as string }; }
  }, [draf, jenis]);
  const berubah = !!hasil.isi && !samaTarget(hasil.isi as any[], lamaIsi as any[]);

  // Kandidat "terapkan juga ke": indikator sama, jenis sama, bukan target tier.
  const kandidat = useMemo(() => semua.filter((x) =>
    x.id !== t.id && x.indikatorId === t.indikatorId && x.sumber !== "target_tier" && jenisTarget(x.peran) === jenis), [semua, t, jenis]);
  const samaPita = (x: BarisTarget) => samaTarget(jenis === "pita" ? x.pita : x.nominal, lamaIsi as any[]);

  const ubahBaris = (i: number, k: keyof Draf, v: string) => setDraf((d) => d.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const satuan = t.kaliSeratus ? "%" : (t.satuan && t.satuan !== "unit" ? t.satuan : "");

  async function simpan() {
    if (!hasil.isi) return;
    setSibuk(true); setGalat(null);
    const g = await onSimpan([t.id, ...ikut], hasil.isi as any[], alasan.trim(), hitung);
    setSibuk(false);
    if (g) setGalat(g);
  }

  return (
    <div className="ti-latar" onMouseDown={(e) => { if (e.target === e.currentTarget && !sibuk) onTutup(); }}>
      <aside className="ti-laci" role="dialog" aria-modal="true" aria-labelledby="ti-laci-judul">
        <header className="ti-laci-kepala">
          <div>
            <span className="ti-eyebrow">{periodeLabel} · {LABEL_PERAN[t.peran] ?? t.peran}</span>
            <h2 id="ti-laci-judul">{t.indikator}</h2>
            <p>{t.alias} · {t.produk}{satuan && <> · satuan {satuan}</>}</p>
          </div>
          <button type="button" className="ti-tutup" onClick={onTutup} aria-label="Tutup" disabled={sibuk}><Ikon nama="plus" ukuran={18} /></button>
        </header>

        <div className="ti-laci-isi">
          <section className="ti-blok">
            <div className="ti-blok-kepala">
              <h3>{jenis === "pita" ? "Pita nilai → poin KPI" : "Pita nilai → nominal"}</h3>
              <span className="muted">Urutkan dari batas terkecil. Kosongkan batas untuk “tanpa batas”.</span>
            </div>
            <div className="ti-pita-tabel" role="table">
              <div className="ti-pita-baris kepala" role="row">
                <span>Dari (≥)</span><span>Sampai (&lt;)</span>
                {jenis === "pita" ? <><span>Poin dari</span><span>Poin s.d.</span></> : <><span className="lebar">Nominal (Rp)</span><span>Grading</span></>}
                <span />
              </div>
              {draf.map((r, i) => (
                <div key={i} className="ti-pita-baris" role="row">
                  <label><input inputMode="decimal" value={r.nilai_min} placeholder="−∞" onChange={(e) => ubahBaris(i, "nilai_min", e.target.value)} aria-label={`Pita ${i + 1} dari`} />{satuan === "%" && <em>%</em>}</label>
                  <label><input inputMode="decimal" value={r.nilai_max} placeholder="∞" onChange={(e) => ubahBaris(i, "nilai_max", e.target.value)} aria-label={`Pita ${i + 1} sampai`} />{satuan === "%" && <em>%</em>}</label>
                  {jenis === "pita" ? (
                    <>
                      <label><input inputMode="decimal" value={r.a} onChange={(e) => ubahBaris(i, "a", e.target.value)} aria-label={`Pita ${i + 1} poin dari`} /></label>
                      <label><input inputMode="decimal" value={r.b} onChange={(e) => ubahBaris(i, "b", e.target.value)} aria-label={`Pita ${i + 1} poin sampai`} /></label>
                    </>
                  ) : (
                    <>
                      <label className="lebar"><em className="depan">Rp</em><input inputMode="numeric" value={r.a} onChange={(e) => ubahBaris(i, "a", e.target.value)} aria-label={`Pita ${i + 1} nominal`} /></label>
                      <label><select value={r.b} onChange={(e) => ubahBaris(i, "b", e.target.value)} aria-label={`Pita ${i + 1} grading cabang`}>
                        <option value="">Semua</option><option value="large">Large</option><option value="medium">Medium</option><option value="small">Small</option>
                      </select></label>
                    </>
                  )}
                  <button type="button" className="ti-hapus" aria-label={`Hapus pita ${i + 1}`} onClick={() => setDraf((d) => d.filter((_, j) => j !== i))}><Ikon nama="trash" ukuran={14} /></button>
                </div>
              ))}
              <button type="button" className="ti-tambah" onClick={() => setDraf((d) => [...d, { nilai_min: d[d.length - 1]?.nilai_max ?? "", nilai_max: "", a: "", b: "" }])}>
                <Ikon nama="plus" ukuran={14} /> Tambah pita
              </button>
            </div>
            {hasil.galat && <div className="ti-galat" role="alert"><Ikon nama="alert" ukuran={14} /> {hasil.galat}</div>}
          </section>

          {jenis === "pita" && hasil.isi && (
            <section className="ti-blok">
              <div className="ti-blok-kepala"><h3>Pratinjau</h3>
                <span className="ti-legenda"><i className="lama" /> Sebelum <i className="baru" /> Sesudah · arah {arahPita(hasil.isi as Pita[]) === "naik" ? "makin besar makin baik" : "makin kecil makin baik"}</span></div>
              <Pratinjau lama={t.pita} baru={hasil.isi as Pita[]} persen={t.kaliSeratus} />
              <div className="ti-banding">
                {[1, 2, 3, 4, 5].map((k) => {
                  const a = batasKpi(t.pita, k), b = batasKpi(hasil.isi as Pita[], k);
                  const beda = a !== b;
                  return (
                    <span key={k} className={beda ? "beda" : ""}><i>KPI {k}</i>
                      {beda ? <><s>{fAngka(a, t.kaliSeratus)}</s><b>{fAngka(b, t.kaliSeratus)}</b></> : <b>{fAngka(b, t.kaliSeratus)}</b>}
                    </span>
                  );
                })}
              </div>
            </section>
          )}

          {kandidat.length > 0 && (
            <section className="ti-blok">
              <div className="ti-blok-kepala"><h3>Terapkan juga ke</h3>
                <button type="button" className="ti-tautan" onClick={() => setIkut(new Set(kandidat.filter(samaPita).map((x) => x.id)))}>
                  Pilih yang pitanya sama ({kandidat.filter(samaPita).length})</button></div>
              <div className="ti-ikut">
                {kandidat.map((x) => (
                  <label key={x.id} className={ikut.has(x.id) ? "on" : ""}>
                    <input type="checkbox" checked={ikut.has(x.id)} onChange={() => setIkut((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} />
                    <span>{x.alias} · {x.produk}</span>
                    {samaPita(x) ? <em className="sama">pita sama</em> : <em>pita berbeda</em>}
                  </label>
                ))}
              </div>
            </section>
          )}

          <section className="ti-blok">
            <div className="ti-blok-kepala"><h3>Alasan perubahan</h3><span className="muted">Wajib — tersimpan di riwayat untuk analisa.</span></div>
            <textarea className="ti-alasan" rows={3} maxLength={500} value={alasan} onChange={(e) => setAlasan(e.target.value)}
                      placeholder="Mis. Penyesuaian target SE KPI Rev 27 per 1 Januari" />
            <label className="ti-cek">
              <input type="checkbox" checked={hitung} onChange={(e) => setHitung(e.target.checked)} />
              <span>Hitung ulang KPI periode ini setelah menyimpan<small>Bila tidak dicentang, skor baru terbentuk pada penarikan data terjadwal berikutnya.</small></span>
            </label>
          </section>
        </div>

        <footer className="ti-laci-kaki">
          {galat && <div className="ti-galat" role="alert"><Ikon nama="alert" ukuran={14} /> {galat}</div>}
          <span className="muted">
            {alasan.trim().length < 5 ? "Isi alasan perubahan untuk menyimpan"
              : !berubah && !ikut.size ? "Belum ada nilai yang diubah"
              : ikut.size ? `${ikut.size + 1} pendaftaran akan diubah` : "1 pendaftaran akan diubah"}
          </span>
          <button type="button" className="btn ghost" onClick={onTutup} disabled={sibuk}>Batal</button>
          <button type="button" className="btn" onClick={simpan} disabled={sibuk || !hasil.isi || (!berubah && !ikut.size) || alasan.trim().length < 5}>
            {sibuk ? (hitung ? "Menyimpan & menghitung…" : "Menyimpan…") : "Simpan perubahan"}
          </button>
        </footer>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function RingkasPerubahan({ r }: { r: BarisRiwayat }) {
  if (r.jenis === "pita") {
    const beda = [1, 2, 3, 4, 5].map((k) => ({ k, a: batasKpi(r.sebelum, k), b: batasKpi(r.sesudah, k) })).filter((x) => x.a !== x.b);
    if (!beda.length) return <span className="muted">Susunan pita berubah, batas KPI sama</span>;
    return <span className="ti-diff">{beda.map((x) => <span key={x.k}><i>KPI {x.k}</i><s>{fAngka(x.a)}</s><b>{fAngka(x.b)}</b></span>)}</span>;
  }
  const t = (xs: Nominal[]) => xs.map((n) => fRp(n.nominal)).join(" / ");
  return <span className="ti-diff"><span><i>Nominal</i><s>{t(r.sebelum) || "—"}</s><b>{t(r.sesudah)}</b></span></span>;
}

export default function Client({ awal, periodeAwal, berjalan, periodeOpsi }: {
  awal: BarisTarget[]; periodeAwal: string; berjalan: string; periodeOpsi: { nilai: string; label: string }[];
}) {
  const [tab, setTab] = useState<"target" | "riwayat">("target");
  const [periode, setPeriode] = useState(periodeAwal);
  const [data, setData] = useState(awal);
  const [riwayat, setRiwayat] = useState<BarisRiwayat[] | null>(null);
  const [lingkupRiwayat, setLingkupRiwayat] = useState<"periode" | "semua">("periode");
  const [memuat, setMemuat] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: "good" | "bad" } | null>(null);

  const [cari, setCari] = useState("");
  const [fIndikator, setFIndikator] = useState("");
  const [fJabatan, setFJabatan] = useState("");
  const [fJenis, setFJenis] = useState("");
  const [susun, setSusun] = useState<"indikator" | "jabatan">("indikator");
  const [buka, setBuka] = useState<BarisTarget | null>(null);
  const [hal, setHal] = useState(0);

  const periodeLabel = periodeOpsi.find((p) => p.nilai === periode)?.label.replace(" · berjalan", "") ?? periode;
  const lampau = periode < berjalan;

  async function muat(p: string) {
    setMemuat(true); setPesan(null);
    try {
      const r = await fetch(`/api/admin/target-indikator?periode=${p}`, { cache: "no-store" });
      const j = await r.json();
      if (r.ok) setData(j.target); else setPesan({ t: j.error ?? "Gagal memuat", nada: "bad" });
    } finally { setMemuat(false); }
  }
  async function muatRiwayat() {
    const r = await fetch(`/api/admin/target-indikator/riwayat?periode=${lingkupRiwayat === "semua" ? "semua" : periode}`, { cache: "no-store" });
    const j = await r.json();
    if (r.ok) setRiwayat(j.riwayat);
  }
  useEffect(() => { if (tab === "riwayat") { setRiwayat(null); muatRiwayat(); } }, [tab, periode, lingkupRiwayat]); // eslint-disable-line react-hooks/exhaustive-deps

  const daftarIndikator = useMemo(() => [...new Set(data.map((d) => d.indikator))].sort(), [data]);
  const daftarJabatan = useMemo(() => [...new Set(data.map((d) => d.alias))].sort(), [data]);

  const tampil = useMemo(() => {
    const k = cari.trim().toLowerCase();
    return data.filter((d) =>
      (!fIndikator || d.indikator === fIndikator) && (!fJabatan || d.alias === fJabatan) &&
      (!fJenis || (fJenis === "tier" ? d.sumber === "target_tier" : d.sumber !== "target_tier" && jenisTarget(d.peran) === fJenis)) &&
      (!k || `${d.indikator} ${d.alias} ${d.produk}`.toLowerCase().includes(k)));
  }, [data, cari, fIndikator, fJabatan, fJenis]);

  const grup = useMemo(() => {
    const m = new Map<string, BarisTarget[]>();
    for (const d of tampil) { const g = susun === "indikator" ? d.indikator : d.alias; if (!m.has(g)) m.set(g, []); m.get(g)!.push(d); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [tampil, susun]);

  const ringkas = useMemo(() => ({
    pendaftaran: data.length,
    indikator: new Set(data.map((d) => d.indikatorId)).size,
    jabatan: new Set(data.map((d) => d.alias)).size,
    diubah: data.filter((d) => d.jmlUbah > 0).length,
    tier: data.filter((d) => d.sumber === "target_tier").length,
  }), [data]);

  async function simpan(ids: string[], isi: any[], alasan: string, hitungUlang: boolean): Promise<string | null> {
    const r = await fetch("/api/admin/target-indikator", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ periode, alasan, hitungUlang, perubahan: ids.map((targetId) => ({ targetId, isi })) }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return j.error ?? `Gagal (HTTP ${r.status})`;
    setData(j.target); setBuka(null);
    const hitungTeks = j.hitung?.galat ? ` Hitung ulang gagal: ${j.hitung.galat}` : j.hitung ? " KPI periode ini sudah dihitung ulang." : "";
    setPesan({ t: j.berubah ? `${j.berubah} target diperbarui — Create Indicator ikut memakai nilai ini.${hitungTeks}` : "Tidak ada perubahan nilai.", nada: "good" });
    return null;
  }

  const hrefEkspor = tab === "target"
    ? `/api/admin/target-indikator/export?jenis=target&periode=${periode}`
    : `/api/admin/target-indikator/export?jenis=riwayat&periode=${lingkupRiwayat === "semua" ? "semua" : periode}`;

  const riwayatTampil = useMemo(() => {
    const k = cari.trim().toLowerCase();
    return (riwayat ?? []).filter((r) => (!fIndikator || r.indikator === fIndikator) && (!fJabatan || r.alias === fJabatan) &&
      (!k || `${r.indikator} ${r.alias} ${r.produk} ${r.alasan ?? ""} ${r.diubahOleh ?? ""}`.toLowerCase().includes(k)));
  }, [riwayat, cari, fIndikator, fJabatan]);
  const totalHal = Math.max(1, Math.ceil(riwayatTampil.length / PER));

  return (
    <>
      <JudulHalaman
        judul="Target Indicator"
        meta={<span className="muted">Satu tempat untuk melihat dan memperbarui target semua indikator per jabatan. Perubahan langsung dipakai Create Indicator dan tercatat di riwayat.</span>}
        aksi={<>
          <label className="ti-periode"><span className="sr-only">Periode</span>
            <select value={periode} onChange={(e) => { setPeriode(e.target.value); setHal(0); muat(e.target.value); }} disabled={memuat}>
              {periodeOpsi.map((p) => <option key={p.nilai} value={p.nilai}>{p.label}</option>)}
            </select>
          </label>
          <a className="btn ghost" href={hrefEkspor}><Ikon nama="download" ukuran={15} /> Ekspor {tab === "target" ? "target" : "riwayat"}</a>
        </>}
      />

      <div className="km-grid empat">
        <KartuMetrik label="Pendaftaran target" nilai={ringkas.pendaftaran.toLocaleString("id-ID")} catatan={`${ringkas.tier} memakai Target Tier`}
                     ikon={<Ikon nama="target" ukuran={20} />} nada="accent" />
        <KartuMetrik label="Indikator" nilai={ringkas.indikator} catatan={periodeLabel} ikon={<Ikon nama="formula" ukuran={20} />} nada="netral" />
        <KartuMetrik label="Jabatan terdaftar" nilai={ringkas.jabatan} catatan="alias jabatan × produk" ikon={<Ikon nama="badge" ukuran={20} />} nada="netral" />
        <KartuMetrik label="Pernah diubah" nilai={ringkas.diubah} catatan="pendaftaran dengan riwayat" ikon={<Ikon nama="history" ukuran={20} />} nada={ringkas.diubah ? "good" : "netral"} />
      </div>

      {pesan && <div className={`alert ${pesan.nada} mt`} role="status">{pesan.t}</div>}
      {lampau && tab === "target" && (
        <div className="ti-peringatan mt"><Ikon nama="alert" ukuran={15} /> Anda melihat periode lampau. Mengubah target di sini mengubah dasar skor bulan itu bila dihitung ulang.</div>
      )}

      <section className="card mt ti-kartu">
        <div className="ti-alat">
          <div className="wz-segmen" role="tablist" aria-label="Tampilan">
            <button type="button" role="tab" aria-selected={tab === "target"} className={tab === "target" ? "on" : ""} onClick={() => setTab("target")}>Target</button>
            <button type="button" role="tab" aria-selected={tab === "riwayat"} className={tab === "riwayat" ? "on" : ""} onClick={() => { setTab("riwayat"); setHal(0); }}>Riwayat perubahan</button>
          </div>
          <KotakCari nilai={cari} onUbah={(v) => { setCari(v); setHal(0); }} placeholder={tab === "target" ? "Cari indikator, jabatan, produk" : "Cari indikator, jabatan, alasan, pengubah"} lebar={240} />
          <select value={fIndikator} onChange={(e) => { setFIndikator(e.target.value); setHal(0); }} aria-label="Saring indikator">
            <option value="">Semua indikator</option>{daftarIndikator.map((x) => <option key={x}>{x}</option>)}
          </select>
          <select value={fJabatan} onChange={(e) => { setFJabatan(e.target.value); setHal(0); }} aria-label="Saring jabatan">
            <option value="">Semua jabatan</option>{daftarJabatan.map((x) => <option key={x}>{x}</option>)}
          </select>
          {tab === "target" ? (
            <>
              <select value={fJenis} onChange={(e) => setFJenis(e.target.value)} aria-label="Saring jenis target">
                <option value="">Semua jenis</option><option value="pita">Pita poin KPI</option><option value="nominal">Pita nominal</option><option value="tier">Target Tier</option>
              </select>
              <div className="wz-segmen ti-kanan" role="radiogroup" aria-label="Kelompokkan">
                {(["indikator", "jabatan"] as const).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={susun === v} className={susun === v ? "on" : ""} onClick={() => setSusun(v)}>Per {v}</button>
                ))}
              </div>
            </>
          ) : (
            <div className="wz-segmen ti-kanan" role="radiogroup" aria-label="Lingkup riwayat">
              <button type="button" role="radio" aria-checked={lingkupRiwayat === "periode"} className={lingkupRiwayat === "periode" ? "on" : ""} onClick={() => setLingkupRiwayat("periode")}>{periodeLabel}</button>
              <button type="button" role="radio" aria-checked={lingkupRiwayat === "semua"} className={lingkupRiwayat === "semua" ? "on" : ""} onClick={() => setLingkupRiwayat("semua")}>Semua periode</button>
            </div>
          )}
        </div>

        {tab === "target" ? (
          <div className="pr-scroll ti-scroll">
            <table className="pa-tabel pr-tbl ti-tbl">
              <thead><tr>
                <th>{susun === "indikator" ? "Jabatan" : "Indikator"}</th><th>Produk</th><th>Peran</th>
                <th className="pr-lebar">Target</th><th>Terakhir diubah</th><th aria-label="Aksi" />
              </tr></thead>
              <tbody>
                {grup.map(([g, xs]) => (
                  <Fragment key={g}>
                    <tr className="pr-grup ti-grup"><td colSpan={6}>
                      <Ikon nama={susun === "indikator" ? "formula" : "badge"} ukuran={14} /> {g}
                      <span className="muted"> · {xs.length} pendaftaran{susun === "indikator" && xs[0]?.kaliSeratus ? " · satuan %" : ""}</span>
                    </td></tr>
                    {xs.map((t) => (
                      <tr key={t.id} className={memuat ? "ti-redup" : undefined}>
                        <td className="pr-pic"><b>{susun === "indikator" ? t.alias : t.indikator}</b></td>
                        <td><span className="li-produk-kode">{t.produk}</span></td>
                        <td><span className={"li-peran " + t.peran}>{LABEL_PERAN[t.peran] ?? t.peran}</span></td>
                        <td className="pr-lebar"><SelTarget t={t} /></td>
                        <td className="ti-waktu">{t.diubahPada ? <>{fWaktu(t.diubahPada)}<small>{t.diubahOleh} · {t.jmlUbah}×</small></> : <span className="muted">Belum pernah</span>}</td>
                        <td className="r">
                          {t.sumber === "target_tier"
                            ? <Link className="btn ghost sm" href="/admin/target-tier">Target Tier</Link>
                            : <button type="button" className="btn ghost sm" onClick={() => setBuka(t)} aria-label={`Ubah target ${t.indikator} ${t.alias} ${t.produk}`}><Ikon nama="pencil" ukuran={13} /> Ubah</button>}
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
                {!grup.length && <tr><td colSpan={6} className="empty">{data.length ? "Tidak ada target yang cocok dengan saringan." : `Belum ada indikator terdaftar untuk ${periodeLabel}.`}</td></tr>}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <div className="pr-scroll ti-scroll">
              <table className="pa-tabel pr-tbl ti-tbl">
                <thead><tr><th>Waktu</th><th>Indikator</th><th>Jabatan · produk</th><th className="pr-lebar">Perubahan</th><th className="pr-lebar">Alasan</th><th>Oleh</th></tr></thead>
                <tbody>
                  {riwayat === null && <tr><td colSpan={6} className="empty">Memuat riwayat…</td></tr>}
                  {riwayatTampil.slice(hal * PER, hal * PER + PER).map((r) => (
                    <tr key={r.id}>
                      <td className="ti-waktu">{fWaktu(r.diubahPada)}{lingkupRiwayat === "semua" && <small>periode {r.periode.slice(0, 7)}</small>}</td>
                      <td><b>{r.indikator}</b></td>
                      <td>{r.alias} · <span className="li-produk-kode">{r.produk}</span></td>
                      <td className="pr-lebar"><RingkasPerubahan r={r} /></td>
                      <td className="pr-lebar">{r.alasan ?? <span className="muted">—</span>}</td>
                      <td>{r.diubahOleh ?? "—"}<small className="ti-sumber">{r.sumber === "create_indicator" ? "dari Create Indicator" : "dari Target Indicator"}</small></td>
                    </tr>
                  ))}
                  {riwayat !== null && !riwayatTampil.length && <tr><td colSpan={6} className="empty">Belum ada perubahan target tercatat.</td></tr>}
                </tbody>
              </table>
            </div>
            {riwayatTampil.length > PER && (
              <div className="ti-halaman">
                <button type="button" className="btn ghost sm" disabled={hal === 0} onClick={() => setHal(hal - 1)}>Sebelumnya</button>
                <span className="muted">Halaman {hal + 1} dari {totalHal} · {riwayatTampil.length} perubahan</span>
                <button type="button" className="btn ghost sm" disabled={hal + 1 >= totalHal} onClick={() => setHal(hal + 1)}>Berikutnya</button>
              </div>
            )}
          </>
        )}
      </section>

      {buka && <Laci t={buka} semua={data} periodeLabel={periodeLabel} onTutup={() => setBuka(null)} onSimpan={simpan} />}
    </>
  );
}
