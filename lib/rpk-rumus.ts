/**
 * Mesin rumus kolom kustom RPK, bergaya Excel/Google Sheets.
 *
 * Contoh: IF([ovd_days] > 30; "Prioritas"; "Pantau")
 *
 * Berkas ini murni (tanpa database, tanpa eval): rumus diurai menjadi pohon
 * lalu dihitung sendiri, jadi teks buatan admin tidak pernah dijalankan
 * sebagai kode atau SQL. Dipakai di browser (dihitung ulang saat cabang
 * mengisi) dan di server (pemeriksaan sebelum disimpan).
 *
 * Kosong tetap kosong: hitungan yang salah satu bahannya kosong hasilnya
 * kosong, bukan nol, supaya data yang belum ada tidak terbaca sebagai angka.
 */
export class RumusRpkSalah extends Error {}

/** Tanggal disimpan sebagai jumlah hari supaya bisa dikurangkan. */
export class Tgl {
  constructor(public hari: number) {}
  get iso() { return new Date(this.hari * 86400000).toISOString().slice(0, 10); }
}
export type Nilai = number | string | boolean | Tgl | null;

export function keTgl(v: unknown): Tgl | null {
  if (v instanceof Tgl) return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).getUTCDate() === +m[3] ? new Tgl(t / 86400000) : null;
}

export type Pohon =
  | { t: "nilai"; v: Nilai }
  | { t: "kolom"; kode: string }
  | { t: "op"; op: string; a: Pohon; b: Pohon }
  | { t: "minus" | "persen"; a: Pohon }
  | { t: "fungsi"; nama: string; arg: Pohon[] };

/** nama → [minimal argumen, maksimal argumen, contoh] */
export const FUNGSI: Record<string, [number, number, string]> = {
  IF: [2, 3, 'IF([ovd_days] > 30; "Prioritas"; "Pantau")'],
  IFS: [2, 40, 'IFS([ovd_days] > 90; "Berat"; [ovd_days] > 30; "Sedang"; TRUE; "Ringan")'],
  IFERROR: [2, 2, "IFERROR([cash_in] / [installment_amount]; 0)"],
  AND: [1, 40, 'AND([product] = "R2"; [ovd_days] > 30)'],
  OR: [1, 40, 'OR([od_movement] = "Flow"; [od_movement] = "Stay")'],
  NOT: [1, 1, "NOT(ISBLANK([ptp_date]))"],
  ISBLANK: [1, 1, "ISBLANK([ptp_date])"],
  SUM: [1, 40, "SUM([principal_amount]; [interest_amount])"],
  AVERAGE: [1, 40, "AVERAGE([ovd_days]; [ovd_awal_bulan])"],
  MIN: [1, 40, "MIN([ovd_days]; [ovd_awal_bulan])"],
  MAX: [1, 40, "MAX([ovd_days]; [ovd_awal_bulan])"],
  ROUND: [1, 2, "ROUND([outstanding_principal] / 1000000; 1)"],
  ABS: [1, 1, "ABS([ovd_days] - [ovd_awal_bulan])"],
  TODAY: [0, 0, "TODAY() - [due_date_harian]"],
  DATE: [3, 3, "DATE(2026; 12; 31)"],
  DAY: [1, 1, "DAY([due_date_harian])"],
  MONTH: [1, 1, "MONTH([due_date_harian])"],
  YEAR: [1, 1, "YEAR([due_date_harian])"],
  EOMONTH: [2, 2, "EOMONTH(TODAY(); 0)"],
  CONCAT: [1, 40, 'CONCAT([product]; " - "; [model])'],
  LEFT: [1, 2, "LEFT([model]; 5)"],
  RIGHT: [1, 2, "RIGHT([agreement_no]; 4)"],
  UPPER: [1, 1, "UPPER([model])"],
  LEN: [1, 1, "LEN([model])"],
};

type Token = { j: "angka" | "teks" | "kolom" | "nama" | "simbol" | "akhir"; v: string };

function pecah(teks: string): Token[] {
  const hasil: Token[] = [];
  const pola = /\s*(?:(\d+(?:\.\d+)?)|"((?:[^"]|"")*)"|\[([^\]]*)\]|([A-Za-z_]+)|(<>|<=|>=|[-+*/^&=<>(),;%]))/y;
  let i = 0;
  const isi = teks.replace(/\s+$/, "");
  while (i < isi.length) {
    pola.lastIndex = i;
    const m = pola.exec(isi);
    if (!m) throw new RumusRpkSalah(`Tidak dikenali di sekitar "${isi.slice(i).trim().slice(0, 12)}".`);
    i = pola.lastIndex;
    if (m[1] !== undefined) hasil.push({ j: "angka", v: m[1] });
    else if (m[2] !== undefined) hasil.push({ j: "teks", v: m[2].replace(/""/g, '"') });
    else if (m[3] !== undefined) hasil.push({ j: "kolom", v: m[3].trim().toLowerCase() });
    else if (m[4] !== undefined) hasil.push({ j: "nama", v: m[4].toUpperCase() });
    else hasil.push({ j: "simbol", v: m[5] });
  }
  hasil.push({ j: "akhir", v: "" });
  return hasil;
}

const TINGKAT = [["=", "<>", "<", ">", "<=", ">="], ["&"], ["+", "-"], ["*", "/"], ["^"]];

/** Mengurai teks rumus. Tanda "=" di depan boleh ada, seperti di Sheets. */
export function urai(teks: string): Pohon {
  const bersih = String(teks ?? "").trim().replace(/^=/, "");
  if (!bersih) throw new RumusRpkSalah("Rumus masih kosong.");
  if (bersih.length > 2000) throw new RumusRpkSalah("Rumus terlalu panjang (maksimal 2.000 huruf).");
  const tk = pecah(bersih);
  let p = 0, dalam = 0;
  const ini = () => tk[p];
  const simbol = (v: string) => ini().j === "simbol" && ini().v === v;
  const wajib = (v: string) => { if (!simbol(v)) throw new RumusRpkSalah(`Kurang tanda "${v}".`); p++; };

  function biner(l: number): Pohon {
    if (l === TINGKAT.length) return tunggal();
    let a = biner(l + 1);
    while (ini().j === "simbol" && TINGKAT[l].includes(ini().v)) {
      const op = tk[p++].v;
      a = { t: "op", op, a, b: biner(l + 1) };
    }
    return a;
  }
  function tunggal(): Pohon {
    if (simbol("-")) { p++; return { t: "minus", a: tunggal() }; }
    if (simbol("+")) { p++; return tunggal(); }
    let a = dasar();
    while (simbol("%")) { p++; a = { t: "persen", a }; }
    return a;
  }
  function dasar(): Pohon {
    if (++dalam > 400) throw new RumusRpkSalah("Rumus terlalu rumit.");
    const x = tk[p++];
    if (x.j === "angka") return { t: "nilai", v: Number(x.v) };
    if (x.j === "teks") return { t: "nilai", v: x.v };
    if (x.j === "kolom") return { t: "kolom", kode: x.v };
    if (x.j === "simbol" && x.v === "(") { const a = biner(0); wajib(")"); return a; }
    if (x.j === "nama") {
      if (!simbol("(")) {
        if (x.v === "TRUE" || x.v === "FALSE") return { t: "nilai", v: x.v === "TRUE" };
        throw new RumusRpkSalah(`"${x.v}" tidak dikenal. Nama kolom ditulis di dalam kurung siku, teks di dalam tanda petik.`);
      }
      const f = Object.prototype.hasOwnProperty.call(FUNGSI, x.v) ? FUNGSI[x.v] : null;
      if (!f) throw new RumusRpkSalah(`Fungsi ${x.v} tidak tersedia.`);
      p++;
      const arg: Pohon[] = [];
      if (!simbol(")")) {
        arg.push(biner(0));
        while (simbol(",") || simbol(";")) { p++; arg.push(biner(0)); }
      }
      wajib(")");
      if (arg.length < f[0] || arg.length > f[1]) throw new RumusRpkSalah(`Isian fungsi ${x.v} tidak pas. Contoh: ${f[2]}`);
      if (x.v === "IFS" && arg.length % 2) throw new RumusRpkSalah(`Isian IFS harus berpasangan. Contoh: ${f[2]}`);
      return { t: "fungsi", nama: x.v, arg };
    }
    throw new RumusRpkSalah(x.j === "akhir" ? "Rumus belum selesai." : `Tanda "${x.v}" tidak pada tempatnya.`);
  }
  const hasil = biner(0);
  if (ini().j !== "akhir") throw new RumusRpkSalah(`Tanda "${ini().v}" tidak pada tempatnya.`);
  return hasil;
}

/** Kode kolom yang disebut sebuah rumus. */
export function kolomDipakai(x: Pohon, set = new Set<string>()): Set<string> {
  if (x.t === "kolom") set.add(x.kode);
  else if (x.t === "op") { kolomDipakai(x.a, set); kolomDipakai(x.b, set); }
  else if (x.t === "minus" || x.t === "persen") kolomDipakai(x.a, set);
  else if (x.t === "fungsi") x.arg.forEach((a) => kolomDipakai(a, set));
  return set;
}

const kosong = (v: Nilai) => v === null || v === "";
function angka(v: Nilai): number | null {
  if (kosong(v)) return null;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Tgl) return v.hari;
  const s = String(v).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new RumusRpkSalah(`"${s.slice(0, 20)}" bukan angka`);
  return Number(s);
}
const teks = (v: Nilai) => v === null ? "" : v instanceof Tgl ? v.iso : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v);
const benar = (v: Nilai) => typeof v === "string" ? v.toUpperCase() === "TRUE" : v instanceof Tgl ? true : !!v;
const sah = (n: number) => { if (!Number.isFinite(n)) throw new RumusRpkSalah("Hasil bukan angka"); return n; };

function banding(op: string, a: Nilai, b: Nilai): boolean {
  if (kosong(a) || kosong(b)) return op === "=" ? kosong(a) && kosong(b) : op === "<>" ? kosong(a) !== kosong(b) : false;
  let x: number | string, y: number | string;
  const tgl = a instanceof Tgl || b instanceof Tgl;
  const ta = tgl ? keTgl(a) : null, tb = tgl ? keTgl(b) : null;
  const num = (v: Nilai) => typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()));
  if (ta && tb) { x = ta.hari; y = tb.hari; }
  // Kolom teks berisi angka (mis. Cash In) tetap bisa dibandingkan dengan angka.
  else if (num(a) && num(b) && (typeof a === "number" || typeof b === "number")) { x = Number(a); y = Number(b); }
  else { x = teks(a).toLowerCase(); y = teks(b).toLowerCase(); }
  switch (op) {
    case "=": return x === y; case "<>": return x !== y;
    case "<": return x < y; case ">": return x > y;
    case "<=": return x <= y; default: return x >= y;
  }
}

/** Menghitung satu rumus. `ambil` memberi nilai kolom untuk baris itu. */
export function hitung(x: Pohon, ambil: (kode: string) => Nilai, hariIni: string): Nilai {
  const h = (y: Pohon): Nilai => {
    switch (y.t) {
      case "nilai": return y.v;
      case "kolom": return ambil(y.kode);
      case "minus": { const n = angka(h(y.a)); return n === null ? null : -n; }
      case "persen": { const n = angka(h(y.a)); return n === null ? null : n / 100; }
      case "op": {
        const a = h(y.a), b = h(y.b);
        if (y.op === "&") return teks(a) + teks(b);
        if (TINGKAT[0].includes(y.op)) return banding(y.op, a, b);
        const m = angka(a), n = angka(b);
        if (m === null || n === null) return null;
        if (y.op === "+" || y.op === "-") {
          const r = y.op === "+" ? m + n : m - n;
          // tanggal ± angka = tanggal; tanggal − tanggal = jumlah hari
          return (a instanceof Tgl) !== (b instanceof Tgl) ? new Tgl(Math.trunc(r)) : r;
        }
        if (y.op === "*") return sah(m * n);
        if (y.op === "^") return sah(m ** n);
        if (n === 0) throw new RumusRpkSalah("Pembagi nol");
        return sah(m / n);
      }
      case "fungsi": return fungsi(y.nama, y.arg);
    }
  };
  const t = (v: Nilai) => { const d = keTgl(v); if (!d && !kosong(v)) throw new RumusRpkSalah("Bukan tanggal"); return d; };
  function fungsi(nama: string, arg: Pohon[]): Nilai {
    if (nama === "IF") return benar(h(arg[0])) ? h(arg[1]) : arg[2] ? h(arg[2]) : null;
    if (nama === "IFS") { for (let i = 0; i < arg.length; i += 2) if (benar(h(arg[i]))) return h(arg[i + 1]); return null; }
    if (nama === "IFERROR") { try { return h(arg[0]); } catch { return h(arg[1]); } }
    if (nama === "AND") return arg.every((a) => benar(h(a)));
    if (nama === "OR") return arg.some((a) => benar(h(a)));
    const v = arg.map(h);
    const isi = () => v.filter((z) => !kosong(z)).map((z) => angka(z)!);
    // MIN/MAX atas tanggal hasilnya tetap tanggal.
    const bungkus = (n: number) => v.some((z) => z instanceof Tgl) ? new Tgl(n) : n;
    switch (nama) {
      case "NOT": return !benar(v[0]);
      case "ISBLANK": return kosong(v[0]);
      case "SUM": return isi().reduce((a, b) => a + b, 0);
      case "AVERAGE": { const n = isi(); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null; }
      case "MIN": { const n = isi(); return n.length ? bungkus(Math.min(...n)) : null; }
      case "MAX": { const n = isi(); return n.length ? bungkus(Math.max(...n)) : null; }
      case "ROUND": {
        const n = angka(v[0]); if (n === null) return null;
        const k = 10 ** Math.max(-9, Math.min(9, Math.trunc(angka(v[1] ?? 0) ?? 0)));
        return Math.sign(n) * Math.round(Math.abs(n) * k + 1e-9) / k;
      }
      case "ABS": { const n = angka(v[0]); return n === null ? null : Math.abs(n); }
      case "TODAY": return keTgl(hariIni);
      case "DATE": { const [a, b, c] = v.map(angka); return a === null || b === null || c === null ? null : new Tgl(sah(Date.UTC(a, b - 1, c)) / 86400000); }
      case "DAY": { const d = t(v[0]); return d && Number(d.iso.slice(8, 10)); }
      case "MONTH": { const d = t(v[0]); return d && Number(d.iso.slice(5, 7)); }
      case "YEAR": { const d = t(v[0]); return d && Number(d.iso.slice(0, 4)); }
      case "EOMONTH": { const d = t(v[0]), n = angka(v[1]); return d && n !== null ? new Tgl(sah(Date.UTC(+d.iso.slice(0, 4), +d.iso.slice(5, 7) + Math.trunc(n), 0)) / 86400000) : null; }
      case "CONCAT": return v.map(teks).join("");
      case "LEFT": return teks(v[0]).slice(0, Math.max(0, angka(v[1] ?? 1) ?? 1));
      case "RIGHT": { const n = Math.max(0, angka(v[1] ?? 1) ?? 1); return n ? teks(v[0]).slice(-n) : ""; }
      case "UPPER": return teks(v[0]).toUpperCase();
      case "LEN": return teks(v[0]).length;
    }
    throw new RumusRpkSalah(`Fungsi ${nama} tidak tersedia.`);
  }
  return h(x);
}
