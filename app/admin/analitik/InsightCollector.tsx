"use client";

import { useCallback, useMemo, useState } from "react";
import AmChart from "@/components/AmChart";
import Ikon from "@/components/Ikon";
import type { SelHeat } from "@/lib/analitik-collector";
import {
  type BarisOrang, type Konfig, type KonfigHeat, type KonfigCorong, type KonfigKotak, type KonfigKuadran, type Ukuran,
  ukuranDari, hitungUkuran, formatUkuran, TAHAP_CORONG,
} from "@/lib/diagram-katalog";

declare const am5xy: any;
declare const am5percent: any;

/* ------------------------------------------------------------------ */
/* Evaluasi collector: empat diagram dengan satu penyaring bersama.
   Nasional → satuan = area; area dipilih → satuan = cabang di area itu.
   Rasio unit selalu Σ pembilang ÷ Σ penyebut (bukan rata-rata rasio),
   supaya cabang kecil tidak berbobot sama dengan cabang besar. */
/* ------------------------------------------------------------------ */

const NASIONAL = "";
const N_KECIL = 3;

const rapi = (t: string) =>
  t.replace(/^AREA\s+/i, "").toLowerCase().replace(/(^|[\s\-(/])([a-z])/g, (_m, a, b) => a + b.toUpperCase());
const lolos = (t: string) => t.replace(/\[/g, "[[");
const f2 = (n: number) => n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${(n * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
const bagi = (a: number, b: number) => (b > 0 ? a / b : null);

/** Skala divergen jingga → putih → nila (aman buta warna), t ∈ [-1, 1]. */
function warnaDivergen(t: number) {
  const c = Math.max(-1, Math.min(1, t));
  const mid = [248, 250, 252];
  const ujung = c < 0 ? [234, 88, 12] : [79, 70, 229];
  const k = Math.abs(c);
  const rgb = mid.map((m, i) => Math.round(m + (ujung[i] - m) * k));
  return { hex: (rgb[0] << 16) | (rgb[1] << 8) | rgb[2], gelap: k > 0.55 };
}
const tSkor = (s: number) => (s - 3) / 2;   // 1 → -1, 3 → 0, 5 → +1

function kuartil(urut: number[], p: number) {
  if (!urut.length) return 0;
  const i = (urut.length - 1) * p, b = Math.floor(i), sisa = i - b;
  return urut[b] + (urut[Math.min(b + 1, urut.length - 1)] - urut[b]) * sisa;
}

/** Tooltip kartu putih: latar pekat, teks gelap, bayangan halus — terbaca di atas warna apa pun. */
function tipPutih(root: any, am5: any) {
  const t = am5.Tooltip.new(root, { getFillFromSprite: false, autoTextColor: false, pointerOrientation: "vertical" });
  t.get("background").setAll({
    fill: am5.color(0xffffff), fillOpacity: 1, stroke: am5.color(0xe2e8f0), strokeOpacity: 1,
    shadowColor: am5.color(0x0f172a), shadowBlur: 12, shadowOffsetY: 4, shadowOpacity: 0.12,
  });
  t.label.setAll({ fill: am5.color(0x0f172a), fontSize: 12, lineHeight: 1.45, paddingTop: 2, paddingBottom: 2 });
  return t;
}

type Sel = { baris: string; kolom: string; nilai: number; t: number; teks: string; tip: string; redup?: boolean };

/** Penggambar heatmap generik, dipakai untuk skor indikator dan konversi LKH. */
function gambarHeat(root: any, am5: any, baris: string[], kolom: string[], sel: Sel[]) {
  const chart = root.container.children.push(am5xy.XYChart.new(root, {
    panX: false, panY: false, wheelX: "none", wheelY: "none", paddingLeft: 0, paddingRight: 8,
  }));
  const sumbuY = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField: "k", renderer: am5xy.AxisRendererY.new(root, { inversed: true, minGridDistance: 10 }),
  }));
  const sumbuX = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
    categoryField: "k", renderer: am5xy.AxisRendererX.new(root, { opposite: true, minGridDistance: 10 }),
  }));
  for (const s of [sumbuX, sumbuY]) {
    const r = s.get("renderer");
    r.grid.template.set("forceHidden", true);
    r.labels.template.setAll({ fontSize: 11, fill: am5.color(0x475569) });
  }
  sumbuX.get("renderer").labels.template.setAll({ oversizedBehavior: "wrap", maxWidth: 110, textAlign: "center" });
  sumbuY.get("renderer").labels.template.setAll({ oversizedBehavior: "truncate", maxWidth: 170 });
  sumbuY.data.setAll(baris.map((k) => ({ k })));
  sumbuX.data.setAll(kolom.map((k) => ({ k })));

  const seri = chart.series.push(am5xy.ColumnSeries.new(root, {
    xAxis: sumbuX, yAxis: sumbuY, categoryXField: "kolom", categoryYField: "baris", valueField: "nilai",
    tooltip: tipPutih(root, am5),
  }));
  seri.columns.template.setAll({
    width: am5.percent(100), height: am5.percent(100), strokeOpacity: 1, strokeWidth: 3,
    stroke: am5.color(0xffffff), cornerRadiusTL: 6, cornerRadiusTR: 6, cornerRadiusBL: 6, cornerRadiusBR: 6,
    tooltipText: "{tip}", tooltipY: 0, cursorOverStyle: "pointer",
  });
  seri.columns.template.states.create("hover", { strokeWidth: 3, stroke: am5.color(0x0f172a) });
  seri.columns.template.adapters.add("fill", (_f: any, t: any) => am5.color(warnaDivergen(t.dataItem?.dataContext?.t ?? 0).hex));
  seri.columns.template.adapters.add("fillOpacity", (_f: any, t: any) => (t.dataItem?.dataContext?.redup ? 0.45 : 1));
  seri.bullets.push((_r: any, _s: any, di: any) => am5.Bullet.new(root, {
    locationX: 0.5, locationY: 0.5,
    sprite: am5.Label.new(root, {
      text: di.dataContext.teks, centerX: am5.p50, centerY: am5.p50, fontSize: 11, fontWeight: "600",
      fill: am5.color(warnaDivergen(di.dataContext.t).gelap ? 0xffffff : 0x1e293b), populateText: false,
    }),
  }));
  seri.data.setAll(sel);
  chart.appear(500, 50);
}

function Kepala({ ikon, judul, desk, aksi }: { ikon: string; judul: string; desk: string; aksi?: React.ReactNode }) {
  return (
    <div className="an-kepala">
      <div className="an-kepala-teks">
        <h3><Ikon nama={ikon} ukuran={17} />{judul}</h3>
        <p>{desk}</p>
      </div>
      {aksi && <div className="an-kepala-aksi">{aksi}</div>}
    </div>
  );
}


const WARNA_KUADRAN = [0x0d9488, 0xea580c, 0x4f46e5, 0x9f1239];   // kanan-atas, kanan-bawah, kiri-atas, kiri-bawah
const CSS_KUADRAN = ["#0d9488", "#ea580c", "#4f46e5", "#9f1239"];
const skala = (u: Ukuran, v: number) => (u.satuan === "persen" ? v * 100 : v);

/** Warna sel: skor dibanding ambang mutlak; ukuran lain dibanding acuan nasional. */
function tWarna(u: Ukuran, v: number, acuan: number | null) {
  let t: number;
  if (u.satuan === "skor" && u.ambang !== undefined) t = (v - u.ambang) / 2;
  else if (acuan && acuan > 0) t = (v / acuan - 1) / 0.5;
  else t = 0;
  return Math.max(-1, Math.min(1, u.arah === "turun" ? -t : t));
}

export default function InsightCollector({ sel, orang, konfig }: {
  sel: SelHeat[]; orang: BarisOrang[]; konfig: Record<string, Konfig>;
}) {
  const daftarArea = useMemo(() => [...new Set(orang.map((c) => c.area))].sort(), [orang]);
  const daftarJabatan = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of orang) if (c.skor !== null) m.set(c.jabatan, (m.get(c.jabatan) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [orang]);

  const [area, setArea] = useState(NASIONAL);
  const [jabatan, setJabatan] = useState(daftarJabatan[0]?.[0] ?? "");
  const [satuanKuadran, setSatuanKuadran] = useState<"unit" | "orang">("unit");

  const perArea = area === NASIONAL;
  const unitOf = useCallback((x: { area: string; cabang: string }) => (perArea ? x.area : x.cabang), [perArea]);
  const labelUnit = perArea ? "area" : "cabang";

  // Acuan nasional = semua orang di jabatan terpilih; tampil = ditambah saringan area.
  const orangJabatan = useMemo(() => orang.filter((o) => !jabatan || o.jabatan === jabatan), [orang, jabatan]);
  const orangTampil = useMemo(() => orangJabatan.filter((o) => perArea || o.area === area), [orangJabatan, perArea, area]);
  const perUnit = useMemo(() => {
    const m = new Map<string, BarisOrang[]>();
    for (const o of orangTampil) { const u = unitOf(o); if (!m.has(u)) m.set(u, []); m.get(u)!.push(o); }
    return m;
  }, [orangTampil, unitOf]);

  const K = (kode: string) => konfig[kode];

  /* ---------- Heatmap (mode indikator atau mode ukuran) ---------- */
  const bangunHeat = useCallback((k: KonfigHeat) => {
    if (k.mode === "indikator") {
      const m = new Map<string, { jml: number; n: number }>();
      const kolomSet = new Map<string, number>();
      for (const s of sel) {
        if (!(perArea || s.area === area) || (jabatan && s.jabatan !== jabatan)) continue;
        const kk = unitOf(s) + "\u0000" + s.indikator;
        const v = m.get(kk) ?? { jml: 0, n: 0 };
        v.jml += s.skor * s.orang; v.n += s.orang; m.set(kk, v);
        kolomSet.set(s.indikator, (kolomSet.get(s.indikator) ?? 0) + s.orang);
      }
      const kolom = [...kolomSet.entries()].sort((a, b) => b[1] - a[1]).slice(0, k.maksKolom).map(([x]) => x);
      const rata = new Map<string, { jml: number; n: number }>();
      const isi: Sel[] = [];
      for (const [kk, v] of m) {
        const [u, ind] = kk.split("\u0000");
        if (!kolom.includes(ind)) continue;
        const skor = v.jml / v.n;
        const r = rata.get(u) ?? { jml: 0, n: 0 }; r.jml += skor; r.n += 1; rata.set(u, r);
        isi.push({
          baris: rapi(u), kolom: ind, nilai: skor, t: tSkor(skor), teks: f2(skor), redup: v.n < N_KECIL,
          tip: `[bold]${lolos(rapi(u))}[/]\n${lolos(ind)}\nSkor rata-rata [bold]${f2(skor)}[/] · ${v.n} orang` +
               (v.n < N_KECIL ? "\nSampel kecil — baca hati-hati" : ""),
        });
      }
      const baris = [...rata.entries()].sort((a, b) => a[1].jml / a[1].n - b[1].jml / b[1].n).map(([u]) => rapi(u));
      const t = isi.filter((x) => !x.redup).sort((a, b) => a.t - b.t)[0];
      return { baris, kolom, isi, catatan: t ? `${t.baris} di ${t.kolom} (${t.teks})` : null };
    }
    const ukuran = k.ukuran.map(ukuranDari).filter(Boolean).slice(0, k.maksKolom) as Ukuran[];
    const jmlUnit = Math.max(1, new Set(orangJabatan.map(unitOf)).size);
    const isi: Sel[] = [];
    const urutKunci = new Map<string, number>();
    for (const [u, xs] of perUnit) {
      ukuran.forEach((uk, i) => {
        const v = hitungUkuran(uk, xs);
        if (v === null) return;
        let acuan = hitungUkuran(uk, orangJabatan);
        if (uk.agregat === "jumlah" && acuan !== null) acuan = acuan / jmlUnit;
        const t = tWarna(uk, v, acuan);
        if (i === 0) urutKunci.set(u, t);
        isi.push({
          baris: rapi(u), kolom: uk.label, nilai: v, t, teks: formatUkuran(uk, v), redup: xs.length < N_KECIL,
          tip: `[bold]${lolos(rapi(u))}[/] · ${xs.length} collector\n${lolos(uk.label)}: [bold]${formatUkuran(uk, v)}[/]\n` +
               `${uk.agregat === "jumlah" ? "Rata-rata per " + labelUnit : "Nasional"} ${formatUkuran(uk, acuan)}\n${lolos(uk.ket)}`,
        });
      });
    }
    const baris = [...perUnit.keys()].sort((a, b) => (urutKunci.get(a) ?? 0) - (urutKunci.get(b) ?? 0)).map(rapi);
    const t = isi.filter((x) => !x.redup).sort((a, b) => a.t - b.t)[0];
    return { baris, kolom: ukuran.map((u) => u.label), isi, catatan: t ? `${t.baris} di ${t.kolom} (${t.teks})` : null };
  }, [sel, perArea, area, jabatan, unitOf, perUnit, orangJabatan, labelUnit]);

  const heatA = useMemo(() => bangunHeat(K("ev_heat").konfigurasi), [bangunHeat, konfig]);  // eslint-disable-line react-hooks/exhaustive-deps
  const heatB = useMemo(() => bangunHeat(K("ev_konversi").konfigurasi), [bangunHeat, konfig]);  // eslint-disable-line react-hooks/exhaustive-deps
  const gambarHeatA = useCallback((root: any, am5: any) => gambarHeat(root, am5, heatA.baris, heatA.kolom, heatA.isi), [heatA]);
  const gambarHeatB = useCallback((root: any, am5: any) => gambarHeat(root, am5, heatB.baris, heatB.kolom, heatB.isi), [heatB]);

  /* ---------- Corong ---------- */
  const corong = useMemo(() => {
    const k: KonfigCorong = K("ev_corong").konfigurasi;
    const tahap = TAHAP_CORONG.filter((t) => k.tahap.includes(t.kode));
    const WARNA = [0x4f46e5, 0x6366f1, 0x818cf8, 0x0ea5e9, 0x14b8a6, 0x0d9488];
    const nilai = tahap.map((t) => orangTampil.reduce((a, o) => a + t.ambil(o), 0));
    return tahap.map((t, i) => ({
      tahap: t.label, nilai: nilai[i], warna: WARNA[i % WARNA.length],
      teks: nilai[i].toLocaleString("id-ID"),
      ket: i === 0 ? "100%" : pct(nilai[i] / Math.max(1, nilai[0])),
    }));
  }, [orangTampil, konfig]);  // eslint-disable-line react-hooks/exhaustive-deps

  const gambarCorong = useCallback((root: any, am5: any) => {
    const chart = root.container.children.push(am5percent.SlicedChart.new(root, { layout: root.verticalLayout }));
    const seri = chart.series.push(am5percent.FunnelSeries.new(root, {
      valueField: "nilai", categoryField: "tahap", orientation: "vertical", bottomRatio: 0.35, alignLabels: true,
      tooltip: tipPutih(root, am5),
    }));
    seri.slices.template.setAll({ cornerRadius: 6, strokeOpacity: 0, tooltipText: "[bold]{category}[/]\n{teks} kontrak · {ket} dari tahap pertama" });
    seri.slices.template.adapters.add("fill", (_f: any, s: any) => am5.color(s.dataItem?.dataContext?.warna ?? 0x4f46e5));
    seri.links.template.setAll({ height: 6, fillOpacity: 0 });
    // Label di samping corong: irisan bawah terlalu sempit untuk teks di dalamnya.
    seri.labels.template.setAll({ text: "{category}\n[bold]{teks}[/] · {ket}", fontSize: 11, fill: am5.color(0x334155), paddingLeft: 8 });
    seri.ticks.template.setAll({ stroke: am5.color(0xcbd5e1), strokeOpacity: 1, length: 10 });
    seri.data.setAll(corong);
    seri.appear(600);
  }, [corong]);

  const ubinKonversi = useMemo(() => {
    const k: KonfigHeat = K("ev_konversi").konfigurasi;
    return (k.ukuran.map(ukuranDari).filter(Boolean) as Ukuran[]).slice(0, 6).map((u) => {
      const v = hitungUkuran(u, orangTampil), n = hitungUkuran(u, orangJabatan);
      return { u, v, n };
    });
  }, [orangTampil, orangJabatan, konfig]);  // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Box plot ---------- */
  const kotak = useMemo(() => {
    const k: KonfigKotak = K("ev_kotak").konfigurasi;
    const u = ukuranDari(k.ukuran) ?? ukuranDari("skor")!;
    const nilaiOrang = (o: BarisOrang) => { const v = hitungUkuran(u, [o]); return v === null ? null : skala(u, v); };
    const ambang = k.ambang;
    const unit = [...perUnit.entries()].map(([nm, xs]) => {
      const v = xs.map(nilaiOrang).filter((x): x is number => x !== null).sort((a, b) => a - b);
      if (!v.length) return null;
      const q1 = kuartil(v, 0.25), q3 = kuartil(v, 0.75), med = kuartil(v, 0.5), iqr = q3 - q1;
      const bawahK = v.find((x) => x >= q1 - 1.5 * iqr) ?? v[0];
      const atasK = [...v].reverse().find((x) => x <= q3 + 1.5 * iqr) ?? v[v.length - 1];
      const fm = (x: number) => formatUkuran(u, u.satuan === "persen" ? x / 100 : x);
      const lewat = ambang === null ? null : v.filter((x) => (u.arah === "naik" ? x < ambang : x > ambang)).length;
      return {
        unit: rapi(nm), q1, q3, med, min: bawahK, max: atasK, n: v.length,
        tip: `[bold]${lolos(rapi(nm))}[/] · ${v.length} orang\nMedian [bold]${fm(med)}[/] · Q1–Q3 ${fm(q1)}–${fm(q3)}` +
             (lewat === null ? "" : `\n${lewat} orang (${pct(lewat / v.length)}) ${u.arah === "naik" ? "di bawah" : "di atas"} acuan`),
      };
    }).filter(Boolean).sort((a: any, b: any) => (u.arah === "naik" ? a.med - b.med : b.med - a.med)) as any[];
    let acak = 7;
    const rnd = () => ((acak = (acak * 9301 + 49297) % 233280) / 233280);
    const titik = orangTampil.map((o) => ({ o, v: nilaiOrang(o) })).filter((x) => x.v !== null).map(({ o, v }) => ({
      unit: rapi(unitOf(o)), nilai: v, jx: 0.22 + rnd() * 0.56,
      buruk: ambang !== null && (u.arah === "naik" ? v! < ambang : v! > ambang),
      tip: `[bold]${lolos(o.nama)}[/]\n${o.nik} · ${lolos(rapi(o.cabang))}\n${lolos(u.label)} [bold]${formatUkuran(u, u.satuan === "persen" ? v! / 100 : v!)}[/]`,
    }));
    const lebar = unit.slice().sort((a, b) => (b.q3 - b.q1) - (a.q3 - a.q1))[0];
    return { u, ambang, unit, titik, lebar };
  }, [perUnit, orangTampil, unitOf, konfig]);  // eslint-disable-line react-hooks/exhaustive-deps

  const gambarKotak = useCallback((root: any, am5: any) => {
    const { u, ambang } = kotak;
    const chart = root.container.children.push(am5xy.XYChart.new(root, {
      panX: false, panY: false, wheelX: "none", wheelY: "none", paddingLeft: 0,
    }));
    const sumbuX = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
      categoryField: "unit", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 10 }),
    }));
    const miring = kotak.unit.length > 8;
    sumbuX.get("renderer").labels.template.setAll({
      fontSize: 10, rotation: miring ? -40 : 0, centerY: am5.p50, centerX: miring ? am5.p100 : am5.p50,
      oversizedBehavior: "truncate", maxWidth: 120,
    });
    sumbuX.get("renderer").grid.template.set("forceHidden", true);
    sumbuX.data.setAll(kotak.unit);
    const sumbuY = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      ...(u.satuan === "skor" ? { min: 0, max: 5.5, strictMinMax: true } : { min: 0 }),
      ...(u.satuan === "persen" ? { numberFormat: "#'%'" } : {}),
      renderer: am5xy.AxisRendererY.new(root, {}),
    }));
    sumbuY.get("renderer").grid.template.setAll({ strokeDasharray: [2, 3], strokeOpacity: 0.5 });
    sumbuY.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(0x94a3b8) });
    sumbuY.children.unshift(am5.Label.new(root, { text: u.label, rotation: -90, y: am5.p50, centerX: am5.p50, fontSize: 11, fill: am5.color(0x64748b) }));
    if (ambang !== null) {
      const garis = sumbuY.makeDataItem({ value: ambang });
      sumbuY.createAxisRange(garis);
      garis.get("grid").setAll({ stroke: am5.color(0xea580c), strokeOpacity: 0.6, strokeDasharray: [4, 3], visible: true });
      garis.get("label").setAll({ text: `acuan ${ambang.toLocaleString("id-ID")}`, fill: am5.color(0xea580c), fontSize: 10, inside: true, centerY: am5.p100 });
    }
    const kotakSeri = chart.series.push(am5xy.CandlestickSeries.new(root, {
      xAxis: sumbuX, yAxis: sumbuY, categoryXField: "unit",
      openValueYField: "q1", valueYField: "q3", lowValueYField: "min", highValueYField: "max",
      tooltip: tipPutih(root, am5),
    }));
    kotakSeri.columns.template.setAll({
      width: am5.percent(46), fill: am5.color(0xe0e7ff), stroke: am5.color(0x6366f1), strokeWidth: 1.4,
      fillOpacity: 0.85, cornerRadiusTL: 4, cornerRadiusTR: 4, cornerRadiusBL: 4, cornerRadiusBR: 4,
      tooltipText: "{tip}", tooltipY: 0,
    });
    for (const st of ["dropFromOpen", "riseFromOpen"]) kotakSeri.columns.template.states.create(st, { fill: am5.color(0xe0e7ff), stroke: am5.color(0x6366f1) });
    kotakSeri.data.setAll(kotak.unit);
    const median = chart.series.push(am5xy.LineSeries.new(root, { xAxis: sumbuX, yAxis: sumbuY, categoryXField: "unit", valueYField: "med" }));
    median.strokes.template.set("forceHidden", true);
    median.bullets.push(() => am5.Bullet.new(root, {
      sprite: am5.Rectangle.new(root, { width: 22, height: 2.5, centerX: am5.p50, centerY: am5.p50, fill: am5.color(0x3730a3) }),
    }));
    median.data.setAll(kotak.unit);
    const tipTitik = tipPutih(root, am5);
    const titik = chart.series.push(am5xy.LineSeries.new(root, { xAxis: sumbuX, yAxis: sumbuY, categoryXField: "unit", valueYField: "nilai" }));
    titik.strokes.template.set("forceHidden", true);
    titik.bullets.push((_r: any, _s: any, di: any) => {
      const c = am5.Circle.new(root, {
        radius: 2.6, fillOpacity: 0.55, strokeOpacity: 0, fill: am5.color(di.dataContext.buruk ? 0xea580c : 0x4f46e5),
        tooltipText: "{tip}", tooltip: tipTitik, cursorOverStyle: "pointer",
      });
      c.states.create("hover", { scale: 2, fillOpacity: 1 });
      return am5.Bullet.new(root, { locationX: di.dataContext.jx, sprite: c });
    });
    titik.data.setAll(kotak.titik);
    chart.appear(500, 50);
  }, [kotak]);

  /* ---------- Kuadran ---------- */
  const kuadran = useMemo(() => {
    const k: KonfigKuadran = K("ev_kuadran").konfigurasi;
    const ux = ukuranDari(k.x) ?? ukuranDari("cakupan")!, uy = ukuranDari(k.y) ?? ukuranDari("skor")!;
    const ug = k.gelembung === "orang" ? null : ukuranDari(k.gelembung) ?? null;
    const grup: { nama: string; sub: string; xs: BarisOrang[] }[] = satuanKuadran === "orang"
      ? orangTampil.map((o) => ({ nama: o.nama, sub: `${o.nik} · ${rapi(o.cabang)}`, xs: [o] }))
      : [...perUnit.entries()].map(([u, xs]) => ({ nama: rapi(u), sub: `${xs.length} collector`, xs }));
    const titik = grup.map((g) => {
      const x = hitungUkuran(ux, g.xs), y = hitungUkuran(uy, g.xs);
      if (x === null || y === null) return null;
      const n = ug ? (hitungUkuran(ug, g.xs) ?? 0) : g.xs.length;
      return { nama: g.nama, sub: g.sub, x: skala(ux, x), y: skala(uy, y), n, tx: formatUkuran(ux, x), ty: formatUkuran(uy, y), tn: ug ? formatUkuran(ug, n) : `${n} orang` };
    }).filter(Boolean) as any[];
    const med = (arr: number[]) => kuartil(arr.slice().sort((a, b) => a - b), 0.5);
    const gx = k.garisX.jenis === "median" ? med(titik.map((t) => t.x)) : k.garisX.nilai;
    const gy = k.garisY.jenis === "median" ? med(titik.map((t) => t.y)) : k.garisY.nilai;
    const idx = (t: any) => (t.x >= gx ? (t.y >= gy ? 0 : 1) : (t.y >= gy ? 2 : 3));
    const hitung = [0, 0, 0, 0];
    for (const t of titik) { t.q = idx(t); hitung[t.q]++; }
    return { k, ux, uy, ug, titik, gx, gy, hitung };
  }, [orangTampil, perUnit, satuanKuadran, konfig]);  // eslint-disable-line react-hooks/exhaustive-deps

  const gambarKuadran = useCallback((root: any, am5: any) => {
    const { k, ux, uy, ug, titik, gx, gy } = kuadran;
    const chart = root.container.children.push(am5xy.XYChart.new(root, {
      panX: false, panY: false, wheelX: "none", wheelY: "none", paddingLeft: 0,
    }));
    const opsi = (u: Ukuran) => ({
      ...(u.satuan === "persen" ? { min: 0, max: 100, strictMinMax: true, numberFormat: "#'%'" } : {}),
      ...(u.satuan === "skor" ? { min: 0, max: 5.5, strictMinMax: true } : {}),
    });
    const sumbuX = chart.xAxes.push(am5xy.ValueAxis.new(root, { ...opsi(ux), renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 50 }) }));
    const sumbuY = chart.yAxes.push(am5xy.ValueAxis.new(root, { ...opsi(uy), renderer: am5xy.AxisRendererY.new(root, {}) }));
    for (const s of [sumbuX, sumbuY]) {
      s.get("renderer").grid.template.setAll({ strokeDasharray: [2, 3], strokeOpacity: 0.5 });
      s.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(0x94a3b8) });
    }
    sumbuX.children.push(am5.Label.new(root, { text: ux.label, x: am5.p50, centerX: am5.p50, fontSize: 11, fill: am5.color(0x64748b) }));
    sumbuY.children.unshift(am5.Label.new(root, { text: uy.label, rotation: -90, y: am5.p50, centerX: am5.p50, fontSize: 11, fill: am5.color(0x64748b) }));
    const fmtGaris = (u: Ukuran, v: number, jenis: string) =>
      `${jenis === "median" ? "median " : ""}${formatUkuran(u, u.satuan === "persen" ? v / 100 : v)}`;
    const gV = sumbuX.makeDataItem({ value: gx });
    sumbuX.createAxisRange(gV);
    gV.get("grid").setAll({ visible: true, stroke: am5.color(0x94a3b8), strokeOpacity: 0.9, strokeDasharray: [4, 3] });
    gV.get("label").setAll({ text: fmtGaris(ux, gx, k.garisX.jenis), fontSize: 10, fill: am5.color(0x64748b), inside: true, centerY: am5.p100, dy: -4 });
    const gH = sumbuY.makeDataItem({ value: gy });
    sumbuY.createAxisRange(gH);
    gH.get("grid").setAll({ visible: true, stroke: am5.color(0xea580c), strokeOpacity: 0.7, strokeDasharray: [4, 3] });
    gH.get("label").setAll({ text: fmtGaris(uy, gy, k.garisY.jenis), fontSize: 10, fill: am5.color(0xea580c), inside: true, centerY: am5.p100 });
    const pos = [[1, 0], [1, 1], [0, 0], [0, 1]];
    k.nama.forEach((nm, i) => {
      if (!nm) return;
      const [ax, ay] = pos[i];
      chart.plotContainer.children.push(am5.Label.new(root, {
        text: `[bold]${lolos(nm)}[/]`, fontSize: 12, fill: am5.color(WARNA_KUADRAN[i]),
        x: ax ? am5.percent(99) : am5.percent(1), centerX: ax ? am5.p100 : am5.p0,
        y: ay ? am5.percent(98) : am5.percent(2), centerY: ay ? am5.p100 : am5.p0,
        background: am5.RoundedRectangle.new(root, { fill: am5.color(0xffffff), fillOpacity: 0.8 }),
        paddingLeft: 8, paddingRight: 8, paddingTop: 3, paddingBottom: 3,
      }));
    });
    const seri = chart.series.push(am5xy.LineSeries.new(root, { xAxis: sumbuX, yAxis: sumbuY, valueXField: "x", valueYField: "y" }));
    seri.strokes.template.set("forceHidden", true);
    const maksN = Math.max(1e-9, ...titik.map((p: any) => p.n));
    const tipQ = tipPutih(root, am5);
    const kecil = satuanKuadran === "orang";
    seri.bullets.push((_r: any, _s: any, di: any) => {
      const d = di.dataContext;
      const c = am5.Circle.new(root, {
        radius: (kecil ? 3 : 6) + (kecil ? 5 : 16) * Math.sqrt(Math.max(0, d.n) / maksN),
        fill: am5.color(WARNA_KUADRAN[d.q]), fillOpacity: 0.55, stroke: am5.color(0xffffff), strokeWidth: 1.5,
        cursorOverStyle: "pointer", tooltip: tipQ,
        tooltipText: `[bold]${lolos(d.nama)}[/]\n${lolos(d.sub)}\n${lolos(ux.label)} [bold]${d.tx}[/]\n${lolos(uy.label)} [bold]${d.ty}[/]` +
                     (ug ? `\n${lolos(ug.label)} ${d.tn}` : ""),
      });
      c.states.create("hover", { fillOpacity: 0.95, scale: 1.15 });
      return am5.Bullet.new(root, { sprite: c });
    });
    if (!kecil) {
      seri.bullets.push((_r: any, _s: any, di: any) => am5.Bullet.new(root, {
        sprite: am5.Label.new(root, {
          text: di.dataContext.nama, fontSize: 10, fill: am5.color(0x334155), centerX: am5.p50, centerY: am5.p100, dy: -10,
          populateText: false, oversizedBehavior: "truncate", maxWidth: 110,
        }),
      }));
    }
    seri.data.setAll(titik);
    chart.appear(500, 50);
  }, [kuadran, satuanKuadran]);

  /* ---------- Susunan kartu sesuai master ---------- */
  const tinggiBaris = (n: number) => Math.max(220, n * 34 + 70);
  const kunci = `${area}|${jabatan}|${JSON.stringify(konfig)}`;
  const urutan = ["ev_heat", "ev_corong", "ev_konversi", "ev_kotak", "ev_kuadran"]
    .filter((x) => K(x)?.tampil).sort((a, b) => K(a).urutan - K(b).urutan);
  if (!urutan.length) return null;

  const kartu: Record<string, React.ReactNode> = {
    ev_heat: (
      <article key="ev_heat" className="card an-kartu ic-lebar">
        <Kepala ikon="table" judul={`${K("ev_heat").judul}: ${labelUnit} × ${K("ev_heat").konfigurasi.mode === "indikator" ? "indikator" : "ukuran"}`}
          desk={K("ev_heat").deskripsi + (K("ev_heat").konfigurasi.mode === "indikator" && !jabatan ? " Pilih satu jabatan agar indikatornya sebanding." : "")} />
        <div className="an-isi">
          <AmChart gambar={gambarHeatA} tinggi={tinggiBaris(heatA.baris.length)} kunci={"h" + kunci}
                   kosong={!heatA.isi.length} pesanKosong="Belum ada data untuk pilihan ini." />
        </div>
        {heatA.catatan && <div className="an-kaki"><span>Titik terlemah: <b className="teks-bad">{heatA.catatan}</b></span>
          <span className="an-kaki-lbl">{heatA.baris.length} {labelUnit} · {heatA.kolom.length} kolom</span></div>}
      </article>
    ),
    ev_corong: (
      <article key="ev_corong" className="card an-kartu ic-setengah">
        <Kepala ikon="layers" judul={K("ev_corong").judul} desk={K("ev_corong").deskripsi} />
        <div className="an-isi">
          <AmChart gambar={gambarCorong} tinggi={330} kunci={"c" + kunci} kosong={!corong[0]?.nilai}
                   pesanKosong="Belum ada data LKH untuk pilihan ini." />
        </div>
        <div className="ic-angka">
          {ubinKonversi.map(({ u, v, n }) => {
            const beda = v !== null && n !== null && u.satuan === "persen" ? v - n : null;
            const buruk = beda !== null && (u.arah === "naik" ? beda < 0 : beda > 0);
            return (
              <div key={u.kode} title={u.ket}>
                <span>{u.label}</span>
                <b className="num">{formatUkuran(u, v)}</b>
                {!perArea && beda !== null && (
                  <em className={buruk ? "turun" : "naik"}>{beda >= 0 ? "+" : "−"}{(Math.abs(beda) * 100).toFixed(1)} poin vs nasional</em>
                )}
              </div>
            );
          })}
        </div>
      </article>
    ),
    ev_konversi: (
      <article key="ev_konversi" className="card an-kartu ic-setengah">
        <Kepala ikon="chart" judul={`${K("ev_konversi").judul} per ${labelUnit}`} desk={K("ev_konversi").deskripsi} />
        <div className="an-isi">
          <AmChart gambar={gambarHeatB} tinggi={tinggiBaris(heatB.baris.length)} kunci={"k" + kunci}
                   kosong={!heatB.isi.length} pesanKosong="Belum ada data untuk pilihan ini." />
        </div>
      </article>
    ),
    ev_kotak: (
      <article key="ev_kotak" className="card an-kartu ic-lebar">
        <Kepala ikon="users" judul={`${K("ev_kotak").judul}: ${kotak.u.label} per ${labelUnit}`} desk={K("ev_kotak").deskripsi} />
        <div className="an-isi">
          <AmChart gambar={gambarKotak} tinggi={360} kunci={"b" + kunci} kosong={!kotak.unit.length}
                   pesanKosong="Belum ada data untuk pilihan ini." />
        </div>
        {kotak.lebar && <div className="an-kaki"><span>Paling tidak merata: <b>{kotak.lebar.unit}</b> ({kotak.lebar.n} orang).</span>
          <span className="an-kaki-lbl">{kotak.titik.length} collector</span></div>}
      </article>
    ),
    ev_kuadran: (
      <article key="ev_kuadran" className="card an-kartu ic-lebar">
        <Kepala ikon="target" judul={`${K("ev_kuadran").judul}`}
          desk={`${kuadran.ux.label} (datar) vs ${kuadran.uy.label} (tegak). ${K("ev_kuadran").deskripsi}`}
          aksi={
            <div className="wz-segmen an-segmen" role="radiogroup" aria-label="Satuan kuadran">
              {([["unit", `Per ${labelUnit}`], ["orang", "Per collector"]] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={satuanKuadran === v}
                        className={satuanKuadran === v ? "on" : ""} onClick={() => setSatuanKuadran(v)}>{l}</button>
              ))}
            </div>
          } />
        <div className="an-isi">
          <AmChart gambar={gambarKuadran} tinggi={420} kunci={"q" + kunci + satuanKuadran} kosong={!kuadran.titik.length}
                   pesanKosong="Belum ada data untuk kedua sumbu di pilihan ini." />
        </div>
        <div className="ic-kuadran">
          {kuadran.k.nama.map((nm, i) => nm && (
            <span key={i}><i style={{ background: CSS_KUADRAN[i] }} />{nm} <b>{kuadran.hitung[i]}</b></span>
          ))}
        </div>
      </article>
    ),
  };

  return (
    <section className="ic">
      <div className="ic-kepala">
        <div>
          <span className="ic-eyebrow">Evaluasi collector</span>
          <h2>Di mana lemahnya, tahap mana yang bocor, dan siapa yang perlu dibina</h2>
          <p>Nasional dibandingkan per area; pilih sebuah area untuk turun ke tingkat cabang. Rasio dihitung dari total, bukan rata-rata rasio, supaya cabang kecil tidak berbobot sama.</p>
        </div>
        <div className="ic-saring">
          <label><span>Cakupan</span>
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value={NASIONAL}>Nasional (per area)</option>
              {daftarArea.map((a) => <option key={a} value={a}>{rapi(a)}</option>)}
            </select>
          </label>
          <label><span>Jabatan</span>
            <select value={jabatan} onChange={(e) => setJabatan(e.target.value)}>
              <option value="">Semua jabatan</option>
              {daftarJabatan.map(([j, n]) => <option key={j} value={j}>{j} · {n}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="ic-grid">{urutan.map((x) => kartu[x])}</div>
    </section>
  );
}
