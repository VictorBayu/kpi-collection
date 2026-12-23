/**
 * Katalog & bawaan diagram Dashboard Analitik.
 *
 * Dipakai bersama server (validasi simpan) dan browser (menggambar). Rumus
 * tiap ukuran hanya ada di sini; tabel diagram_setting hanya menyimpan
 * PILIHAN kode ukuran, sehingga admin bisa mengganti sumbu tanpa bisa
 * membuat rumus sembarang. Menambah ukuran baru = menambah satu entri di
 * UKURAN (dan, bila perlu, kolomnya di BarisOrang).
 */

/** Satu baris per collector — bahan semua ukuran evaluasi. */
export type BarisOrang = {
  nik: string;
  nama: string;
  jabatan: string;
  area: string;
  cabang: string;
  skor: number | null;
  insentif: number;
  ditugaskan: number;
  dikunjungi: number;
  kunjungan: number;
  interaksi: number;
  bertemu: number;
  ptp: number;
  ptpTempo: number;
  ptpTepat: number;
  bayar: number;
};

export type Satuan = "skor" | "persen" | "angka" | "rupiah";

export type Ukuran = {
  kode: string;
  label: string;
  satuan: Satuan;
  /** naik = makin besar makin baik; turun = makin kecil makin baik. */
  arah: "naik" | "turun";
  /** rasio: Σpembilang ÷ Σpenyebut · rata: rata-rata per orang · jumlah: Σpembilang */
  agregat: "rasio" | "rata" | "jumlah";
  pembilang: (o: BarisOrang) => number | null;
  penyebut?: (o: BarisOrang) => number;
  ket: string;
  /** Ambang bawaan (mis. KPI 3) bila ukuran punya acuan mutlak. */
  ambang?: number;
};

const ya = (b: boolean) => (b ? 1 : 0);

export const UKURAN: Ukuran[] = [
  {
    kode: "skor",
    label: "Skor KPI",
    satuan: "skor",
    arah: "naik",
    agregat: "rata",
    ambang: 3,
    pembilang: (o) => o.skor,
    ket: "Rata-rata skor KPI per collector",
  },
  {
    kode: "bawah3",
    label: "% di bawah KPI 3",
    satuan: "persen",
    arah: "turun",
    agregat: "rasio",
    pembilang: (o) => (o.skor === null ? null : ya(o.skor < 3)),
    penyebut: (o) => (o.skor === null ? 0 : 1),
    ket: "Collector dengan skor < 3 ÷ collector dinilai",
  },
  {
    kode: "insentif",
    label: "Insentif per orang",
    satuan: "rupiah",
    arah: "naik",
    agregat: "rata",
    pembilang: (o) => o.insentif,
    ket: "Rata-rata nominal insentif per collector",
  },
  {
    kode: "ditugaskan",
    label: "Kontrak ditugaskan",
    satuan: "angka",
    arah: "naik",
    agregat: "jumlah",
    pembilang: (o) => o.ditugaskan,
    ket: "Jumlah kontrak di LKH",
  },
  {
    kode: "kunjungan",
    label: "Jumlah kunjungan",
    satuan: "angka",
    arah: "naik",
    agregat: "jumlah",
    pembilang: (o) => o.kunjungan,
    ket: "Jumlah aktivitas LKH",
  },
  {
    kode: "cakupan",
    label: "Cakupan kunjungan",
    satuan: "persen",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.dikunjungi,
    penyebut: (o) => o.ditugaskan,
    ket: "Kontrak dikunjungi ÷ ditugaskan",
  },
  {
    kode: "kunjPerKontrak",
    label: "Kunjungan per kontrak",
    satuan: "angka",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.kunjungan,
    penyebut: (o) => o.ditugaskan,
    ket: "Aktivitas ÷ kontrak ditugaskan",
  },
  {
    kode: "interaksi",
    label: "Ada interaksi",
    satuan: "persen",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.interaksi,
    penyebut: (o) => o.dikunjungi,
    ket: "Kontrak bertemu seseorang ÷ dikunjungi",
  },
  {
    kode: "bertemu",
    label: "Bertemu debitur/pasangan",
    satuan: "persen",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.bertemu,
    penyebut: (o) => o.dikunjungi,
    ket: "Bertemu debitur/pasangan ÷ dikunjungi",
  },
  {
    kode: "ptp",
    label: "Janji bayar (PTP)",
    satuan: "persen",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.ptp,
    penyebut: (o) => o.dikunjungi,
    ket: "Kontrak PTP ÷ dikunjungi",
  },
  {
    kode: "ptpTepat",
    label: "PTP ditepati",
    satuan: "persen",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.ptpTepat,
    penyebut: (o) => o.ptpTempo,
    ket: "Bayar ≤ janji + 3 hari ÷ PTP jatuh tempo",
  },
  {
    kode: "bayar",
    label: "Bayar setelah kunjungan",
    satuan: "persen",
    arah: "naik",
    agregat: "rasio",
    pembilang: (o) => o.bayar,
    penyebut: (o) => o.dikunjungi,
    ket: "Bayar setelah kunjungan pertama ÷ dikunjungi",
  },
];
export const ukuranDari = (kode: string) => UKURAN.find((u) => u.kode === kode);

/** Nilai satu ukuran untuk sekumpulan orang. null = tidak ada penyebut. */
export function hitungUkuran(u: Ukuran, orang: BarisOrang[]): number | null {
  let num = 0,
    den = 0;
  for (const o of orang) {
    const p = u.pembilang(o);
    if (p === null) continue;
    if (u.agregat === "rasio") {
      num += p;
      den += u.penyebut ? u.penyebut(o) : 1;
    } else {
      num += p;
      den += 1;
    }
  }
  if (u.agregat === "jumlah") return num;
  return den > 0 ? num / den : null;
}

export function formatUkuran(u: Ukuran, v: number | null): string {
  if (v === null) return "—";
  if (u.satuan === "persen")
    return `${(v * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
  if (u.satuan === "skor")
    return v.toLocaleString("id-ID", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  if (u.satuan === "rupiah")
    return "Rp " + Math.round(v).toLocaleString("id-ID");
  return v.toLocaleString("id-ID", { maximumFractionDigits: v < 10 ? 2 : 0 });
}

/** Tahap corong — harus berurutan menyempit, jadi pilihannya tetap & berurutan. */
export const TAHAP_CORONG = [
  {
    kode: "ditugaskan",
    label: "Ditugaskan",
    ambil: (o: BarisOrang) => o.ditugaskan,
  },
  {
    kode: "dikunjungi",
    label: "Dikunjungi",
    ambil: (o: BarisOrang) => o.dikunjungi,
  },
  {
    kode: "interaksi",
    label: "Ada interaksi",
    ambil: (o: BarisOrang) => o.interaksi,
  },
  {
    kode: "bertemu",
    label: "Bertemu debitur/pasangan",
    ambil: (o: BarisOrang) => o.bertemu,
  },
  { kode: "ptp", label: "Janji bayar (PTP)", ambil: (o: BarisOrang) => o.ptp },
  {
    kode: "bayar",
    label: "Bayar setelah kunjungan",
    ambil: (o: BarisOrang) => o.bayar,
  },
];

/* ------------------------------------------------------------------ */

export type KonfigHeat = {
  mode: "indikator" | "ukuran";
  ukuran: string[];
  maksKolom: number;
};
export type KonfigCorong = { tahap: string[] };
export type KonfigKotak = { ukuran: string; ambang: number | null };
export type Garis = { jenis: "median" | "angka"; nilai: number };
export type KonfigKuadran = {
  x: string;
  y: string;
  gelembung: string;
  garisX: Garis;
  garisY: Garis;
  nama: [string, string, string, string]; // kanan-atas, kanan-bawah, kiri-atas, kiri-bawah
};

export type JenisDiagram = "tetap" | "heat" | "corong" | "kotak" | "kuadran";

export type DefDiagram = {
  kode: string;
  grup: string;
  jenis: JenisDiagram;
  judul: string;
  deskripsi: string;
  konfigurasi: any;
};

export const DIAGRAM: DefDiagram[] = [
  // — Analitik (sumbu tetap; judul, deskripsi & tampil bisa diatur) —
  {
    kode: "tren",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Tren skor dan beban perbaikan",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "komposisi",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Komposisi per jabatan",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "intervensi",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Prioritas pemulihan cabang",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "radar",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Kekuatan indikator",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "sebaran",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Persebaran skor karyawan",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "area",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Skor rata-rata per area",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "biaya",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Insentif per orang dibanding skor",
    deskripsi: "",
    konfigurasi: {},
  },
  {
    kode: "ujung",
    grup: "Analitik utama",
    jenis: "tetap",
    judul: "Cabang perlu perhatian & terbaik",
    deskripsi: "",
    konfigurasi: {},
  },

  // — Evaluasi collector (sumbu & ukuran bisa diatur) —
  {
    kode: "ev_heat",
    grup: "Evaluasi collector",
    jenis: "heat",
    judul: "Peta kelemahan",
    deskripsi: "",
    konfigurasi: {
      mode: "indikator",
      ukuran: ["skor", "cakupan", "ptpTepat"],
      maksKolom: 10,
    } as KonfigHeat,
  },
  {
    kode: "ev_corong",
    grup: "Evaluasi collector",
    jenis: "corong",
    judul: "Funnel LKH",
    deskripsi: "",
    konfigurasi: {
      tahap: ["ditugaskan", "dikunjungi", "interaksi", "ptp", "bayar"],
    } as KonfigCorong,
  },
  {
    kode: "ev_konversi",
    grup: "Evaluasi collector",
    jenis: "heat",
    judul: "Funnel LKH Detail Area",
    deskripsi: "",
    konfigurasi: {
      mode: "ukuran",
      ukuran: ["cakupan", "bertemu", "ptp", "ptpTepat", "bayar"],
      maksKolom: 10,
    } as KonfigHeat,
  },
  {
    kode: "ev_kotak",
    grup: "Evaluasi collector",
    jenis: "kotak",
    judul: "Sebaran per collector",
    deskripsi: "",
    konfigurasi: { ukuran: "skor", ambang: 3 } as KonfigKotak,
  },
  {
    kode: "ev_kuadran",
    grup: "Evaluasi collector",
    jenis: "kuadran",
    judul: "Kuadran upaya vs hasil",
    deskripsi: "",
    konfigurasi: {
      x: "cakupan",
      y: "skor",
      gelembung: "orang",
      garisX: { jenis: "median", nilai: 0 },
      garisY: { jenis: "angka", nilai: 3 },
      nama: ["Bintang", "Perlu coaching", "Efisien", "Perlu disiplin"],
    } as KonfigKuadran,
  },
];

export type Konfig = {
  kode: string;
  judul: string;
  deskripsi: string;
  tampil: boolean;
  urutan: number;
  konfigurasi: any;
  diubah: boolean;
};

/** Gabungkan bawaan kode dengan baris tersimpan. */
export function gabungKonfig(
  rows: {
    kode: string;
    judul: string | null;
    deskripsi: string | null;
    tampil: boolean;
    urutan: number | null;
    konfigurasi: any;
  }[],
) {
  const m: Record<string, Konfig> = {};
  DIAGRAM.forEach((d, i) => {
    const r = rows.find((x) => x.kode === d.kode);
    m[d.kode] = {
      kode: d.kode,
      judul: r?.judul?.trim() || d.judul,
      deskripsi: r?.deskripsi ?? d.deskripsi,
      tampil: r ? r.tampil : true,
      urutan: r?.urutan ?? i,
      konfigurasi: { ...d.konfigurasi, ...(r?.konfigurasi ?? {}) },
      diubah: !!r,
    };
  });
  return m;
}

/** Validasi konfigurasi kiriman admin terhadap katalog. Lempar pesan bila salah. */
export function validasiKonfig(kode: string, k: any): any {
  const d = DIAGRAM.find((x) => x.kode === kode);
  if (!d) throw new Error("Diagram tidak dikenal.");
  const adaU = (c: any) => typeof c === "string" && !!ukuranDari(c);
  const garis = (g: any): Garis => ({
    jenis: g?.jenis === "angka" ? "angka" : "median",
    nilai: Number.isFinite(Number(g?.nilai)) ? Number(g.nilai) : 0,
  });
  switch (d.jenis) {
    case "tetap":
      return {};
    case "heat": {
      const ukuran = (Array.isArray(k?.ukuran) ? k.ukuran : []).filter(adaU);
      const mode = k?.mode === "ukuran" ? "ukuran" : "indikator";
      if (mode === "ukuran" && !ukuran.length)
        throw new Error("Pilih minimal satu ukuran untuk kolom.");
      return {
        mode,
        ukuran,
        maksKolom: Math.min(20, Math.max(3, Number(k?.maksKolom) || 10)),
      };
    }
    case "corong": {
      const pilih = new Set(
        (Array.isArray(k?.tahap) ? k.tahap : []) as string[],
      );
      const tahap = TAHAP_CORONG.map((t) => t.kode).filter((t) => pilih.has(t));
      if (tahap.length < 2) throw new Error("Corong butuh minimal dua tahap.");
      return { tahap };
    }
    case "kotak": {
      if (!adaU(k?.ukuran))
        throw new Error("Ukuran sumbu tegak belum dipilih.");
      const a = k?.ambang;
      return {
        ukuran: k.ukuran,
        ambang: a === null || a === "" || a === undefined ? null : Number(a),
      };
    }
    case "kuadran": {
      if (!adaU(k?.x) || !adaU(k?.y))
        throw new Error("Sumbu X dan Y harus dipilih dari katalog.");
      if (k.x === k.y) throw new Error("Sumbu X dan Y tidak boleh sama.");
      const gel =
        k?.gelembung === "orang" || adaU(k?.gelembung) ? k.gelembung : "orang";
      const nama = (Array.isArray(k?.nama) ? k.nama : [])
        .slice(0, 4)
        .map((s: any) => String(s ?? "").slice(0, 40));
      while (nama.length < 4) nama.push("");
      return {
        x: k.x,
        y: k.y,
        gelembung: gel,
        garisX: garis(k?.garisX),
        garisY: garis(k?.garisY),
        nama,
      };
    }
  }
}
