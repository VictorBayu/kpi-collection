import { MENU, PETA_MENU, URUT_GRUP } from "./menu";

/**
 * Susunan navigasi: urutan, nama, letak, dan status aktif menu.
 *
 * Bawaannya dari katalog di lib/menu.ts; perubahan admin (Master Menu)
 * ditumpangkan di atasnya. Alamat dan kode menu tidak pernah berubah, jadi
 * hak akses peran tetap berlaku walau menunya dipindah atau diganti nama.
 *
 * Berkas ini murni (tanpa database) supaya bisa dipakai layar klien.
 */
export type ItemSusunan = { kode: string; label: string; aktif: boolean };
export type EntriSusunan =
  | ({ jenis: "menu" } & ItemSusunan)
  | ({ jenis: "grup"; isi: ItemSusunan[] } & ItemSusunan);

/** Menu pengaturnya sendiri tidak boleh mati, supaya admin tidak terkunci. */
export const MENU_WAJIB = "admin_master_menu";

/** Kode grup bawaan = nama aslinya; grup buatan admin berkode "g_...". */
export const grupBawaan = (kode: string) => URUT_GRUP.includes(kode);

export function susunanBawaan(): EntriSusunan[] {
  const item = (m: (typeof MENU)[number]): ItemSusunan => ({ kode: m.kode, label: m.label, aktif: true });
  return [
    ...MENU.filter((m) => !m.grup && !m.akhir).map((m) => ({ jenis: "menu" as const, ...item(m) })),
    ...URUT_GRUP.map((g) => ({ jenis: "grup" as const, kode: g, label: g, aktif: true, isi: MENU.filter((m) => m.grup === g).map(item) })),
    ...MENU.filter((m) => !m.grup && m.akhir).map((m) => ({ jenis: "menu" as const, ...item(m) })),
  ];
}

/**
 * Membaca susunan tersimpan. Menu yang sudah tidak ada di kode dibuang, menu
 * baru yang belum tersimpan masuk ke letak bawaannya, jadi menambah menu di
 * kode tidak pernah menuntut susunan disimpan ulang.
 */
export function gabungSusunan(simpan: unknown): EntriSusunan[] {
  const bawaan = susunanBawaan();
  if (!Array.isArray(simpan) || !simpan.length) return bawaan;
  const ada = new Set<string>();
  const teks = (v: unknown, asli: string) => (typeof v === "string" && v.trim() ? v.trim() : asli);
  const item = (x: any): ItemSusunan[] => {
    const m = PETA_MENU.get(x?.kode);
    if (!m || ada.has(m.kode)) return [];
    ada.add(m.kode);
    return [{ kode: m.kode, label: teks(x.label, m.label), aktif: m.kode === MENU_WAJIB || x.aktif !== false }];
  };
  const hasil: EntriSusunan[] = [];
  const grup = new Set<string>();
  for (const e of simpan as any[]) {
    if (e?.jenis === "grup" && typeof e.kode === "string" && !grup.has(e.kode)) {
      grup.add(e.kode);
      const isi = (Array.isArray(e.isi) ? e.isi : []).flatMap(item);
      hasil.push({ jenis: "grup", kode: e.kode, label: teks(e.label, e.kode), aktif: e.aktif !== false || isi.some((x: ItemSusunan) => x.kode === MENU_WAJIB), isi });
    } else if (e?.jenis === "menu") hasil.push(...item(e).map((x) => ({ jenis: "menu" as const, ...x })));
  }
  for (const b of bawaan) {
    if (b.jenis === "menu") { if (!ada.has(b.kode)) hasil.push(b); continue; }
    const kurang = b.isi.filter((x) => !ada.has(x.kode));
    const tujuan = hasil.find((e) => e.jenis === "grup" && e.kode === b.kode);
    if (tujuan?.jenis === "grup") { tujuan.isi.push(...kurang); if (kurang.some((x) => x.kode === MENU_WAJIB)) tujuan.aktif = true; }
    else if (kurang.length || !grup.has(b.kode)) hasil.push({ ...b, isi: kurang });
  }
  return hasil;
}

/** Yang disimpan: nama bawaan dikosongkan supaya mengikuti kode. */
export function ringkasSusunan(s: EntriSusunan[]) {
  const item = (x: ItemSusunan) => ({ kode: x.kode, label: x.label === PETA_MENU.get(x.kode)?.label ? null : x.label, aktif: x.aktif });
  return s.map((e) => e.jenis === "grup"
    ? { jenis: e.jenis, kode: e.kode, label: e.label, aktif: e.aktif, isi: e.isi.map(item) }
    : { jenis: e.jenis, ...item(e) });
}

/** Memeriksa susunan sebelum disimpan. Mengembalikan pesan, atau null bila sah. */
export function periksaSusunan(s: EntriSusunan[]): string | null {
  const nama = new Map<string, string>();
  const cek = (label: string, apa: string) => {
    const l = label.trim();
    if (!l) return `${apa} belum diberi nama.`;
    if (l.length > 40) return `Nama "${l.slice(0, 40)}…" terlalu panjang (maksimal 40 huruf).`;
    if (nama.has(l.toLowerCase())) return `Nama "${l}" dipakai dua kali.`;
    nama.set(l.toLowerCase(), l);
    return null;
  };
  for (const e of s) {
    const g = cek(e.label, e.jenis === "grup" ? "Ada menu yang" : "Ada menu yang");
    if (g) return g;
    if (e.jenis === "grup") {
      for (const x of e.isi) { const p = cek(x.label, "Ada submenu yang"); if (p) return p; }
      if (!e.aktif && e.isi.some((x) => x.kode === MENU_WAJIB)) return `Menu "${e.label}" berisi Master Menu, jadi tidak bisa dinonaktifkan.`;
    }
  }
  return null;
}

/** Kode menu → nama, nama grup, dan status aktif efektif (grup mati = isinya mati). */
export function petaSusunan(s: EntriSusunan[]) {
  const peta = new Map<string, { label: string; grup: string | null; aktif: boolean }>();
  for (const e of s) {
    if (e.jenis === "menu") peta.set(e.kode, { label: e.label, grup: null, aktif: e.aktif });
    else for (const x of e.isi) peta.set(x.kode, { label: x.label, grup: e.label, aktif: e.aktif && x.aktif });
  }
  return peta;
}
