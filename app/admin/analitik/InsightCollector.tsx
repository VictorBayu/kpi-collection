"use client";

import { useCallback, useMemo, useState } from "react";
import AmChart from "@/components/AmChart";
import Ikon from "@/components/Ikon";
import type { SelHeat, Collector, LkhOrang } from "@/lib/analitik-collector";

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

export default function InsightCollector({ sel, collector, lkh }: { sel: SelHeat[]; collector: Collector[]; lkh: LkhOrang[] }) {
  const daftarArea = useMemo(() => [...new Set(collector.map((c) => c.area))].sort(), [collector]);
  const daftarJabatan = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of collector) m.set(c.jabatan, (m.get(c.jabatan) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [collector]);

  const [area, setArea] = useState(NASIONAL);
  const [jabatan, setJabatan] = useState(daftarJabatan[0]?.[0] ?? "");
  const [satuanKuadran, setSatuanKuadran] = useState<"unit" | "orang">("unit");

  const perArea = area === NASIONAL;
  const unitOf = useCallback((x: { area: string; cabang: string }) => (perArea ? x.area : x.cabang), [perArea]);
  const labelUnit = perArea ? "area" : "cabang";
  const dalamCakupan = useCallback((x: { area: string }) => perArea || x.area === area, [perArea, area]);

  const orangTampil = useMemo(
    () => collector.filter((c) => dalamCakupan(c) && (!jabatan || c.jabatan === jabatan)),
    [collector, dalamCakupan, jabatan]);
  const nikTampil = useMemo(() => new Set(orangTampil.map((c) => c.nik)), [orangTampil]);
  const lkhTampil = useMemo(
    () => lkh.filter((l) => dalamCakupan(l) && (!jabatan || nikTampil.has(l.nik))),
    [lkh, dalamCakupan, jabatan, nikTampil]);

  /* ---------- 1. Heatmap unit × indikator ---------- */
  const heat = useMemo(() => {
    const m = new Map<string, { jml: number; n: number }>();
    const kolomSet = new Map<string, number>();
    for (const s of sel) {
      if (!dalamCakupan(s) || (jabatan && s.jabatan !== jabatan)) continue;
      const k = unitOf(s) + "\u0000" + s.indikator;
      const v = m.get(k) ?? { jml: 0, n: 0 };
      v.jml += s.skor * s.orang; v.n += s.orang; m.set(k, v);
      kolomSet.set(s.indikator, (kolomSet.get(s.indikator) ?? 0) + s.orang);
    }
    const kolom = [...kolomSet.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => k);
    const rata = new Map<string, { jml: number; n: number }>();
    const isi: Sel[] = [];
    for (const [k, v] of m) {
      const [u, ind] = k.split("\u0000");
      if (!kolom.includes(ind)) continue;
      const skor = v.jml / v.n;
      const r = rata.get(u) ?? { jml: 0, n: 0 }; r.jml += skor; r.n += 1; rata.set(u, r);
      isi.push({
        baris: rapi(u), kolom: ind, nilai: skor, t: tSkor(skor), teks: f2(skor), redup: v.n < N_KECIL,
        tip: `[bold]${lolos(rapi(u))}[/]\n${lolos(ind)}\nSkor rata-rata [bold]${f2(skor)}[/] · ${v.n} orang` +
             (v.n < N_KECIL ? "\n[fontStyle:italic]Sampel kecil — baca hati-hati[/]" : ""),
      });
    }
    const baris = [...rata.entries()].sort((a, b) => a[1].jml / a[1].n - b[1].jml / b[1].n).map(([u]) => rapi(u));
    const terlemah = isi.filter((x) => !x.redup).sort((a, b) => a.nilai - b.nilai)[0];
    return { baris, kolom, isi, terlemah };
  }, [sel, dalamCakupan, jabatan, unitOf]);

  const gambarHeatSkor = useCallback((root: any, am5: any) =>
    gambarHeat(root, am5, heat.baris, heat.kolom, heat.isi), [heat]);

  /* ---------- 2. Corong LKH + konversi per unit ---------- */
  const TAHAP = [
    { k: "cakupan", label: "Cakupan kunjungan", hit: (s: any) => bagi(s.dikunjungi, s.ditugaskan), ket: "dikunjungi ÷ ditugaskan" },
    { k: "bertemu", label: "Bertemu debitur/pasangan", hit: (s: any) => bagi(s.bertemu, s.dikunjungi), ket: "bertemu ÷ dikunjungi" },
    { k: "ptp", label: "Janji bayar (PTP)", hit: (s: any) => bagi(s.ptp, s.dikunjungi), ket: "PTP ÷ dikunjungi" },
    { k: "tepat", label: "PTP ditepati", hit: (s: any) => bagi(s.ptpTepat, s.ptpTempo), ket: "bayar ≤ janji+3 hari ÷ PTP jatuh tempo" },
    { k: "bayar", label: "Bayar setelah kunjungan", hit: (s: any) => bagi(s.bayar, s.dikunjungi), ket: "bayar ÷ dikunjungi" },
  ];
  const jumlah = (xs: LkhOrang[]) => xs.reduce((a, l) => ({
    ditugaskan: a.ditugaskan + l.ditugaskan, dikunjungi: a.dikunjungi + l.dikunjungi, kunjungan: a.kunjungan + l.kunjungan,
    bertemu: a.bertemu + l.bertemu, ptp: a.ptp + l.ptp, ptpTempo: a.ptpTempo + l.ptpTempo, ptpTepat: a.ptpTepat + l.ptpTepat,
    bayar: a.bayar + l.bayar, orang: a.orang + 1,
  }), { ditugaskan: 0, dikunjungi: 0, kunjungan: 0, bertemu: 0, ptp: 0, ptpTempo: 0, ptpTepat: 0, bayar: 0, orang: 0 });

  const corong = useMemo(() => {
    const total = jumlah(lkhTampil);
    const nasional = jumlah(lkh);
    const perUnit = new Map<string, LkhOrang[]>();
    for (const l of lkhTampil) { const u = unitOf(l); if (!perUnit.has(u)) perUnit.set(u, []); perUnit.get(u)!.push(l); }
    const unit = [...perUnit.entries()].map(([u, xs]) => ({ u, s: jumlah(xs) }))
      .sort((a, b) => (bagi(a.s.bayar, a.s.dikunjungi) ?? 0) - (bagi(b.s.bayar, b.s.dikunjungi) ?? 0));
    const isi: Sel[] = [];
    for (const { u, s } of unit) for (const t of TAHAP) {
      const v = t.hit(s), acuan = t.hit(nasional);
      if (v === null) continue;
      const rasio = acuan ? v / acuan : 1;
      isi.push({
        baris: rapi(u), kolom: t.label, nilai: v, t: Math.max(-1, Math.min(1, (rasio - 1) / 0.5)), teks: pct(v),
        redup: s.orang < N_KECIL,
        tip: `[bold]${lolos(rapi(u))}[/] · ${s.orang} collector\n${t.label}: [bold]${pct(v)}[/]\n` +
             `Nasional ${acuan === null ? "—" : pct(acuan)} (${t.ket})`,
      });
    }
    return { total, nasional, unit: unit.map((x) => rapi(x.u)), isi };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lkhTampil, lkh, unitOf]);

  const gambarCorong = useCallback((root: any, am5: any) => {
    const t = corong.total;
    const data = [
      { tahap: "Ditugaskan", nilai: t.ditugaskan, warna: 0x4f46e5 },
      { tahap: "Dikunjungi", nilai: t.dikunjungi, warna: 0x6366f1 },
      { tahap: "Bertemu debitur/pasangan", nilai: t.bertemu, warna: 0x818cf8 },
      { tahap: "Janji bayar (PTP)", nilai: t.ptp, warna: 0x0ea5e9 },
      { tahap: "Bayar setelah kunjungan", nilai: t.bayar, warna: 0x14b8a6 },
    ].map((d, i, arr) => ({
      ...d,
      ket: i === 0 ? "100%" : `${pct(d.nilai / Math.max(1, arr[0].nilai))} dari ditugaskan`,
    }));
    const chart = root.container.children.push(am5percent.SlicedChart.new(root, { layout: root.verticalLayout }));
    const seri = chart.series.push(am5percent.FunnelSeries.new(root, {
      valueField: "nilai", categoryField: "tahap", orientation: "vertical", bottomRatio: 0.35, alignLabels: false,
    }));
    seri.slices.template.setAll({
      cornerRadius: 6, strokeOpacity: 0, templateField: "gaya",
      tooltipText: "[bold]{category}[/]\n{value} kontrak · {ket}",
    });
    seri.slices.template.adapters.add("fill", (_f: any, s: any) => am5.color(s.dataItem?.dataContext?.warna ?? 0x4f46e5));
    seri.links.template.setAll({ height: 6, fillOpacity: 0 });
    seri.labels.template.setAll({ text: "{category}  [bold]{value}[/]", fontSize: 11, fill: am5.color(0xffffff), textAlign: "center" });
    seri.ticks.template.set("forceHidden", true);
    seri.data.setAll(data);
    seri.appear(600);
  }, [corong]);

  const gambarKonversi = useCallback((root: any, am5: any) =>
    gambarHeat(root, am5, corong.unit, TAHAP.map((t) => t.label), corong.isi),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [corong]);

  /* ---------- 3. Box plot skor collector per unit ---------- */
  const kotak = useMemo(() => {
    const m = new Map<string, Collector[]>();
    for (const c of orangTampil) { const u = unitOf(c); if (!m.has(u)) m.set(u, []); m.get(u)!.push(c); }
    const unit = [...m.entries()].map(([u, xs]) => {
      const v = xs.map((x) => x.skor).sort((a, b) => a - b);
      const q1 = kuartil(v, 0.25), q3 = kuartil(v, 0.75), med = kuartil(v, 0.5), iqr = q3 - q1;
      const bawahK = v.find((x) => x >= q1 - 1.5 * iqr) ?? v[0];
      const atasK = [...v].reverse().find((x) => x <= q3 + 1.5 * iqr) ?? v[v.length - 1];
      const bawah3 = v.filter((x) => x < 3).length;
      return {
        unit: rapi(u), q1, q3, med, min: bawahK, max: atasK, n: v.length,
        tip: `[bold]${lolos(rapi(u))}[/] · ${v.length} orang\nMedian [bold]${f2(med)}[/] · Q1–Q3 ${f2(q1)}–${f2(q3)}\n` +
             `${bawah3} orang (${pct(bawah3 / v.length)}) di bawah KPI 3`,
      };
    }).sort((a, b) => a.med - b.med);
    let acak = 7;
    const rnd = () => ((acak = (acak * 9301 + 49297) % 233280) / 233280);
    const titik = orangTampil.map((c) => ({
      unit: rapi(unitOf(c)), skor: c.skor, jx: 0.22 + rnd() * 0.56,
      tip: `[bold]${lolos(c.nama)}[/]\n${c.nik} · ${lolos(rapi(c.cabang))}\nSkor KPI [bold]${f2(c.skor)}[/]`,
    }));
    const lebarTerbesar = unit.slice().sort((a, b) => (b.q3 - b.q1) - (a.q3 - a.q1))[0];
    return { unit, titik, lebarTerbesar };
  }, [orangTampil, unitOf]);

  const gambarKotak = useCallback((root: any, am5: any) => {
    const chart = root.container.children.push(am5xy.XYChart.new(root, {
      panX: false, panY: false, wheelX: "none", wheelY: "none", paddingLeft: 0,
    }));
    const sumbuX = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
      categoryField: "unit", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 10 }),
    }));
    sumbuX.get("renderer").labels.template.setAll({
      fontSize: 10, rotation: kotak.unit.length > 8 ? -40 : 0, centerY: am5.p50,
      centerX: kotak.unit.length > 8 ? am5.p100 : am5.p50, oversizedBehavior: "truncate", maxWidth: 120,
    });
    sumbuX.get("renderer").grid.template.set("forceHidden", true);
    sumbuX.data.setAll(kotak.unit);
    const sumbuY = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, max: 5.5, strictMinMax: true, renderer: am5xy.AxisRendererY.new(root, {}),
    }));
    sumbuY.get("renderer").grid.template.setAll({ strokeDasharray: [2, 3], strokeOpacity: 0.5 });
    sumbuY.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(0x94a3b8) });
    const ambang = sumbuY.makeDataItem({ value: 0, endValue: 3 });
    sumbuY.createAxisRange(ambang);
    ambang.get("axisFill").setAll({ visible: true, fill: am5.color(0xea580c), fillOpacity: 0.04 });
    ambang.get("grid").set("forceHidden", true);
    const garis3 = sumbuY.makeDataItem({ value: 3 });
    sumbuY.createAxisRange(garis3);
    garis3.get("grid").setAll({ stroke: am5.color(0xea580c), strokeOpacity: 0.6, strokeDasharray: [4, 3], visible: true });
    garis3.get("label").setAll({ text: "KPI 3", fill: am5.color(0xea580c), fontSize: 10, inside: true, centerY: am5.p100 });

    const kotakSeri = chart.series.push(am5xy.CandlestickSeries.new(root, {
      xAxis: sumbuX, yAxis: sumbuY, categoryXField: "unit",
      openValueYField: "q1", valueYField: "q3", lowValueYField: "min", highValueYField: "max",
    }));
    kotakSeri.columns.template.setAll({
      width: am5.percent(46), fill: am5.color(0xe0e7ff), stroke: am5.color(0x6366f1), strokeWidth: 1.4,
      fillOpacity: 0.85, cornerRadiusTL: 4, cornerRadiusTR: 4, cornerRadiusBL: 4, cornerRadiusBR: 4,
      tooltipText: "{tip}", tooltipY: 0,
    });
    kotakSeri.columns.template.states.create("dropFromOpen", { fill: am5.color(0xe0e7ff), stroke: am5.color(0x6366f1) });
    kotakSeri.columns.template.states.create("riseFromOpen", { fill: am5.color(0xe0e7ff), stroke: am5.color(0x6366f1) });
    kotakSeri.data.setAll(kotak.unit);

    const median = chart.series.push(am5xy.LineSeries.new(root, {
      xAxis: sumbuX, yAxis: sumbuY, categoryXField: "unit", valueYField: "med",
    }));
    median.strokes.template.set("forceHidden", true);
    median.bullets.push(() => am5.Bullet.new(root, {
      sprite: am5.Rectangle.new(root, { width: 22, height: 2.5, centerX: am5.p50, centerY: am5.p50, fill: am5.color(0x3730a3) }),
    }));
    median.data.setAll(kotak.unit);

    const titik = chart.series.push(am5xy.LineSeries.new(root, {
      xAxis: sumbuX, yAxis: sumbuY, categoryXField: "unit", valueYField: "skor",
    }));
    titik.strokes.template.set("forceHidden", true);
    titik.bullets.push((_r: any, _s: any, di: any) => {
      const sk = di.dataContext.skor;
      const c = am5.Circle.new(root, {
        radius: 2.6, fillOpacity: 0.55, strokeOpacity: 0,
        fill: am5.color(sk < 3 ? 0xea580c : sk >= 4 ? 0x0d9488 : 0x4f46e5),
        tooltipText: "{tip}", cursorOverStyle: "pointer",
      });
      c.states.create("hover", { scale: 2, fillOpacity: 1 });
      return am5.Bullet.new(root, { locationX: di.dataContext.jx, sprite: c });
    });
    titik.data.setAll(kotak.titik);
    chart.appear(500, 50);
  }, [kotak]);

  /* ---------- 4. Kuadran upaya vs hasil ---------- */
  const kuadran = useMemo(() => {
    const skorNik = new Map(orangTampil.map((c) => [c.nik, c]));
    if (satuanKuadran === "orang") {
      const pts = lkhTampil.filter((l) => skorNik.has(l.nik) && l.ditugaskan > 0).map((l) => {
        const c = skorNik.get(l.nik)!;
        return { x: (l.dikunjungi / l.ditugaskan) * 100, y: c.skor, n: l.ditugaskan, nama: c.nama, sub: `${c.nik} · ${rapi(c.cabang)}`, ukuran: "kontrak" };
      });
      return pts;
    }
    const m = new Map<string, { tugas: number; kunj: number; skor: number; org: number }>();
    for (const l of lkhTampil) {
      const c = skorNik.get(l.nik); if (!c) continue;
      const u = unitOf(c);
      const v = m.get(u) ?? { tugas: 0, kunj: 0, skor: 0, org: 0 };
      v.tugas += l.ditugaskan; v.kunj += l.dikunjungi; v.skor += c.skor; v.org += 1; m.set(u, v);
    }
    return [...m.entries()].filter(([, v]) => v.tugas > 0).map(([u, v]) => ({
      x: (v.kunj / v.tugas) * 100, y: v.skor / v.org, n: v.org, nama: rapi(u), sub: `${v.org} collector · ${v.tugas} kontrak`, ukuran: "orang",
    }));
  }, [orangTampil, lkhTampil, satuanKuadran, unitOf]);

  const medianX = useMemo(() => kuartil(kuadran.map((p) => p.x).sort((a, b) => a - b), 0.5), [kuadran]);
  const hitungKuadran = useMemo(() => {
    const k = { bintang: 0, coaching: 0, efisien: 0, disiplin: 0 };
    for (const p of kuadran) {
      if (p.x >= medianX) { if (p.y >= 3) k.bintang++; else k.coaching++; }
      else { if (p.y >= 3) k.efisien++; else k.disiplin++; }
    }
    return k;
  }, [kuadran, medianX]);

  const gambarKuadran = useCallback((root: any, am5: any) => {
    const chart = root.container.children.push(am5xy.XYChart.new(root, {
      panX: false, panY: false, wheelX: "none", wheelY: "none", paddingLeft: 0,
    }));
    const sumbuX = chart.xAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, max: 100, strictMinMax: true, numberFormat: "#'%'", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 50 }),
    }));
    const sumbuY = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: 0, max: 5.5, strictMinMax: true, renderer: am5xy.AxisRendererY.new(root, {}),
    }));
    for (const s of [sumbuX, sumbuY]) {
      s.get("renderer").grid.template.setAll({ strokeDasharray: [2, 3], strokeOpacity: 0.5 });
      s.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(0x94a3b8) });
    }
    sumbuX.children.push(am5.Label.new(root, { text: "Upaya — cakupan kunjungan (dikunjungi ÷ ditugaskan)", x: am5.p50, centerX: am5.p50, fontSize: 11, fill: am5.color(0x64748b) }));
    sumbuY.children.unshift(am5.Label.new(root, { text: "Hasil — skor KPI", rotation: -90, y: am5.p50, centerX: am5.p50, fontSize: 11, fill: am5.color(0x64748b) }));

    // Latar empat kuadran: garis pembagi = median upaya & ambang KPI 3.
    const latar = [
      { x0: medianX, x1: 100, y0: 3, y1: 5.5, w: 0x0d9488, teks: "Bintang", sub: "upaya tinggi · hasil ≥ KPI 3", ax: 1, ay: 0 },
      { x0: medianX, x1: 100, y0: 0, y1: 3, w: 0xea580c, teks: "Perlu coaching", sub: "rajin, hasil belum terbentuk", ax: 1, ay: 1 },
      { x0: 0, x1: medianX, y0: 3, y1: 5.5, w: 0x4f46e5, teks: "Efisien", sub: "hasil baik dengan upaya rendah", ax: 0, ay: 0 },
      { x0: 0, x1: medianX, y0: 0, y1: 3, w: 0x9f1239, teks: "Perlu disiplin", sub: "jarang mengunjungi, hasil rendah", ax: 0, ay: 1 },
    ];
    for (const q of latar) {
      const rx = sumbuX.makeDataItem({ value: q.x0, endValue: q.x1 });
      sumbuX.createAxisRange(rx);
      rx.get("grid").set("forceHidden", true);
      const ry = sumbuY.makeDataItem({ value: q.y0, endValue: q.y1 });
      sumbuY.createAxisRange(ry);
      ry.get("grid").set("forceHidden", true);
    }
    const garisV = sumbuX.makeDataItem({ value: medianX });
    sumbuX.createAxisRange(garisV);
    garisV.get("grid").setAll({ visible: true, stroke: am5.color(0x94a3b8), strokeOpacity: 0.8, strokeDasharray: [4, 3] });
    garisV.get("label").setAll({ text: `median ${medianX.toFixed(0)}%`, fontSize: 10, fill: am5.color(0x64748b), inside: true, centerY: am5.p100, dy: -4 });
    const garisH = sumbuY.makeDataItem({ value: 3 });
    sumbuY.createAxisRange(garisH);
    garisH.get("grid").setAll({ visible: true, stroke: am5.color(0xea580c), strokeOpacity: 0.7, strokeDasharray: [4, 3] });
    garisH.get("label").setAll({ text: "KPI 3", fontSize: 10, fill: am5.color(0xea580c), inside: true, centerY: am5.p100 });
    for (const q of latar) {
      chart.plotContainer.children.push(am5.Label.new(root, {
        text: `[bold]${q.teks}[/]\n[fontSize:10px]${q.sub}[/]`, fontSize: 12, fill: am5.color(q.w), fillOpacity: 0.85,
        x: q.ax ? am5.percent(99) : am5.percent(1), centerX: q.ax ? am5.p100 : am5.p0,
        y: q.ay ? am5.percent(98) : am5.percent(2), centerY: q.ay ? am5.p100 : am5.p0,
        textAlign: q.ax ? "right" : "left",
        background: am5.RoundedRectangle.new(root, { fill: am5.color(0xffffff), fillOpacity: 0.75 }),
        paddingLeft: 8, paddingRight: 8, paddingTop: 4, paddingBottom: 4,
      }));
    }

    const seri = chart.series.push(am5xy.LineSeries.new(root, {
      xAxis: sumbuX, yAxis: sumbuY, valueXField: "x", valueYField: "y", valueField: "n",
    }));
    seri.strokes.template.set("forceHidden", true);
    const maksN = Math.max(1, ...kuadran.map((p) => p.n));
    seri.bullets.push((_r: any, _s: any, di: any) => {
      const d = di.dataContext;
      const warna = d.x >= medianX ? (d.y >= 3 ? 0x0d9488 : 0xea580c) : (d.y >= 3 ? 0x4f46e5 : 0x9f1239);
      const c = am5.Circle.new(root, {
        radius: satuanKuadran === "orang" ? 3 + 5 * Math.sqrt(d.n / maksN) : 6 + 16 * Math.sqrt(d.n / maksN),
        fill: am5.color(warna), fillOpacity: 0.55, stroke: am5.color(0xffffff), strokeWidth: 1.5,
        cursorOverStyle: "pointer",
        tooltipText: `[bold]${lolos(d.nama)}[/]\n${lolos(d.sub)}\nCakupan kunjungan [bold]${d.x.toFixed(1)}%[/]\nSkor KPI [bold]${f2(d.y)}[/]`,
      });
      c.states.create("hover", { fillOpacity: 0.95, scale: 1.15 });
      return am5.Bullet.new(root, { sprite: c });
    });
    if (satuanKuadran === "unit") {
      seri.bullets.push((_r: any, _s: any, di: any) => am5.Bullet.new(root, {
        sprite: am5.Label.new(root, {
          text: di.dataContext.nama, fontSize: 10, fill: am5.color(0x334155), centerX: am5.p50, centerY: am5.p100, dy: -10,
          populateText: false, oversizedBehavior: "truncate", maxWidth: 110,
        }),
      }));
    }
    seri.data.setAll(kuadran);
    chart.appear(500, 50);
  }, [kuadran, medianX, satuanKuadran]);

  const tinggiBaris = (n: number) => Math.max(220, n * 34 + 70);
  const kunci = `${area}|${jabatan}`;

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

      <div className="ic-grid">
        <article className="card an-kartu ic-lebar">
          <Kepala ikon="table" judul={`Peta kelemahan: ${labelUnit} × indikator`}
            desk={`Warna jingga = di bawah KPI 3, nila = di atas. Baris diurutkan dari ${labelUnit} terlemah. Sel pudar = kurang dari ${N_KECIL} orang.${jabatan ? "" : " Pilih satu jabatan agar indikatornya sebanding."}`} />
          <div className="an-isi">
            <AmChart gambar={gambarHeatSkor} tinggi={tinggiBaris(heat.baris.length)} kunci={"h" + kunci}
                     kosong={!heat.isi.length} pesanKosong="Belum ada skor indikator untuk pilihan ini." />
          </div>
          {heat.terlemah && (
            <div className="an-kaki"><span>Titik terlemah: <b className="teks-bad">{heat.terlemah.baris}</b> di indikator <b>{heat.terlemah.kolom}</b> ({heat.terlemah.teks}).</span>
              <span className="an-kaki-lbl">{heat.baris.length} {labelUnit} · {heat.kolom.length} indikator</span></div>
          )}
        </article>

        <article className="card an-kartu">
          <Kepala ikon="layers" judul="Corong LKH" desk="Dari kontrak yang ditugaskan sampai pembayaran setelah kunjungan, bulan berjalan." />
          <div className="an-isi">
            <AmChart gambar={gambarCorong} tinggi={330} kunci={"c" + kunci} kosong={!corong.total.ditugaskan}
                     pesanKosong="Belum ada data LKH untuk pilihan ini." />
          </div>
          <div className="ic-angka">
            {TAHAP.map((t) => {
              const v = t.hit(corong.total), n = t.hit(corong.nasional);
              const beda = v !== null && n !== null ? v - n : null;
              return (
                <div key={t.k} title={t.ket}>
                  <span>{t.label}</span>
                  <b className="num">{v === null ? "—" : pct(v)}</b>
                  {!perArea && beda !== null && (
                    <em className={beda < 0 ? "turun" : "naik"}>{beda >= 0 ? "+" : "−"}{(Math.abs(beda) * 100).toFixed(1)} poin vs nasional</em>
                  )}
                </div>
              );
            })}
          </div>
        </article>

        <article className="card an-kartu">
          <Kepala ikon="chart" judul={`Konversi tiap tahap per ${labelUnit}`}
            desk="Dibandingkan angka nasional di tahap yang sama: jingga = lebih rendah, nila = lebih tinggi. Kolom dengan jingga paling pekat adalah tahap yang bocor." />
          <div className="an-isi">
            <AmChart gambar={gambarKonversi} tinggi={tinggiBaris(corong.unit.length)} kunci={"k" + kunci}
                     kosong={!corong.isi.length} pesanKosong="Belum ada data LKH untuk pilihan ini." />
          </div>
        </article>

        <article className="card an-kartu ic-lebar">
          <Kepala ikon="users" judul={`Sebaran skor collector per ${labelUnit}`}
            desk="Kotak = 50% collector di tengah, garis tebal = median, tiap titik = satu orang. Kotak tinggi berarti hasil tidak merata — cabang ditopang segelintir orang." />
          <div className="an-isi">
            <AmChart gambar={gambarKotak} tinggi={360} kunci={"b" + kunci} kosong={!kotak.unit.length}
                     pesanKosong="Belum ada skor untuk pilihan ini." />
          </div>
          {kotak.lebarTerbesar && (
            <div className="an-kaki"><span>Paling tidak merata: <b>{kotak.lebarTerbesar.unit}</b> (Q1–Q3 {f2(kotak.lebarTerbesar.q1)}–{f2(kotak.lebarTerbesar.q3)}, {kotak.lebarTerbesar.n} orang).</span>
              <span className="an-kaki-lbl">{orangTampil.length} collector</span></div>
          )}
        </article>

        <article className="card an-kartu ic-lebar">
          <Kepala ikon="target" judul="Kuadran upaya vs hasil"
            desk="Sumbu datar = upaya (cakupan kunjungan LKH), tegak = hasil (skor KPI). Garis pembagi: median upaya dan ambang KPI 3. Ukuran gelembung = jumlah collector atau kontrak."
            aksi={
              <div className="wz-segmen an-segmen" role="radiogroup" aria-label="Satuan kuadran">
                {([["unit", `Per ${labelUnit}`], ["orang", "Per collector"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={satuanKuadran === v}
                          className={satuanKuadran === v ? "on" : ""} onClick={() => setSatuanKuadran(v)}>{l}</button>
                ))}
              </div>
            } />
          <div className="an-isi">
            <AmChart gambar={gambarKuadran} tinggi={420} kunci={"q" + kunci + satuanKuadran} kosong={!kuadran.length}
                     pesanKosong="Butuh data LKH dan skor KPI di periode yang sama." />
          </div>
          <div className="ic-kuadran">
            <span className="q-bintang"><i />Bintang <b>{hitungKuadran.bintang}</b></span>
            <span className="q-coaching"><i />Perlu coaching <b>{hitungKuadran.coaching}</b></span>
            <span className="q-efisien"><i />Efisien <b>{hitungKuadran.efisien}</b></span>
            <span className="q-disiplin"><i />Perlu disiplin <b>{hitungKuadran.disiplin}</b></span>
          </div>
        </article>
      </div>
    </section>
  );
}
