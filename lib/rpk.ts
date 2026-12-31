import { hitung, keTgl, kolomDipakai, Tgl, urai, type Nilai, type Pohon } from "./rpk-rumus";

/**
 * Aturan bersama Rencana Penanganan Kontrak: tipe kolom, isi pilihan,
 * pembacaan isian, dan perhitungan kolom rumus. Murni, dipakai layar cabang,
 * layar pengaturan, dan API supaya ketiganya menilai isian dengan cara sama.
 */
export type TipeRpk = "teks" | "angka" | "rupiah" | "persen" | "tanggal" | "pilihan" | "daftar_tanggal";
/** `label` sejajar dengan `daftar`: judul kelompok tiap pilihan. Pilihan selabel selalu berurutan. */
export type OpsiRpk = { daftar?: string[]; label?: string[]; mulai?: "awal" | "hari_ini"; sampai?: "akhir" | "akhir_depan" };
export type KolomRpk = {
  kode: string; label: string; asal: "loc" | "rumus" | "isian"; tipe: TipeRpk;
  opsi: OpsiRpk; rumus: string | null; wajib: boolean; tampil: boolean; urutan: number; lebar: number;
  /** RPK yang menampilkan kolom ini dan yang mewajibkannya, bila beberapa RPK digabung. */
  di?: number[]; wajibDi?: number[];
};
/** Susunan kolom satu RPK: urutan, mana yang tampil dan wajib, dan berapa yang beku. */
export type TataKolom = { beku: number; kolom: { kode: string; tampil: boolean; wajib: boolean }[] };
/** Riwayat harian: isian yang tidak disimpan, kolom LOC yang ikut, dan lama simpan dalam bulan. */
export type SetelanRiwayat = { tanpa: string[]; loc: string[]; bulan: number };
export type SyaratRpk = { kolom: string; operator: string; nilai: string[] };
export type AturanRpk = { gabung: "dan" | "atau"; syarat: SyaratRpk[] };
/**
 * Satu RPK (mis. Front atau End): siapa yang mengerjakannya dan kontrak mana
 * yang masuk. Satu jabatan boleh ada di beberapa RPK dan melihat gabungannya.
 */
export type KelompokRpk = { id: number; nama: string; jabatan: string[]; aturan: AturanRpk; tata: TataKolom | null; potensi?: PotensiRpk | null };
/** Aturan potensi satu RPK: kolom tanggalnya, kontrak yang dihitung, pengelompokan, dan kolom angka yang dijumlahkan. */
export type PotensiRpk = { tanggal: string; aturan: AturanRpk; kelompok: string[]; nilai: string[] };
/** Satu kolom yang tersedia di data LOC hasil tarikan. */
export type KolomLoc = { kolom: string; label: string; jenis: "teks" | "angka" | "tanggal" };
/** Kolom untuk aturan potensi; `kelompok` = boleh dipakai mengelompokkan. */
export type KolomPotensi = KolomLoc & { asal: "loc" | "isian" | "cabang"; kelompok: boolean; daftar?: string[] };
/** Isi baris: tanggal, cabang, kelompok…, jumlah kontrak, nilai…. */
export type HasilPotensi = { rpk: { id: number; nama: string }; kelompok: { kode: string; label: string }[]; nilai: { kode: string; label: string }[]; baris: Sel[][] };

export const KUNCI_RPK = "agreement_no";
export const MAKS_TEKS = 1000;
export const NAMA_ASAL = { loc: "LOC", isian: "Isian cabang", rumus: "Rumus" } as const;
export const NAMA_TIPE: Record<TipeRpk, string> = {
  teks: "Teks", angka: "Angka", rupiah: "Rupiah", persen: "Persen", tanggal: "Tanggal",
  pilihan: "Daftar pilihan", daftar_tanggal: "Daftar tanggal otomatis",
};
export const TIPE_UNTUK: Record<KolomRpk["asal"], TipeRpk[]> = {
  loc: ["teks", "angka", "rupiah", "persen", "tanggal"],
  rumus: ["teks", "angka", "rupiah", "persen", "tanggal"],
  isian: ["daftar_tanggal", "pilihan", "teks", "angka", "rupiah", "tanggal"],
};
export const berangka = (t: TipeRpk) => t === "angka" || t === "rupiah" || t === "persen";
export const bertanggal = (t: TipeRpk) => t === "tanggal" || t === "daftar_tanggal";

/** Operator aturan kontrak menurut jenis kolomnya. */
export const OPERATOR_RPK: { nilai: string; label: string; jenis: string[]; isi: 0 | 1 | 2 | "banyak" }[] = [
  { nilai: "termasuk", label: "salah satu dari", jenis: ["teks"], isi: "banyak" },
  { nilai: "tidak_termasuk", label: "bukan salah satu dari", jenis: ["teks"], isi: "banyak" },
  { nilai: "mengandung", label: "mengandung", jenis: ["teks"], isi: 1 },
  { nilai: "sama", label: "sama dengan", jenis: ["angka", "tanggal"], isi: 1 },
  { nilai: "tidak_sama", label: "tidak sama dengan", jenis: ["angka", "tanggal"], isi: 1 },
  { nilai: "lebih", label: "lebih dari", jenis: ["angka", "tanggal"], isi: 1 },
  { nilai: "lebih_sama", label: "minimal", jenis: ["angka", "tanggal"], isi: 1 },
  { nilai: "kurang", label: "kurang dari", jenis: ["angka", "tanggal"], isi: 1 },
  { nilai: "kurang_sama", label: "maksimal", jenis: ["angka", "tanggal"], isi: 1 },
  { nilai: "antara", label: "antara", jenis: ["angka", "tanggal"], isi: 2 },
  { nilai: "terisi", label: "terisi", jenis: ["teks", "angka", "tanggal"], isi: 0 },
  { nilai: "kosong", label: "kosong", jenis: ["teks", "angka", "tanggal"], isi: 0 },
];

/** Tanggal hari ini di Jakarta, "YYYY-MM-DD". */
export const hariIniJakarta = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** Isi daftar tanggal untuk bulan dari `hariIni`; berganti sendiri tiap bulan. */
export function daftarTanggal(o: OpsiRpk, hariIni: string): string[] {
  const [y, m] = hariIni.split("-").map(Number);
  const mulai = o.mulai === "hari_ini" ? keTgl(hariIni)!.hari : Date.UTC(y, m - 1, 1) / 86400000;
  const sampai = Date.UTC(y, o.sampai === "akhir_depan" ? m + 1 : m, 0) / 86400000;
  return Array.from({ length: sampai - mulai + 1 }, (_, i) => new Tgl(mulai + i).iso);
}
/** Pilihan → labelnya; kosong bila kolomnya tidak memakai label. */
export const labelOpsi = (k: Pick<KolomRpk, "opsi">) => new Map((k.opsi.label ?? []).map((l, i) => [k.opsi.daftar?.[i] ?? "", l] as const));
export const opsiIsian = (k: KolomRpk, hariIni: string): string[] =>
  k.tipe === "daftar_tanggal" ? daftarTanggal(k.opsi, hariIni) : k.tipe === "pilihan" ? k.opsi.daftar ?? [] : [];

const BLN = ["jan", "feb", "mar", "apr", "mei", "jun", "jul", "agu", "sep", "okt", "nov", "des"];

/** "5", "5/12", "05-12-2026", "5 Des 2026", "2026-12-05" → "2026-12-05" */
export function bacaTanggal(teks: string, hariIni: string): string | null {
  const s = teks.trim().toLowerCase();
  const [y, m] = hariIni.split("-").map(Number);
  let d: number[] | null = null, x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) d = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})(?:[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?)?$/.exec(s)))
    d = [x[3] ? (x[3].length === 2 ? 2000 + +x[3] : +x[3]) : y, x[2] ? +x[2] : m, +x[1]];
  else if ((x = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*(?:[\s-]+(\d{4}))?$/.exec(s))) {
    const b = BLN.indexOf(x[2]);
    if (b >= 0) d = [x[3] ? +x[3] : y, b + 1, +x[1]];
  }
  if (!d) return null;
  return keTgl(`${d[0]}-${String(d[1]).padStart(2, "0")}-${String(d[2]).padStart(2, "0")}`)?.iso ?? null;
}

/** "Rp 1.250.000,50", "1250000.5", "1.250" → angka. Titik ribuan mengikuti kebiasaan Indonesia. */
export function bacaAngka(teks: string): number | null {
  let s = teks.replace(/rp|%|\s/gi, "");
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) && Math.abs(Number(s)) < 1e15 ? Number(s) : null;
}

export type HasilBaca = { ok: true; nilai: string | number | null } | { ok: false; pesan: string };

/** Memeriksa dan merapikan satu isian — baik diketik, dipilih, maupun ditempel. */
export function bacaIsian(k: KolomRpk, mentah: unknown, hariIni: string): HasilBaca {
  const s = String(mentah ?? "").trim();
  if (!s) return { ok: true, nilai: null };
  if (k.tipe === "pilihan") {
    const p = (k.opsi.daftar ?? []).find((o) => o.toLowerCase() === s.toLowerCase());
    return p ? { ok: true, nilai: p } : { ok: false, pesan: `"${s.slice(0, 30)}" bukan pilihan ${k.label}.` };
  }
  if (bertanggal(k.tipe)) {
    const t = bacaTanggal(s, hariIni);
    if (!t) return { ok: false, pesan: `"${s.slice(0, 30)}" bukan tanggal.` };
    if (k.tipe === "daftar_tanggal" && !daftarTanggal(k.opsi, hariIni).includes(t))
      return { ok: false, pesan: `${tampilTanggal(t)} di luar daftar tanggal ${k.label}.` };
    return { ok: true, nilai: t };
  }
  if (berangka(k.tipe)) {
    const n = bacaAngka(s);
    return n === null ? { ok: false, pesan: `"${s.slice(0, 30)}" bukan angka.` } : { ok: true, nilai: n };
  }
  return s.length > MAKS_TEKS ? { ok: false, pesan: `${k.label} maksimal ${MAKS_TEKS.toLocaleString("id-ID")} huruf.` } : { ok: true, nilai: s };
}

const NF = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const NAMA_BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const tampilTanggal = (iso: string) => `${iso.slice(8, 10)} ${NAMA_BLN[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;

/** Isi sel: angka, teks, tanggal ISO, atau kosong. Galat rumus diawali "#". */
export type Sel = string | number | null;

/** Teks yang tampil di sel. */
export function tampilSel(v: Sel, tipe: TipeRpk): string {
  if (v === null || v === "") return "";
  if (typeof v === "string" && v.startsWith("#")) return v;
  if (bertanggal(tipe)) return keTgl(v) ? tampilTanggal(String(v)) : String(v);
  if (berangka(tipe)) {
    const n = typeof v === "number" ? v : /^-?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : NaN;
    if (Number.isNaN(n)) return String(v);
    // Persen mengikuti Sheets: 0,25 tampil 25%.
    return tipe === "rupiah" ? NF.format(Math.round(n)) : tipe === "persen" ? NF.format(n * 100) + "%" : NF.format(n);
  }
  return String(v);
}

const keNilai = (v: Sel, tipe: TipeRpk): Nilai => v !== null && bertanggal(tipe) ? keTgl(v) : v;
const keSel = (v: Nilai): Sel => v instanceof Tgl ? v.iso : typeof v === "boolean" ? (v ? "Ya" : "Tidak") : typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v;

/**
 * Penghitung kolom rumus. Rumus boleh menyebut kolom LOC, isian cabang,
 * maupun rumus lain; rujukan yang berputar ditolak.
 */
export function penghitung(kolom: Pick<KolomRpk, "kode" | "asal" | "tipe" | "rumus">[], jenisLoc: Record<string, TipeRpk>, hariIni: string) {
  // Kolom LOC dihitung menurut jenis aslinya, bukan cara tampilnya, dan boleh
  // disebut rumus walau tidak ditampilkan.
  const tipe = new Map<string, TipeRpk>([...kolom.map((k) => [k.kode, k.tipe] as const), ...Object.entries(jenisLoc)]);
  const pohon = new Map<string, Pohon | null>();
  for (const k of kolom) if (k.asal === "rumus") { try { pohon.set(k.kode, urai(k.rumus ?? "")); } catch { pohon.set(k.kode, null); } }
  return (kode: string, dasar: (kode: string) => Sel): Sel => {
    const jalan = new Set<string>();
    const ambil = (c: string): Nilai => {
      if (!pohon.has(c)) return keNilai(dasar(c), tipe.get(c) ?? "teks");
      const p = pohon.get(c);
      if (!p || jalan.has(c)) throw new Error("rumus");
      jalan.add(c);
      const v = hitung(p, ambil, hariIni);
      jalan.delete(c);
      return v;
    };
    try { return keSel(ambil(kode)); } catch { return "#GALAT"; }
  };
}

/** Kolom LOC yang perlu diambil: yang tampil ditambah yang disebut rumus. */
export function kebutuhan(kolom: KolomRpk[]): Set<string> {
  const peta = new Map(kolom.map((k) => [k.kode, k]));
  const perlu = new Set<string>();
  const telusur = (kode: string) => {
    if (perlu.has(kode)) return;
    perlu.add(kode);
    const k = peta.get(kode);
    if (k?.asal === "rumus") { try { kolomDipakai(urai(k.rumus ?? "")).forEach(telusur); } catch { /* tampil sebagai galat */ } }
  };
  kolom.filter((k) => k.tampil).forEach((k) => telusur(k.kode));
  return perlu;
}

/** Memeriksa rumus; mengembalikan pesan atau null bila sah. */
export function periksaRumus(kode: string, rumus: string, kolom: Pick<KolomRpk, "kode" | "asal" | "rumus">[], loc: Set<string>): string | null {
  try {
    const peta = new Map(kolom.map((k) => [k.kode, k]));
    const jalur = (r: string, sudah: string[]): string | null => {
      for (const c of kolomDipakai(urai(r))) {
        if (sudah.includes(c)) return "Rumus merujuk ke dirinya sendiri.";
        const k = peta.get(c);
        if (!k && !loc.has(c)) return `Kolom [${c}] tidak ada.`;
        if (k?.asal === "rumus") { const g = jalur(k.rumus ?? "", [...sudah, c]); if (g) return g; }
      }
      return null;
    };
    return jalur(rumus, [kode]);
  } catch (e: any) { return e?.message ?? "Rumus tidak bisa dibaca."; }
}

/**
 * Berapa kolom pertama yang benar-benar dibekukan. Dibatasi 60% lebar layar:
 * di HP, kolom beku yang terlalu lebar akan menutupi seluruh kolom isian.
 */
export function kolomBeku(kolom: { lebar: number }[], beku: number, lebarLayar: number): number {
  let x = 0, n = 0;
  while (n < Math.min(beku, kolom.length) && (x += kolom[n].lebar) <= lebarLayar * 0.6) n++;
  return n;
}

/** Kolom menurut susunan satu RPK. Yang belum terdaftar di susunannya ada di akhir dan tidak tampil. */
export function terapkanTata(kolom: KolomRpk[], tata: TataKolom | null): KolomRpk[] {
  if (!tata) return kolom;
  const peta = new Map(kolom.map((k) => [k.kode, k]));
  const kunci = peta.get(KUNCI_RPK);
  const susun = tata.kolom.filter((t) => peta.has(t.kode) && t.kode !== KUNCI_RPK).map((t) => ({ ...peta.get(t.kode)!, tampil: t.tampil, wajib: t.tampil && t.wajib }));
  const ada = new Set(susun.map((k) => k.kode));
  return [...(kunci ? [{ ...kunci, tampil: true }] : []), ...susun,
    ...kolom.filter((k) => k.kode !== KUNCI_RPK && !ada.has(k.kode)).map((k) => ({ ...k, tampil: false, wajib: false }))];
}

/**
 * Susunan untuk satu atau beberapa RPK sekaligus. Gabungan memakai urutan RPK
 * pertama; kolom yang hanya ada di RPK lain disisipkan sesudah tetangganya.
 */
export function gabungTata(kolom: KolomRpk[], kelompok: KelompokRpk[], bekuBawaan: number): { kolom: KolomRpk[]; beku: number } {
  const per = kelompok.map((g) => ({ id: g.id, isi: terapkanTata(kolom, g.tata).filter((k) => k.tampil) }));
  const urut: string[] = [];
  for (const { isi } of per) isi.forEach((k, i) => {
    if (urut.includes(k.kode)) return;
    urut.splice(i ? urut.indexOf(isi[i - 1].kode) + 1 : 0, 0, k.kode);
  });
  const peta = new Map(kolom.map((k) => [k.kode, k]));
  const di = (kode: string, f: (k: KolomRpk) => boolean) => per.filter((p) => p.isi.some((k) => k.kode === kode && f(k))).map((p) => p.id);
  const tampil = urut.map((kode): KolomRpk => {
    const wajibDi = di(kode, (k) => k.wajib);
    return { ...peta.get(kode)!, tampil: true, wajib: wajibDi.length > 0, di: di(kode, () => true), wajibDi };
  });
  return {
    kolom: [...tampil, ...kolom.filter((k) => !urut.includes(k.kode)).map((k) => ({ ...k, tampil: false, wajib: false }))],
    beku: kelompok[0]?.tata?.beku ?? bekuBawaan,
  };
}
/** Apakah kolom ini milik salah satu RPK kontraknya. */
export const berlaku = (k: KolomRpk, rpk: number[]) => !k.di || k.di.some((x) => rpk.includes(x));
export const wajibUntuk = (wajib: KolomRpk[], rpk: number[]) => wajib.filter((k) => !k.wajibDi || k.wajibDi.some((x) => rpk.includes(x)));

/** Status pengisian satu kontrak menurut kolom wajib yang tampil. */
export function statusIsian(wajib: KolomRpk[], isi: Record<string, Sel> | undefined): "kosong" | "sebagian" | "lengkap" {
  const n = wajib.filter((k) => (isi?.[k.kode] ?? "") !== "").length;
  return n === wajib.length && n > 0 ? "lengkap" : n ? "sebagian" : "kosong";
}

/** Semua RPK dalam satu tabel dengan kolom RPK. Null bila susunan kolomnya berbeda (simpanan lama). */
export function gabungPotensi(semua: HasilPotensi[]): HasilPotensi | null {
  const susunan = (h: HasilPotensi) => JSON.stringify([h.kelompok, h.nilai].map((d) => d.map((x) => x.kode)));
  if (semua.length < 2 || semua.some((h) => susunan(h) !== susunan(semua[0]))) return null;
  return {
    rpk: { id: 0, nama: "Semua" }, kelompok: [{ kode: "rpk", label: "RPK" }, ...semua[0].kelompok], nilai: semua[0].nilai,
    baris: semua.flatMap((h) => h.baris.map((b) => [b[0], b[1], h.rpk.nama, ...b.slice(2)] as Sel[]))
      .sort((a, b) => String(a[1]).localeCompare(String(b[1]), "id")),
  };
}

/** Rekap potensi dengan tanggal sebagai kolom. `ukuran` 0 = jumlah kontrak, 1 dst. = nilai ke-n. */
export function pivotPotensi(h: HasilPotensi, periode: string, ukuran: number) {
  const g = 2 + h.kelompok.length;
  const tanggal = [...new Set([...daftarTanggal({}, periode), ...h.baris.map((b) => String(b[0]))])].sort();
  const letak = new Map(tanggal.map((t, i) => [t, i]));
  const peta = new Map<string, { kunci: Sel[]; isi: number[]; total: number }>();
  for (const b of h.baris) {
    const kunci = b.slice(1, g), id = JSON.stringify(kunci), v = Number(b[g + ukuran]) || 0;
    if (!peta.has(id)) peta.set(id, { kunci, isi: Array(tanggal.length).fill(0), total: 0 });
    const x = peta.get(id)!;
    x.isi[letak.get(String(b[0]))!] += v; x.total += v;
  }
  return { tanggal, baris: [...peta.values()] };
}

/** Tabel hasil salin dari Google Sheets/Excel, termasuk sel berkutip multi-baris. */
export function uraiTempel(teks: string): string[][] {
  const baris: string[][] = [[]];
  let sel = "", kutip = false;
  const s = teks.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (kutip) {
      if (c === '"') { if (s[i + 1] === '"') { sel += '"'; i++; } else kutip = false; } else sel += c;
    } else if (c === '"' && sel === "") kutip = true;
    else if (c === "\t" || c === "\n") { baris[baris.length - 1].push(sel); sel = ""; if (c === "\n") baris.push([]); }
    else sel += c;
  }
  baris[baris.length - 1].push(sel);
  return baris;
}
export const susunSalin = (t: string[][]) =>
  t.map((b) => b.map((s) => /[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s).join("\t")).join("\n");
