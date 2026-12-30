import { berangka, bertanggal, type Sel, type TipeRpk } from "./rpk";
import { keTgl } from "./rpk-rumus";

/**
 * Penulis .xlsx yang mengalir, dipakai di browser (lembar cabang) dan di
 * server (nasional). Pustaka xlsx yang ada menyusun seluruh berkas di memori
 * dan tidak bisa memberi warna kepala atau membekukan kolom; untuk nasional
 * yang puluhan ribu baris, hasilnya juga melewati batas balasan Vercel bila
 * tidak dialirkan.
 */
export type KolomExcel = { label: string; lebar: number; tipe: TipeRpk | "waktu"; isian?: boolean };
export const TIPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const enc = new TextEncoder();
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (c: number, b: Uint8Array) => { for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return c; };
// Karakter kendali tidak sah di XML dan membuat Excel menolak berkasnya.
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\r\n?/g, "\n");
const huruf = (i: number): string => (i >= 26 ? huruf(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

// Urutan cellXfs di GAYA.
const S = { teks: 0, kepala: 1, kepalaIsian: 2, tanggal: 3, bulat: 4, desimal: 5, persen: 6, waktu: 7 };
const KEPALA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const xf = (num: number, font = 0, fill = 0, border = 0, tambah = "") =>
  `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${tambah ? ` applyAlignment="1">${tambah}</xf>` : "/>"}`;
const RATA = '<alignment vertical="center" wrapText="1"/>';
const GAYA = `${KEPALA_XML}<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\ mmm\\ yyyy"/><numFmt numFmtId="165" formatCode="dd\\ mmm\\ yyyy\\ hh:mm"/></numFmts>`
  + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FF3730A3"/><name val="Calibri"/><family val="2"/></font></fonts>'
  + '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EEF5"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE0E7FF"/></patternFill></fill></fills>'
  + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF94A3B8"/></bottom><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + `<cellXfs count="8">${xf(0)}${xf(0, 1, 2, 1, RATA)}${xf(0, 2, 3, 1, RATA)}${xf(164)}${xf(3)}${xf(4)}${xf(10)}${xf(165)}</cellXfs>`
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const angka = (v: Sel) => typeof v === "number" ? v : /^-?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : NaN;

function sel(ref: string, v: Sel, tipe: KolomExcel["tipe"]): string {
  if (v === null || v === "") return "";
  const n = (x: number, s: number) => `<c r="${ref}" s="${s}"><v>${x}</v></c>`;
  if (tipe === "waktu") {
    const t = Date.parse(String(v));
    // Excel tidak mengenal zona waktu; yang ditulis jam Jakarta.
    if (!Number.isNaN(t)) return n((t + 7 * 3600000) / 86400000 + 25569, S.waktu);
  } else if (bertanggal(tipe)) {
    const t = keTgl(v);
    if (t) return n(t.hari + 25569, S.tanggal);
  } else if (berangka(tipe)) {
    const x = angka(v);
    if (Number.isFinite(x)) return n(x, tipe === "persen" ? S.persen : tipe === "rupiah" || Number.isInteger(x) ? S.bulat : S.desimal);
  } else if (typeof v === "number") return n(v, S.teks);
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(String(v).slice(0, 32767))}</t></is></c>`;
}

async function* lembar(kolom: KolomExcel[], beku: number, isi: AsyncIterable<Sel[][]> | Iterable<Sel[][]>) {
  const h = kolom.map((_, i) => huruf(i));
  const pane = `<pane${beku ? ` xSplit="${beku}"` : ""} ySplit="1" topLeftCell="${huruf(beku)}2" activePane="${beku ? "bottomRight" : "bottomLeft"}" state="frozen"/>`;
  yield `${KEPALA_XML}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0" showGridLines="1">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`
    + `<cols>${kolom.map((k, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(9, Math.round(k.lebar / 7 * 10) / 10)}" customWidth="1"/>`).join("")}</cols><sheetData>`
    + `<row r="1" ht="32" customHeight="1">${kolom.map((k, i) => `<c r="${h[i]}1" s="${k.isian ? S.kepalaIsian : S.kepala}" t="inlineStr"><is><t>${xml(k.label)}</t></is></c>`).join("")}</row>`;
  let r = 1;
  for await (const potong of isi) {
    let s = "";
    for (const b of potong) { r++; s += `<row r="${r}">`; for (let i = 0; i < kolom.length; i++) s += sel(h[i] + r, b[i] ?? null, kolom[i].tipe); s += "</row>"; }
    yield s;
  }
  yield `</sheetData><autoFilter ref="A1:${h[h.length - 1]}${r}"/></worksheet>`;
}

/** Mengalirkan berkas .xlsx satu lembar. `isi` boleh datang sepotong-sepotong. */
export function alirkanExcel(o: { nama: string; kolom: KolomExcel[]; beku?: number; isi: AsyncIterable<Sel[][]> | Iterable<Sel[][]> }): ReadableStream<Uint8Array> {
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const nama = xml(o.nama.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  const berkas: [string, AsyncIterable<string> | string[]][] = [
    ["[Content_Types].xml", [`${KEPALA_XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`]],
    ["_rels/.rels", [`${KEPALA_XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`]],
    ["xl/workbook.xml", [`${KEPALA_XML}<workbook ${NS} xmlns:r="${REL}"><sheets><sheet name="${nama}" sheetId="1" r:id="rId1"/></sheets></workbook>`]],
    ["xl/_rels/workbook.xml.rels", [`${KEPALA_XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`]],
    ["xl/styles.xml", [GAYA]],
    ["xl/worksheets/sheet1.xml", lembar(o.kolom, o.beku ?? 0, o.isi)],
  ];

  async function* zip(): AsyncGenerator<Uint8Array> {
    const pusat: Uint8Array[] = [];
    let letak = 0;
    const kirim = (b: Uint8Array) => { letak += b.length; return b; };
    // Tanda tangan, lalu pasangan [nilai, jumlah byte], little-endian.
    const susun = (...x: [number, 2 | 4][]) => {
      const d = new DataView(new ArrayBuffer(x.reduce((a, [, n]) => a + n, 0)));
      let p = 0;
      for (const [v, n] of x) { if (n === 2) d.setUint16(p, v, true); else d.setUint32(p, v >>> 0, true); p += n; }
      return new Uint8Array(d.buffer);
    };
    const gabung = (a: Uint8Array, b: Uint8Array) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
    const TGL = 0x21; // 1 Jan 1980: isi berkas tidak bergantung pada jam pembuatannya.
    for (const [path, teks] of berkas) {
      const nm = enc.encode(path), awal = letak;
      // Bit 3: ukuran dan CRC ditulis sesudah isi, karena belum diketahui di depan.
      yield kirim(gabung(susun([0x04034b50, 4], [20, 2], [8, 2], [8, 2], [0, 2], [TGL, 2], [0, 4], [0, 4], [0, 4], [nm.length, 2], [0, 2]), nm));
      let c = 0xffffffff, asli = 0, padat = 0;
      const it = (async function* () { yield* teks; })();
      const sumber = new ReadableStream<Uint8Array<ArrayBuffer>>({
        async pull(k) {
          const { value, done } = await it.next();
          if (done) { k.close(); return; }
          const b = enc.encode(value);
          c = crc(c, b); asli += b.length;
          k.enqueue(b);
        },
        async cancel() { await it.return(undefined); },
      });
      const baca = sumber.pipeThrough(new CompressionStream("deflate-raw")).getReader();
      try {
        for (;;) { const { value, done } = await baca.read(); if (done) break; padat += value.length; yield kirim(value); }
      } finally { await baca.cancel().catch(() => {}); }
      c = (c ^ 0xffffffff) >>> 0;
      yield kirim(susun([0x08074b50, 4], [c, 4], [padat, 4], [asli, 4]));
      pusat.push(gabung(susun([0x02014b50, 4], [20, 2], [20, 2], [8, 2], [8, 2], [0, 2], [TGL, 2], [c, 4], [padat, 4], [asli, 4], [nm.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [awal, 4]), nm));
    }
    const mulai = letak;
    for (const p of pusat) yield kirim(p);
    yield susun([0x06054b50, 4], [0, 2], [0, 2], [pusat.length, 2], [pusat.length, 2], [letak - mulai, 4], [mulai, 4], [0, 2]);
  }

  const it = zip();
  return new ReadableStream<Uint8Array>({
    async pull(k) { const { value, done } = await it.next(); if (done) k.close(); else k.enqueue(value); },
    async cancel() { await it.return(undefined); },
  });
}

/** Kolom penutup yang sama untuk lembar cabang dan nasional. */
export const KOLOM_JEJAK: KolomExcel[] = [
  { label: "Status Pengisian", lebar: 120, tipe: "teks" },
  { label: "Terakhir Diubah Oleh", lebar: 180, tipe: "teks" },
  { label: "Terakhir Diubah Pada", lebar: 130, tipe: "waktu" },
];
export const NAMA_STATUS = { kosong: "Belum diisi", sebagian: "Sebagian", lengkap: "Lengkap" } as const;
/** "RPK BSD Front 2026-12.xlsx" */
export const namaBerkas = (...x: (string | null | undefined)[]) => x.filter(Boolean).join(" ").replace(/[^\p{L}\p{N}._ -]+/gu, " ").replace(/\s+/g, " ").trim() + ".xlsx";
