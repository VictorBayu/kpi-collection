"use client";

import { useCallback, useMemo, useState } from "react";
import { DIAGRAM, type Konfig } from "@/lib/diagram-katalog";
import AmChart from "@/components/AmChart";
import Pilih from "@/components/Pilih";
import Ikon from "@/components/Ikon";
import Link from "next/link";

type Komposisi = {
  label: string;
  jabatan: string;
  orang: number;
  kpi4: number;
  kpi3: number;
  bawah: number;
  skorRata: number;
  persenBawah: number;
};
type Radar = {
  indikator: string;
  skorRata: number;
  orang: number;
  cabang: number;
  skorMin: number;
  skorMaks: number;
};
type Area = { area: string; skorRata: number; orang: number; bawah: number };
type Tren = {
  periode: string;
  skorRata: number;
  orang: number;
  bawah: number;
  insentif: number;
  persenBawah: number;
};
type Rinci = { nama: string; orang: number };
type Sebaran = {
  pita: number; label: string; orang: number; persen: number;
  area: Rinci[]; cabang: Rinci[]; jmlArea: number; jmlCabang: number;
  areaSemua: Rinci[]; cabangSemua: Rinci[];
};
type Cabang = {
  cabang: string;
  skorRata: number;
  orang: number;
  bawah: number;
  peringkat: number;
  peringkatLalu: number | null;
  geser: number | null;
  skorLalu: number | null;
};
type Biaya = {
  cabang: string;
  skorRata: number;
  orang: number;
  insentif: number;
  perOrang: number;
};

type Props = {
  konfig?: Record<string, Konfig>;
  komposisi: Komposisi[];
  radar: Radar[];
  radarPerJabatan: Record<string, Radar[]>;
  jabatan: { jabatan: string; orang: number }[];
  area: Area[];
  tren: Tren[];
  sebaran: Sebaran[];
  ujung: {
    terbaik: Cabang[]; terburuk: Cabang[];
    jumlahCabang: number; adaPembanding: boolean;
  };
  biaya: Biaya[];
  /** Periode aktif, dioper ke tautan "Lihat semua cabang". */
  periode?: string;
  /** Lima cabang prioritas pemulihan (skor terendah, data ≥ 3 orang). */
  prioritas?: { cabang: string; area: string; skorRata: number; orang: number; bawah: number }[];
  jumlahCabangSemua?: number;
  ringkas?: { karyawan: number; bawah: number; persenBawah: number };
};

const HIJAU = 0x059669,
  BIRU = 0x4f46e5,
  MERAH = 0xdc2626;
const warnaSkor = (v: number) => (v >= 4 ? HIJAU : v < 3 ? MERAH : BIRU);

const BULAN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];
const labelPeriode = (iso: string) => {
  const [th, bl] = iso.split("-");
  return `${BULAN[Number(bl) - 1] ?? bl} ${th.slice(2)}`;
};

/** amCharts memakai [kurung siku] sebagai penanda format kaya — nama
 *  cabang/area yang kebetulan memuat karakter itu perlu di-escape dulu. */
const lolos = (t: string) => t.replace(/\[/g, "[[");
/** Palet kategorikal tumpukan sebaran: delapan warna berbeda jelas, tanpa
 *  merah/hijau (dua warna itu sudah bermakna skor di grafik lain). */
const PALET_SEBARAN = ["#4f46e5", "#0ea5e9", "#14b8a6", "#f59e0b", "#d946ef", "#64748b", "#84cc16", "#f97316"];
const WARNA_LAIN = "#cbd5e1";
/** "AREA JATIM-BALI-NUSRA" → "Jatim-Bali-Nusra" agar legenda dan tooltip tidak berteriak. */
const rapiNama = (t: string) =>
  t.replace(/^AREA\s+/i, "").toLowerCase().replace(/(^|[\s\-(/])([a-z])/g, (_m, a, b) => a + b.toUpperCase());

declare const am5xy: any;
declare const am5radar: any;

/**
 * Dasbor analitik KPI.
 *
 * Disusun mengikuti urutan pertanyaan yang biasanya diajukan berturut-turut:
 * ke mana arahnya (tren), seperti apa sebarannya, siapa yang bermasalah
 * (jabatan, area, cabang), indikator apa penyebabnya, dan apakah uang yang
 * dikeluarkan sepadan.
 */
export default function AnalitikClient({
  komposisi,
  radar,
  radarPerJabatan,
  jabatan,
  area,
  tren,
  sebaran,
  ujung,
  biaya,
  periode,
  prioritas = [],
  jumlahCabangSemua = 0,
  ringkas,
  konfig = {},
}: Props) {
  // Master Pengaturan Diagram: judul/deskripsi bawaan kode dipakai bila
  // admin belum mengubahnya; diagram yang dimatikan tidak digambar.
  const J = (kode: string, asli: string) => {
    const c = konfig[kode], d = DIAGRAM.find((x) => x.kode === kode);
    return c && d && c.judul !== d.judul ? c.judul : asli;
  };
  const D = (kode: string, asli: string) => (konfig[kode]?.deskripsi ? konfig[kode].deskripsi : asli);
  const T = (kode: string) => konfig[kode]?.tampil ?? true;
  const [jabatanRadar, setJabatanRadar] = useState("");
  const [urutKomposisi, setUrutKomposisi] = useState<
    "bawah" | "skor" | "orang"
  >("bawah");
  const [semuaJabatan, setSemuaJabatan] = useState(false);
  const [rinciSebaran, setRinciSebaran] = useState<"area" | "cabang">("area");

  const radarTampil = useMemo(
    () => (jabatanRadar ? (radarPerJabatan[jabatanRadar] ?? []) : radar),
    [jabatanRadar, radar, radarPerJabatan],
  );

  const komposisiUrut = useMemo(() => {
    const d = komposisi.slice();
    if (urutKomposisi === "bawah")
      d.sort((a, b) => b.persenBawah - a.persenBawah || a.skorRata - b.skorRata);
    else if (urutKomposisi === "skor")
      d.sort((a, b) => a.skorRata - b.skorRata);
    else d.sort((a, b) => b.orang - a.orang);
    return d; // batang HTML dibaca dari atas: yang paling perlu dilihat duluan
  }, [komposisi, urutKomposisi]);

  /* ---------------------------------------------------------------
     Tren skor: garis skor + batang jumlah orang di bawah KPI 3
     --------------------------------------------------------------- */
  const gambarTren = useCallback(
    (root: any, am5: any) => {
      const data = tren.map((t) => ({ ...t, label: labelPeriode(t.periode) }));

      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: false,
          panY: false,
          wheelX: "none",
          wheelY: "none",
          layout: root.verticalLayout,
        }),
      );
      chart.set("cursor", am5xy.XYCursor.new(root, { behavior: "none" }));

      const sumbuX = chart.xAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "label",
          renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }),
          tooltip: am5.Tooltip.new(root, {}),
        }),
      );
      sumbuX.data.setAll(data);

      const sumbuKiri = chart.yAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          max: 5,
          strictMinMax: true,
          renderer: am5xy.AxisRendererY.new(root, {}),
        }),
      );
      const sumbuKanan = chart.yAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          renderer: am5xy.AxisRendererY.new(root, { opposite: true }),
        }),
      );

      const batang = chart.series.push(
        am5xy.ColumnSeries.new(root, {
          name: "Di bawah KPI 3",
          xAxis: sumbuX,
          yAxis: sumbuKanan,
          valueYField: "bawah",
          categoryXField: "label",
        }),
      );
      // Tooltip digabung di sini saja, bukan dipecah ke garis juga: area
      // batang jauh lebih lebar dan gampang dituju kursor daripada garis
      // yang cuma seutas piksel, dan dua tooltip terpisah yang kebetulan
      // muncul bersamaan gampang bertumpuk dan saling menutupi tulisan.
      batang.columns.template.setAll({
        fill: am5.color(MERAH),
        stroke: am5.color(MERAH),
        fillOpacity: 0.18,
        strokeOpacity: 0,
        width: am5.percent(46),
        tooltipText:
          "[bold]{label}[/]\nSkor rata-rata: [bold]{skorRata}[/]\n" +
          "{orang} karyawan · {bawah} di bawah KPI 3 ({persenBawah}%)\n" +
          "Insentif: Rp {insentif.formatNumber('#,###')}",
      });
      batang.data.setAll(data);

      const garis = chart.series.push(
        am5xy.LineSeries.new(root, {
          name: "Skor rata-rata",
          xAxis: sumbuX,
          yAxis: sumbuKiri,
          valueYField: "skorRata",
          categoryXField: "label",
          stroke: am5.color(BIRU),
          // Tanpa tooltip sendiri — sudah digabung ke tooltip batang di
          // atas, yang areanya jauh lebih mudah dituju kursor.
        }),
      );
      garis.strokes.template.setAll({ strokeWidth: 3 });
      garis.bullets.push(() =>
        am5.Bullet.new(root, {
          sprite: am5.Circle.new(root, {
            radius: 5,
            fill: am5.color(BIRU),
            stroke: am5.color(0xffffff),
            strokeWidth: 2,
          }),
        }),
      );
      garis.data.setAll(data);

      chart.set("scrollbarX", undefined);
      garis.appear(700);
      batang.appear(700);
      chart.appear(700, 100);
    },
    [tren],
  );

  /* ---------------------------------------------------------------
     Radar indikator — atau batang bila indikatornya terlalu sedikit
     --------------------------------------------------------------- */
  const gambarRadar = useCallback(
    (root: any, am5: any) => {
      const data = radarTampil.map((r) => ({
        indikator: r.indikator,
        skor: r.skorRata,
        acuan: 3,
        orang: r.orang,
        cabang: r.cabang,
        min: r.skorMin,
        maks: r.skorMaks,
      }));

      const isiTooltip =
        "[bold]{categoryX}[/]\nSkor rata-rata: [bold]{skor}[/]\n" +
        "Rentang {min}–{maks}\n{orang} orang · {cabang} cabang";

      const chart = root.container.children.push(
        am5radar.RadarChart.new(root, {
          panX: false,
          panY: false,
          wheelX: "none",
          wheelY: "none",
          radius: am5.percent(74),
          innerRadius: am5.percent(20),
        }),
      );

      const sumbuX = chart.xAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "indikator",
          renderer: am5radar.AxisRendererCircular.new(root, {
            minGridDistance: 26,
          }),
          tooltip: am5.Tooltip.new(root, {}),
        }),
      );
      sumbuX.get("renderer").labels.template.setAll({
        fontSize: 11,
        textType: "adjusted",
        radius: 8,
      });
      sumbuX.data.setAll(data);

      const sumbuY = chart.yAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          max: 5,
          strictMinMax: true,
          renderer: am5radar.AxisRendererRadial.new(root, {}),
        }),
      );
      sumbuY.get("renderer").labels.template.setAll({ fontSize: 10 });

      const acuan = chart.series.push(
        am5radar.RadarLineSeries.new(root, {
          name: "Ambang KPI 3",
          xAxis: sumbuX,
          yAxis: sumbuY,
          valueYField: "acuan",
          categoryXField: "indikator",
          stroke: am5.color(0x94a3b8),
        }),
      );
      acuan.strokes.template.setAll({
        strokeWidth: 1,
        strokeDasharray: [4, 3],
      });
      acuan.data.setAll(data);

      const seri = chart.series.push(
        am5radar.RadarLineSeries.new(root, {
          name: "Skor rata-rata",
          xAxis: sumbuX,
          yAxis: sumbuY,
          valueYField: "skor",
          categoryXField: "indikator",
          stroke: am5.color(BIRU),
          fill: am5.color(BIRU),
          tooltip: am5.Tooltip.new(root, { labelText: isiTooltip }),
        }),
      );
      seri.strokes.template.setAll({ strokeWidth: 2 });
      seri.fills.template.setAll({ visible: true, fillOpacity: 0.18 });
      // Tooltip dipasang di titik, bukan di seri: tooltip tingkat-seri pada
      // RadarLineSeries hanya muncul bila ada RadarCursor, jadi selama ini
      // menyorot titik tidak memunculkan apa-apa.
      const tipTitik = am5.Tooltip.new(root, { getFillFromSprite: false, autoTextColor: false });
      tipTitik.get("background").setAll({ fill: am5.color(0xffffff), stroke: am5.color(0xe2e8f0), fillOpacity: 1 });
      tipTitik.label.setAll({ fill: am5.color(0x0f172a), fontSize: 12 });
      seri.bullets.push(() => {
        const titik = am5.Circle.new(root, {
          radius: 5,
          fill: seri.get("fill"),
          stroke: am5.color(0xffffff),
          strokeWidth: 1.5,
          cursorOverStyle: "pointer",
          tooltip: tipTitik,
          tooltipText:
            "[bold]{indikator}[/]\nSkor rata-rata: [bold]{skor.formatNumber('#.00')}[/]\n" +
            "Rentang {min.formatNumber('#.00')}–{maks.formatNumber('#.00')}\n{orang} orang · {cabang} cabang",
        });
        titik.states.create("hover", { scale: 1.5 });
        return am5.Bullet.new(root, { sprite: titik });
      });
      seri.data.setAll(data);
      seri.appear(700);
      chart.appear(700, 100);
    },
    [radarTampil],
  );

  /**
   * Batang pengganti radar.
   *
   * Radar butuh minimal tiga sumbu untuk membentuk bidang; dengan satu atau
   * dua indikator bentuknya jadi garis yang menyesatkan. Jabatan semacam
   * itu tetap perlu terlihat, jadi digambar sebagai batang biasa alih-alih
   * disembunyikan.
   */
  const gambarRadarBatang = useCallback(
    (root: any, am5: any) => {
      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: false,
          panY: false,
          wheelX: "none",
          wheelY: "none",
        }),
      );

      const sumbuY = chart.yAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "indikator",
          renderer: am5xy.AxisRendererY.new(root, { minGridDistance: 20 }),
        }),
      );
      sumbuY.get("renderer").labels.template.setAll({ fontSize: 11 });
      sumbuY.data.setAll(radarTampil);

      const sumbuX = chart.xAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          max: 5,
          strictMinMax: true,
          renderer: am5xy.AxisRendererX.new(root, {}),
        }),
      );

      const seri = chart.series.push(
        am5xy.ColumnSeries.new(root, {
          xAxis: sumbuX,
          yAxis: sumbuY,
          valueXField: "skorRata",
          categoryYField: "indikator",
          tooltip: am5.Tooltip.new(root, {}),
        }),
      );
      seri.columns.template.setAll({
        height: am5.percent(58),
        cornerRadiusBR: 4,
        cornerRadiusTR: 4,
        tooltipText:
          "[bold]{categoryY}[/]\nSkor rata-rata: [bold]{valueX}[/]\n" +
          "Rentang {skorMin}–{skorMaks}\n{orang} orang · {cabang} cabang",
      });
      seri.columns.template.adapters.add("fill", (_f: any, t: any) =>
        am5.color(warnaSkor(t.dataItem?.get("valueX") ?? 0)),
      );
      seri.columns.template.adapters.add("stroke", (_s: any, t: any) =>
        am5.color(warnaSkor(t.dataItem?.get("valueX") ?? 0)),
      );
      seri.data.setAll(radarTampil);

      // Garis ambang KPI 3 supaya batang punya acuan, sama seperti di radar.
      const jangkar = sumbuX.createAxisRange(sumbuX.makeDataItem({ value: 3 }));
      jangkar.get("grid").setAll({
        stroke: am5.color(0x94a3b8),
        strokeWidth: 1,
        strokeDasharray: [4, 3],
        strokeOpacity: 1,
      });
      jangkar
        .get("label")
        .setAll({ text: "KPI 3", fontSize: 10, fill: am5.color(0x64748b) });

      seri.appear(700);
      chart.appear(700, 100);
    },
    [radarTampil],
  );

  /* --------------------------------------------------------------- */
  const gambarArea = useCallback(
    (root: any, am5: any) => {
      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: false,
          panY: false,
          wheelX: "none",
          wheelY: "none",
        }),
      );

      const sumbuY = chart.yAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "area",
          renderer: am5xy.AxisRendererY.new(root, { minGridDistance: 18 }),
        }),
      );
      sumbuY.get("renderer").labels.template.setAll({ fontSize: 11 });
      sumbuY.data.setAll(area);

      const sumbuX = chart.xAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          max: 5,
          strictMinMax: true,
          renderer: am5xy.AxisRendererX.new(root, {}),
        }),
      );

      const seri = chart.series.push(
        am5xy.ColumnSeries.new(root, {
          xAxis: sumbuX,
          yAxis: sumbuY,
          valueXField: "skorRata",
          categoryYField: "area",
          tooltip: am5.Tooltip.new(root, {}),
        }),
      );
      seri.columns.template.setAll({
        height: am5.percent(62),
        cornerRadiusBR: 4,
        cornerRadiusTR: 4,
        tooltipText:
          "[bold]{categoryY}[/]\nSkor rata-rata: [bold]{valueX}[/]\n" +
          "{orang} karyawan · {bawah} di bawah KPI 3",
      });
      seri.columns.template.adapters.add("fill", (_f: any, t: any) =>
        am5.color(warnaSkor(t.dataItem?.get("valueX") ?? 0)),
      );
      seri.columns.template.adapters.add("stroke", (_s: any, t: any) =>
        am5.color(warnaSkor(t.dataItem?.get("valueX") ?? 0)),
      );
      seri.data.setAll(area);
      seri.appear(700);
      chart.appear(700, 100);
    },
    [area],
  );

  /* --------------------------------------------------------------- */
  /* Sebaran skor: tiap batang membawa rincian siapa yang mengisinya.
     Sebuah gunung di 1,5–2,0 hanya berguna kalau langsung terlihat bahwa
     isinya satu-dua cabang tertentu, bukan merata se-Indonesia — maka
     rinciannya dibangun sekali di sini dan dititipkan ke tooltip. */
  // Kelompok tumpukan: semua area (maks. 8) atau 8 cabang terbesar, sisanya
  // digabung "lainnya" — supaya tab Per Area dan Per Cabang benar-benar
  // menampilkan bentuk yang berbeda, bukan hanya beda isi tooltip.
  const kelompokSebaran = useMemo(() => {
    const MAKS = 8;
    const tot = new Map<string, number>();
    for (const s of sebaran)
      for (const r of rinciSebaran === "area" ? s.areaSemua ?? [] : s.cabangSemua ?? [])
        tot.set(r.nama, (tot.get(r.nama) ?? 0) + r.orang);
    const urut = [...tot.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
    const atas = urut.length > MAKS + 1 ? urut.slice(0, MAKS) : urut;
    const lain = urut.length > atas.length ? `${urut.length - atas.length} ${rinciSebaran} lain` : null;
    const legenda = [
      ...atas.map((n, i) => ({ nama: rapiNama(n), warna: PALET_SEBARAN[i % PALET_SEBARAN.length], total: tot.get(n) ?? 0 })),
      ...(lain ? [{ nama: lain, warna: WARNA_LAIN, total: urut.slice(atas.length).reduce((a, n) => a + (tot.get(n) ?? 0), 0) }] : []),
    ];
    return { atas, lain, legenda };
  }, [sebaran, rinciSebaran]);

  const sebaranSiap = useMemo(() => {
    const kunci = rinciSebaran === "area" ? "area" : "cabang";
    return sebaran.map((s) => {
      const daftar = kunci === "area" ? s.area : s.cabang;
      const jml = kunci === "area" ? s.jmlArea : s.jmlCabang;
      const lebar = Math.max(0, ...daftar.map((r) => rapiNama(r.nama).length));
      // Rich-text amCharts (bukan HTML — tooltip bawaannya dirender sebagai
      // SVG, jadi "labelHTML" pada Tooltip diam-diam tidak menggambar apa
      // pun). Satu petunjuk hanya satu arahan format per kurung — mencoba
      // "[bold fontSize:13px]" (dua arahan sekaligus) membuat pengurai
      // gagal diam-diam dan seluruh label tidak tampil sama sekali.
      const baris = daftar
        .map((r) => `${lolos(rapiNama(r.nama)).padEnd(lebar, " ")}   [bold]${r.orang}[/]`)
        .join("\n");
      const sisa =
        jml > daftar.length
          ? `\n+${jml - daftar.length} ${kunci} lain`
          : "";
      const nilai: Record<string, number> = {};
      const semua = (kunci === "area" ? s.areaSemua : s.cabangSemua) ?? [];
      let sisaLain = s.orang;
      kelompokSebaran.atas.forEach((n, i) => {
        const v = semua.find((r) => r.nama === n)?.orang ?? 0;
        nilai["g" + i] = v; sisaLain -= v;
      });
      if (kelompokSebaran.lain) nilai.glain = Math.max(0, sisaLain);
      return {
        ...s,
        ...nilai,
        tip:
          `[bold]Skor ${s.label}[/]\n` +
          `${s.orang} karyawan · ${s.persen}% dari total\n\n` +
          `${(kunci === "area" ? "AREA" : "CABANG")} TERBANYAK\n` +
          `${baris || "—"}${sisa}`,
      };
    });
  }, [sebaran, rinciSebaran, kelompokSebaran]);

  const gambarSebaran = useCallback(
    (root: any, am5: any) => {
      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: false,
          panY: false,
          wheelX: "none",
          wheelY: "none",
        }),
      );

      const sumbuX = chart.xAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "label",
          renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 24 }),
        }),
      );
      sumbuX.get("renderer").labels.template.setAll({ fontSize: 10 });
      sumbuX.data.setAll(sebaranSiap);

      const sumbuY = chart.yAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          renderer: am5xy.AxisRendererY.new(root, {}),
        }),
      );

      const petunjuk = am5.Tooltip.new(root, {
        getFillFromSprite: false,
        autoTextColor: false,
      });
      petunjuk.get("background").setAll({
        fill: am5.color(0xffffff),
        stroke: am5.color(0xe2e8f0),
        fillOpacity: 1,
      });
      petunjuk.label.setAll({
        fill: am5.color(0x0f172a),
        fontSize: 12,
      });

      // Pita di bawah ambang KPI 3 diberi latar merah tipis — makna skor
      // tetap terbaca walau warna batang kini dipakai untuk area/cabang.
      const bawah = sebaranSiap.filter((d) => d.pita < 3);
      if (bawah.length) {
        const rentang = sumbuX.makeDataItem({ category: bawah[0].label, endCategory: bawah[bawah.length - 1].label });
        sumbuX.createAxisRange(rentang);
        rentang.get("axisFill").setAll({ visible: true, fill: am5.color(0xef4444), fillOpacity: 0.05 });
        rentang.get("grid").set("forceHidden", true);
      }
      sumbuY.get("renderer").grid.template.setAll({ strokeDasharray: [2, 3], strokeOpacity: 0.08 });
      sumbuY.get("renderer").labels.template.setAll({ fontSize: 10, fill: am5.color(0x94a3b8) });
      sumbuX.get("renderer").grid.template.set("forceHidden", true);
      sumbuX.get("renderer").labels.template.setAll({ fill: am5.color(0x64748b), paddingTop: 6 });

      const grup = kelompokSebaran.legenda.map((g, i) => ({
        f: i < kelompokSebaran.atas.length ? "g" + i : "glain", nama: g.nama, warna: g.warna,
      }));
      let seriAtas: any = null;
      grup.forEach((g) => {
        const seri = chart.series.push(
          am5xy.ColumnSeries.new(root, {
            name: g.nama,
            xAxis: sumbuX,
            yAxis: sumbuY,
            valueYField: g.f,
            categoryXField: "label",
            stacked: true,
            fill: am5.color(g.warna),
            stroke: am5.color(0xffffff),
            tooltip: petunjuk,
          }),
        );
        // Tooltip di templat kolom: tooltip tingkat-seri pada ColumnSeries
        // sering tidak terpicu saat kolom disorot.
        seri.columns.template.setAll({
          width: am5.percent(62),
          strokeWidth: 1.5,
          strokeOpacity: 1,
          fillOpacity: 0.9,
          tooltipText: `[bold]${lolos(g.nama)}[/]  {valueY} orang\n\n{tip}`,
          tooltipY: 0,
        });
        seri.columns.template.states.create("hover", { fillOpacity: 1 });
        seri.data.setAll(sebaranSiap);
        seri.appear(600);
        seriAtas = seri;
      });
      // Total di atas tiap batang: pembaca tidak perlu menjumlah potongan.
      if (seriAtas) {
        seriAtas.bullets.push(() =>
          am5.Bullet.new(root, {
            locationY: 1,
            sprite: am5.Label.new(root, {
              text: "{orang}", centerX: am5.p50, centerY: am5.p100, populateText: true,
              fontSize: 11, fontWeight: "600", fill: am5.color(0x334155), paddingBottom: 4,
            }),
          }),
        );
      }
      chart.appear(600, 100);
    },
    [sebaranSiap, kelompokSebaran],
  );

  /* --------------------------------------------------------------- */
  const gambarBiaya = useCallback(
    (root: any, am5: any) => {
      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: false,
          panY: false,
          wheelX: "none",
          wheelY: "none",
        }),
      );

      const sumbuX = chart.xAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          max: 5,
          strictMinMax: true,
          renderer: am5xy.AxisRendererX.new(root, {}),
        }),
      );
      const sumbuY = chart.yAxes.push(
        am5xy.ValueAxis.new(root, {
          min: 0,
          renderer: am5xy.AxisRendererY.new(root, {}),
          numberFormat: "#a",
        }),
      );

      const seri = chart.series.push(
        am5xy.LineSeries.new(root, {
          xAxis: sumbuX,
          yAxis: sumbuY,
          valueXField: "skorRata",
          valueYField: "perOrang",
        }),
      );
      // Hanya titik, tanpa garis penghubung: urutan datanya tidak berarti apa-apa.
      seri.strokes.template.setAll({ strokeOpacity: 0 });

      // Tooltip dipasang pada bulatannya, bukan pada serinya. Tooltip di
      // level seri mengikuti posisi kursor sepanjang sumbu dan menampilkan
      // titik terdekat menurut sumbu X saja — pada sebaran, titik itu
      // hampir selalu bukan titik yang benar-benar ditunjuk, sehingga
      // keterangannya tidak cocok dengan yang dilihat.
      seri.bullets.push(() => {
        const titik = am5.Circle.new(root, {
          radius: 6,
          fillOpacity: 0.7,
          strokeOpacity: 0,
          fill: am5.color(BIRU),
          tooltipText:
            "[bold]{cabang}[/]\nSkor rata-rata: [bold]{skorRata}[/]\n" +
            "Insentif per orang: Rp {perOrang.formatNumber('#,###')}\n" +
            "Total insentif: Rp {insentif.formatNumber('#,###')}\n{orang} karyawan",
        });
        // Titik yang ditunjuk dibesarkan dan dipertegas: di gerombolan yang
        // rapat, tooltip saja tidak cukup memberi tahu itu milik titik mana.
        titik.states.create("hover", {
          radius: 9,
          fillOpacity: 1,
          strokeOpacity: 1,
          stroke: am5.color(0xffffff),
          strokeWidth: 2,
        });
        return am5.Bullet.new(root, { sprite: titik });
      });
      seri.data.setAll(biaya);

      // Garis ambang KPI 3: pemisah antara "layak dibayar" dan "perlu ditanya".
      const jangkar = sumbuX.createAxisRange(sumbuX.makeDataItem({ value: 3 }));
      jangkar.get("grid").setAll({
        stroke: am5.color(MERAH),
        strokeWidth: 1,
        strokeDasharray: [4, 3],
        strokeOpacity: 0.8,
      });
      jangkar
        .get("label")
        .setAll({ text: "KPI 3", fontSize: 10, fill: am5.color(MERAH) });

      // Sengaja tanpa XYCursor: garis bantunya menarik tooltip mengikuti
      // sumbu, bukan titik yang ditunjuk, dan itu justru yang bikin
      // keterangannya tidak cocok dengan titik yang dilihat.
      seri.appear(700);
      chart.appear(700, 100);
    },
    [biaya],
  );

  const terlemah = radarTampil[0];
  const terkuat = radarTampil[radarTampil.length - 1];
  const radarCukup = radarTampil.length >= 3;

  // Kalimat ringkas di kaki tiap grafik — dihitung dari data yang sama
  // dengan grafiknya, supaya pembaca yang hanya memindai tetap menangkap
  // pesan utamanya tanpa harus membaca sumbu.
  const puncakSebaran = sebaran.reduce<Sebaran | null>((m, b) => (!m || b.orang > m.orang ? b : m), null);
  const totalSebaran = sebaran.reduce((n, b) => n + b.orang, 0);
  const areaBawah = area.filter((a) => a.skorRata < 3).length;
  const areaTerendah = area.slice().sort((a, b) => a.skorRata - b.skorRata)[0];
  const medianPerOrang = (() => {
    const v = biaya.map((b) => b.perOrang).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  })();
  const anomali = biaya.filter((b) => b.skorRata < 3 && b.perOrang > medianPerOrang).length;
  const trenAkhir = tren[tren.length - 1];
  const trenSebelum = tren[tren.length - 2];
  const arahTren = trenAkhir && trenSebelum ? trenAkhir.skorRata - trenSebelum.skorRata : null;
  const fmt2 = (v: number) => v.toFixed(2).replace(".", ",");
  const radarLemah = radar.slice().sort((a, b) => a.skorRata - b.skorRata)[0];

  return (
    <>
      {/* --- tren (7 kolom) + komposisi jabatan (5 kolom) --- */}
      <div className="an-utama">
        {T("tren") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="chart"
            judul={J("tren", "Tren skor dan beban perbaikan")}
            desk={D("tren", "Garis indigo: skor rata-rata nasional. Batang merah: jumlah karyawan di bawah KPI 3. Arahnya lebih penting daripada angka satu bulan.")}
            aksi={<span className="an-legenda"><i className="bad" /> &lt; KPI 3 (batang) <i className="accent" /> Rata-rata (garis)</span>}
          />
          <div className="an-isi">
            <AmChart
              gambar={gambarTren}
              tinggi={300}
              kunci="tren"
              kosong={tren.length < 2}
              pesanKosong="Tren butuh minimal dua periode. Grafik ini akan terisi sendiri seiring bertambahnya bulan."
            />
          </div>
          {arahTren !== null && (
            <div className="an-kaki">
              <span>
                Skor rata-rata periode terakhir <b className="num">{fmt2(trenAkhir.skorRata)}</b>{" "}
                <span className={"an-arah " + (arahTren > 0 ? "naik" : arahTren < 0 ? "turun" : "")}>
                  {arahTren > 0 ? "▲" : arahTren < 0 ? "▼" : "–"} {fmt2(Math.abs(arahTren))}
                </span>{" "}
                dibanding bulan sebelumnya
                {trenSebelum && <>; beban perbaikan {trenSebelum.bawah.toLocaleString("id-ID")} → <b className="num">{trenAkhir.bawah.toLocaleString("id-ID")}</b> orang</>}.
              </span>
              <span className="an-kaki-lbl">{tren.length} periode</span>
            </div>
          )}
        </section>
        )}

        {/* Komposisi sebagai batang HTML, bukan grafik amCharts: di kolom
            sempit label jabatan pada sumbu kiri memakan separuh lebar, dan
            angka persen per bagian justru yang paling ingin dibaca. */}
        {T("komposisi") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="users"
            judul={J("komposisi", "Komposisi per jabatan")}
            desk={D("komposisi", "Proporsi pencapaian dalam persen, supaya jabatan besar dan kecil dibandingkan tingkat masalahnya — bukan ukurannya.")}
            aksi={
              <div className="an-pilih">
                <Pilih
                  nilai={urutKomposisi}
                  cari={false}
                  onPilih={(v) => setUrutKomposisi(v as typeof urutKomposisi)}
                  opsi={[
                    { nilai: "bawah", label: "Urut: paling bermasalah" },
                    { nilai: "skor", label: "Urut: skor terendah" },
                    { nilai: "orang", label: "Urut: jumlah orang" },
                  ]}
                />
              </div>
            }
          />
          <div className="an-isi">
            {!komposisiUrut.length ? (
              <p className="an-kosong">Belum ada data KPI di periode ini.</p>
            ) : (
              <ul className="an-komposisi">
                {(semuaJabatan ? komposisiUrut : komposisiUrut.slice(0, 6)).map((k) => {
                  const total = k.bawah + k.kpi3 + k.kpi4 || 1;
                  const pct = (n: number) => (n / total) * 100;
                  const nada = k.persenBawah >= 50 ? "bad" : k.persenBawah >= 25 ? "warn" : "good";
                  return (
                    <li key={k.jabatan}>
                      <div className="an-komposisi-atas">
                        <span className="an-komposisi-nama"><i className={nada} />{k.label}</span>
                        <span className={"an-komposisi-status num " + nada}>
                          {Math.round(k.persenBawah)}% {nada === "bad" ? "kritis" : nada === "warn" ? "waspada" : "sehat"}
                        </span>
                      </div>
                      <div className="an-komposisi-bilah"
                           title={`${k.bawah} di bawah KPI 3 · ${k.kpi3} KPI 3 · ${k.kpi4} KPI 4 ke atas`}>
                        {k.bawah > 0 && <span className="bad" style={{ width: pct(k.bawah) + "%" }}>{pct(k.bawah) >= 18 && `${pct(k.bawah).toFixed(0)}%`}</span>}
                        {k.kpi3 > 0 && <span className="accent" style={{ width: pct(k.kpi3) + "%" }}>{pct(k.kpi3) >= 18 && `${pct(k.kpi3).toFixed(0)}%`}</span>}
                        {k.kpi4 > 0 && <span className="good" style={{ width: pct(k.kpi4) + "%" }}>{pct(k.kpi4) >= 18 && `${pct(k.kpi4).toFixed(0)}%`}</span>}
                      </div>
                      <div className="an-komposisi-bawah">
                        <span>{k.orang.toLocaleString("id-ID")} orang dinilai</span>
                        <span className="num">Skor rata-rata {fmt2(k.skorRata)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {komposisiUrut.length > 6 && (
              <button type="button" className="an-lagi" onClick={() => setSemuaJabatan(!semuaJabatan)}>
                {semuaJabatan ? "Tampilkan 6 teratas" : `Tampilkan semua ${komposisiUrut.length} jabatan`}
              </button>
            )}
          </div>
          <div className="an-kaki an-legenda-kaki">
            <span className="an-legenda"><i className="bad" /> Di bawah KPI 3 <i className="accent" /> KPI 3 <i className="good" /> KPI 4 ke atas</span>
          </div>
        </section>
        )}
      </div>

      {/* --- intervensi (4 kolom) + prioritas pemulihan (8 kolom) --- */}
      <div className="an-utama balik">
        <section className="card an-kartu an-intervensi">
          <div className="an-intervensi-isi">
            <span className={"an-intervensi-tanda " + (ringkas && ringkas.persenBawah >= 50 ? "bad" : ringkas && ringkas.persenBawah >= 25 ? "warn" : "good")}>
              <Ikon nama={ringkas && ringkas.persenBawah >= 25 ? "alert" : "checkCircle"} ukuran={16} />
              {ringkas && ringkas.persenBawah >= 50 ? "Intervensi diperlukan" : ringkas && ringkas.persenBawah >= 25 ? "Perlu diawasi" : "Relatif sehat"}
            </span>
            <h3>Kepatuhan target KPI</h3>
            <p>
              {ringkas ? (
                <>Sebanyak <b>{ringkas.persenBawah}% karyawan</b> ({ringkas.bawah.toLocaleString("id-ID")} dari {ringkas.karyawan.toLocaleString("id-ID")}) belum mencapai skor minimal 3,00 di periode ini.</>
              ) : "Ringkasan kepatuhan belum tersedia."}
            </p>
            <ul>
              {komposisiUrut[0] && urutKomposisi === "bawah" && (
                <li>
                  <Ikon nama="users" ukuran={16} />
                  <span><b>Jabatan paling bermasalah</b>{komposisiUrut[0].label} — {Math.round(komposisiUrut[0].persenBawah)}% di bawah KPI 3</span>
                </li>
              )}
              {radarLemah && (
                <li>
                  <Ikon nama="target" ukuran={16} />
                  <span><b>Indikator terlemah nasional</b>{radarLemah.indikator} — skor rata-rata {fmt2(radarLemah.skorRata)}</span>
                </li>
              )}
              {areaTerendah && (
                <li>
                  <Ikon nama="network" ukuran={16} />
                  <span><b>Area terendah</b>{areaTerendah.area} — skor rata-rata {fmt2(areaTerendah.skorRata)}</span>
                </li>
              )}
            </ul>
          </div>
          <div className="an-intervensi-aksi">
            <Link className="btn primary" href={`/admin/analitik/cabang${periode ? `?periode=${periode}` : ""}`}>
              <Ikon nama="building" ukuran={16} /> Buka prioritas pemulihan cabang
            </Link>
            <Link className="btn ghost" href="/admin/tracing">
              <Ikon nama="search" ukuran={16} /> Telusuri satu NIK
            </Link>
          </div>
        </section>

        {T("intervensi") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="building"
            judul={J("intervensi", `Prioritas pemulihan cabang (${prioritas.length} terendah)`)}
            desk={D("intervensi", "Cabang dengan skor rata-rata terendah dari yang berisi tiga karyawan atau lebih — urutan yang sama dengan daftar lengkapnya.")}
            aksi={<Link className="an-tautan" href={`/admin/analitik/cabang${periode ? `?periode=${periode}` : ""}`}>
              Lihat semua {jumlahCabangSemua} cabang <Ikon nama="arrowRight" ukuran={14} />
            </Link>}
          />
          <div className="tabel-scroll"><table className="an-tabel">
            <thead>
              <tr>
                <th>Cabang</th>
                <th>Area</th>
                <th className="r">Orang</th>
                <th className="r">&lt; KPI 3</th>
                <th className="r">Skor</th>
                <th className="c">Status</th>
              </tr>
            </thead>
            <tbody>
              {prioritas.map((c) => {
                const st = c.skorRata < 3 ? ["bad", "Audit segera"] : c.skorRata < 3.5 ? ["warn", "Peringatan"] : ["good", "Stabil"];
                return (
                  <tr key={c.cabang}>
                    <td><b>{c.cabang}</b></td>
                    <td className="faint">{c.area}</td>
                    <td className="r num faint">{c.orang}</td>
                    <td className={"r num" + (c.bawah > 0 ? " teks-bad" : " faint")}>
                      {c.bawah > 0 ? `${c.bawah} (${Math.round((c.bawah / (c.orang || 1)) * 100)}%)` : "—"}
                    </td>
                    <td className="r">
                      <span className={"skorpill num " + (c.skorRata >= 4 ? "hi" : c.skorRata < 3 ? "lo" : "mid")}>
                        {fmt2(c.skorRata)}
                      </span>
                    </td>
                    <td className="c"><span className={"an-status " + st[0]}>{st[1]}</span></td>
                  </tr>
                );
              })}
              {!prioritas.length && (
                <tr><td colSpan={6} className="empty">Belum cukup data cabang.</td></tr>
              )}
            </tbody>
          </table></div>
          <div className="an-kaki">
            <span>Menampilkan {prioritas.length} dari {jumlahCabangSemua} cabang.</span>
            <span className="an-kaki-lbl">Audit segera &lt; 3,00 · Peringatan &lt; 3,50</span>
          </div>
        </section>
        )}
      </div>

      <div className="grafik-dua an-dua">
        {/* --- radar indikator --- */}
        {T("radar") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="target"
            judul={J("radar", "Kekuatan indikator")}
            desk={D("radar", "Skor rata-rata tiap indikator. Garis putus-putus adalah ambang KPI 3 — yang jatuh di dalamnya lemah secara menyeluruh, bukan cuma di satu cabang.")}
            aksi={
              <div className="an-pilih lebar">
                <Pilih
                  nilai={jabatanRadar}
                  onPilih={setJabatanRadar}
                  opsi={[
                    { nilai: "", label: "Semua jabatan (nasional)" },
                    ...jabatan.map((j) => ({
                      nilai: j.jabatan,
                      label: j.jabatan,
                      ket: `${j.orang} orang`,
                    })),
                  ]}
                />
              </div>
            }
          />
          <div className="an-isi">
            <AmChart
              gambar={radarCukup ? gambarRadar : gambarRadarBatang}
              tinggi={
                radarCukup ? 400 : Math.max(160, radarTampil.length * 60 + 80)
              }
              kunci={`radar-${jabatanRadar}-${radarCukup}`}
              kosong={!radarTampil.length}
              pesanKosong="Belum ada indikator dengan skor di periode ini."
            />
          </div>
          {radarTampil.length > 0 && (
            <div className="an-kaki">
              <span>
                {radarTampil.length === 1 ? (
                  <>
                    Jabatan ini hanya punya satu indikator:{" "}
                    <b className="teks-bad">{terlemah.indikator}</b> ({terlemah.skorRata}).
                  </>
                ) : (
                  <>
                    Paling lemah <b className="teks-bad">{terlemah.indikator}</b> ({terlemah.skorRata}),
                    paling kuat <b className="teks-accent">{terkuat.indikator}</b> ({terkuat.skorRata}).
                    {!radarCukup &&
                      " Ditampilkan sebagai batang karena radar butuh minimal tiga indikator."}
                  </>
                )}
              </span>
              <span className="an-kaki-lbl">{radarTampil.length} indikator</span>
            </div>
          )}
        </section>
        )}

        {/* --- sebaran skor --- */}
        {T("sebaran") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="chart"
            judul={J("sebaran", "Persebaran skor karyawan")}
            desk={D("sebaran", "Rata-rata menyembunyikan bentuk. Warna batang menunjukkan asal karyawan per area atau per cabang — arahkan kursor untuk rinciannya.")}
            aksi={
              <div className="wz-segmen an-segmen" role="radiogroup" aria-label="Rincian sebaran">
                {(["area", "cabang"] as const).map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={rinciSebaran === v}
                          className={rinciSebaran === v ? "on" : ""} onClick={() => setRinciSebaran(v)}>
                    Per {v}
                  </button>
                ))}
              </div>
            }
          />
          <div className="an-isi">
            <AmChart
              gambar={gambarSebaran}
              tinggi={320}
              kunci={"sebaran-" + rinciSebaran}
              kosong={!sebaran.length}
              pesanKosong="Belum ada data skor di periode ini."
            />
            {sebaran.length > 0 && (
              <ul className="an-lgs" aria-label={`Warna per ${rinciSebaran}`}>
                {kelompokSebaran.legenda.map((g) => (
                  <li key={g.nama}><i style={{ background: g.warna }} />{g.nama}<span className="num">{g.total}</span></li>
                ))}
                <li className="an-lgs-ambang"><i />Di bawah ambang KPI 3</li>
              </ul>
            )}
          </div>
          {puncakSebaran && (
            <div className="an-kaki">
              <span>
                Konsentrasi terbesar: <b className={puncakSebaran.pita < 3 ? "teks-bad" : "teks-accent"}>{puncakSebaran.orang} orang</b>{" "}
                di rentang {puncakSebaran.label}.
              </span>
              <span className="an-kaki-lbl num">Total {totalSebaran.toLocaleString("id-ID")} orang</span>
            </div>
          )}
        </section>
        )}
      </div>

      <div className="grafik-dua an-dua">
        {/* --- per area --- */}
        {T("area") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="network"
            judul={J("area", "Skor rata-rata per area")}
            desk={D("area", "Kalau radar menjawab indikator apa yang lemah, ini menjawab di mana lemahnya.")}
            aksi={<span className="an-kaki-lbl">{area.length} area</span>}
          />
          <div className="an-isi">
            <AmChart
              gambar={gambarArea}
              tinggi={Math.max(280, area.length * 40)}
              kunci="area"
              kosong={!area.length}
              pesanKosong="Belum ada data area di periode ini."
            />
          </div>
          {area.length > 0 && (
            <div className="an-kaki">
              <span>
                {areaBawah === area.length
                  ? <>Semua {area.length} area masih di bawah ambang <b className="teks-bad">KPI 3</b>.</>
                  : areaBawah > 0
                    ? <><b className="teks-bad">{areaBawah} dari {area.length} area</b> di bawah KPI 3; terendah {areaTerendah.area} ({fmt2(areaTerendah.skorRata)}).</>
                    : <>Semua area sudah di atas ambang KPI 3.</>}
              </span>
            </div>
          )}
        </section>
        )}

        {/* --- biaya vs skor --- */}
        {T("biaya") && (
        <section className="card an-kartu">
          <KepalaGrafik
            ikon="wallet"
            judul={J("biaya", "Insentif per orang dibanding skor")}
            desk={D("biaya", "Satu titik satu cabang. Titik di kiri-atas — insentif tinggi tapi skor di bawah ambang — adalah yang paling perlu ditanyakan.")}
            aksi={<span className="an-legenda"><i className="accent bulat" /> 1 titik = 1 cabang</span>}
          />
          <div className="an-isi">
            <AmChart
              gambar={gambarBiaya}
              tinggi={320}
              kunci="biaya"
              kosong={biaya.length < 2}
              pesanKosong="Butuh minimal dua cabang berisi tiga karyawan atau lebih."
            />
          </div>
          {biaya.length >= 2 && (
            <div className="an-kaki">
              <span>
                Kuadran kiri-atas: <b className={anomali ? "teks-bad" : "teks-accent"}>{anomali ? `${anomali} cabang` : "tidak ada cabang"}</b>{" "}
                dengan skor di bawah KPI 3 tapi insentif per orang di atas median.
              </span>
            </div>
          )}
        </section>
        )}
      </div>

      {/* --- ujung cabang --- */}
      {T("ujung") && (
      <div className="grafik-dua an-dua">
        <section className="card an-kartu">
          <KepalaGrafik
            judul="Cabang perlu perhatian"
            desk={`Skor terendah dari ${ujung.jumlahCabang} cabang berisi tiga karyawan atau lebih.${ujung.adaPembanding ? " Panah hijau berarti peringkatnya membaik sejak bulan lalu." : ""}`}
            aksi={<><span className="an-tag bad">Kritis</span><Link className="btn ghost sm" href={`/admin/analitik/cabang${periode ? `?periode=${periode}` : ""}`}>Lihat semua cabang</Link></>}
          />
          <TabelCabang data={ujung.terburuk} adaPembanding={ujung.adaPembanding} />
        </section>
        <section className="card an-kartu">
          <KepalaGrafik
            judul="Cabang terbaik"
            desk={`Yang pantas ditiru — dan ditanya apa yang mereka lakukan berbeda.${ujung.adaPembanding ? " Yang turun tajam justru paling perlu ditanyai." : ""}`}
            aksi={<span className="an-tag info">Benchmark</span>}
          />
          <TabelCabang data={ujung.terbaik} adaPembanding={ujung.adaPembanding} />
        </section>
      </div>
      )}
    </>
  );
}

function KepalaGrafik({ ikon, judul, desk, aksi }: {
  ikon?: string; judul: string; desk: string; aksi?: React.ReactNode;
}) {
  return (
    <div className="an-kepala">
      <div className="an-kepala-teks">
        <h3>{ikon && <Ikon nama={ikon} ukuran={17} />}{judul}</h3>
        <p>{desk}</p>
      </div>
      {aksi && <div className="an-kepala-aksi">{aksi}</div>}
    </div>
  );
}

/**
 * Peringkat cabang beserta pergerakannya sejak bulan lalu.
 *
 * Peringkat tunggal hanya memberi tahu posisi, bukan arah — dan arah adalah
 * yang menentukan tindakan. Cabang buncit yang naik lima tangga sedang
 * berhasil memperbaiki diri; cabang teratas yang turun lima tangga sedang
 * kehilangan sesuatu. Keduanya tampak sama kalau hanya peringkatnya
 * yang ditampilkan.
 */
function TabelCabang({
  data,
  adaPembanding,
}: {
  data: Cabang[];
  adaPembanding: boolean;
}) {
  return (
    <div className="tabel-scroll"><table className="an-tabel">
      <thead>
        <tr>
          <th style={{ width: 34 }} className="r">
            #
          </th>
          <th>Cabang</th>
          {adaPembanding && (
            <th className="r" style={{ width: 78 }}>
              vs bln lalu
            </th>
          )}
          <th className="r">Orang</th>
          <th className="r">&lt; KPI 3</th>
          <th className="r">Skor</th>
        </tr>
      </thead>
      <tbody>
        {data.map((c) => (
          <tr key={c.cabang}>
            <td className="r num faint">{c.peringkat}</td>
            <td>
              <b>{c.cabang}</b>
            </td>
            {adaPembanding && (
              <td className="r">
                <Gerak geser={c.geser} lalu={c.peringkatLalu} />
              </td>
            )}
            <td className="r num faint">{c.orang}</td>
            <td className={"r num" + (c.bawah > 0 ? " teks-bad" : " faint")}>{c.bawah > 0 ? c.bawah : "—"}</td>
            <td className="r">
              <span
                className={
                  "skorpill num " +
                  (c.skorRata >= 4 ? "hi" : c.skorRata < 3 ? "lo" : "mid")
                }
              >
                {c.skorRata.toFixed(2).replace(".", ",")}
              </span>
            </td>
          </tr>
        ))}
        {!data.length && (
          <tr>
            <td colSpan={adaPembanding ? 6 : 5} className="empty">
              Belum cukup data cabang.
            </td>
          </tr>
        )}
      </tbody>
    </table></div>
  );
}

function Gerak({ geser, lalu }: { geser: number | null; lalu: number | null }) {
  if (geser === null || lalu === null)
    return (
      <span className="gerak baru" title="Belum masuk peringkat bulan lalu">
        baru
      </span>
    );
  if (geser === 0)
    return (
      <span className="gerak tetap" title={`Tetap di peringkat ${lalu}`}>
        ─ tetap
      </span>
    );
  const naik = geser > 0;
  return (
    <span
      className={"gerak " + (naik ? "naik" : "turun")}
      title={`Bulan lalu peringkat ${lalu}, sekarang ${lalu - geser}`}
    >
      {naik ? "▲" : "▼"}
      {Math.abs(geser)}
    </span>
  );
}
