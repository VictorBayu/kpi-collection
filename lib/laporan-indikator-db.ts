import { q } from "@/lib/db";
import type { BarisLaporan } from "@/lib/laporan-indikator";

const angka = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * Seluruh pendaftaran jabatan·produk, dibaca langsung dari tabel yang sama
 * dengan yang ditulis dan ditampilkan layar Create Indicator
 * (indikator_target + indikator_def) -- bukan salinan atau ringkasan
 * terpisah, jadi laporan tidak mungkin berbeda dari isi Create Indicator.
 * Pendaftaran & indikator nonaktif tetap ikut; statusnya ditampilkan.
 */
export async function muatLaporanIndikator(periode: string | null = null): Promise<BarisLaporan[]> {
  const rows = await q<any>(
    `SELECT t.id, to_char(t.periode, 'YYYY-MM-DD') AS periode, d.id AS indikator_id, d.nama AS indikator, d.satuan,
            d.aktif AS aktif_indikator,
            t.alias AS jabatan, t.produk, pm.nama AS produk_nama,
            t.peran, t.jenis_nilai, t.nilai_efek,
            t.bobot_kpi, t.bobot_insentif, t.faktor_pengakuan,
            t.target_kpi3, t.target_kpi4, t.target_kpi5, t.aktif AS aktif_daftar,
            EXISTS (SELECT 1 FROM indikator_pita p WHERE p.target_id = t.id) AS ada_pita
       FROM indikator_target t
       JOIN indikator_def d ON d.id = t.indikator_id
       LEFT JOIN produk_master pm ON pm.kode = t.produk
      WHERE ($1::date IS NULL OR t.periode = $1::date)
      ORDER BY t.periode DESC, t.alias, t.produk, d.nama`, [periode]);

  return rows.map((r) => ({
    id: r.id,
    periode: r.periode,
    indikatorId: r.indikator_id,
    indikator: r.indikator,
    satuan: r.satuan ?? null,
    jabatan: r.jabatan,
    produk: r.produk,
    produkNama: r.produk_nama ?? null,
    peran: r.peran ?? "kpi",
    jenisNilai: r.jenis_nilai ?? null,
    nilaiEfek: angka(r.nilai_efek),
    bobotKpi: angka(r.bobot_kpi),
    bobotInsentif: angka(r.bobot_insentif),
    faktorPengakuan: angka(r.faktor_pengakuan) ?? 100,
    targetKpi3: angka(r.target_kpi3),
    targetKpi4: angka(r.target_kpi4),
    targetKpi5: angka(r.target_kpi5),
    adaPita: !!r.ada_pita,
    aktifIndikator: !!r.aktif_indikator,
    aktifDaftar: !!r.aktif_daftar,
  }));
}

/**
 * Rumus indikator (komponen, syarat, pengakuan) untuk pratinjau di Laporan
 * Indikator. Label kolom diambil dari katalog mentah_kolom supaya yang
 * tampil adalah nama yang dikenal admin, bukan kode kolom database.
 */
export async function muatRumusIndikator(ids: string[]): Promise<Record<string, import("@/lib/laporan-indikator").RumusTampil>> {
  if (!ids.length) return {};
  const [def, kom, sya, pen, kol] = await Promise.all([
    q<any>(`SELECT id, nama, deskripsi, satuan, kali_seratus, cakupan FROM indikator_def WHERE id = ANY($1::uuid[])`, [ids]),
    q<any>(`SELECT id, indikator_id, urutan, label, agregat, kolom, operator_sebelum, gabung_syarat, pengakuan_kolom
              FROM indikator_komponen WHERE indikator_id = ANY($1::uuid[]) ORDER BY urutan`, [ids]),
    q<any>(`SELECT s.komponen_id, s.kolom, s.operator, s.nilai FROM indikator_syarat s
              JOIN indikator_komponen k ON k.id = s.komponen_id
             WHERE k.indikator_id = ANY($1::uuid[]) ORDER BY s.urutan`, [ids]),
    q<any>(`SELECT p.komponen_id, p.nilai, p.persen FROM indikator_pengakuan p
              JOIN indikator_komponen k ON k.id = p.komponen_id
             WHERE k.indikator_id = ANY($1::uuid[]) ORDER BY p.urutan`, [ids]),
    q<any>(`SELECT kolom, label FROM mentah_kolom`),
  ]);
  const lbl = new Map<string, string>(kol.map((k: any) => [k.kolom, k.label || k.kolom]));
  const nama = (k: string | null) => (k ? lbl.get(k) ?? k : null);
  const hasil: Record<string, any> = {};
  for (const d of def) {
    hasil[d.id] = {
      nama: d.nama, deskripsi: d.deskripsi, satuan: d.satuan, kaliSeratus: !!d.kali_seratus, cakupan: d.cakupan,
      komponen: kom.filter((k: any) => k.indikator_id === d.id).map((k: any) => ({
        label: k.label, agregat: k.agregat, kolom: k.kolom, kolomLabel: nama(k.kolom),
        operatorSebelum: k.operator_sebelum, gabung: k.gabung_syarat === "atau" ? "atau" : "dan",
        syarat: sya.filter((s: any) => s.komponen_id === k.id).map((s: any) => ({
          kolom: s.kolom, kolomLabel: nama(s.kolom) ?? s.kolom, operator: s.operator, nilai: s.nilai ?? [] })),
        pengakuanKolom: k.pengakuan_kolom, pengakuanLabel: nama(k.pengakuan_kolom),
        pengakuan: pen.filter((p: any) => p.komponen_id === k.id).map((p: any) => ({ nilai: p.nilai, persen: Number(p.persen) })),
      })),
    };
  }
  return hasil;
}

/**
 * Syarat kelayakan (gerbang) dan pita rupiah per pendaftaran
 * reward/penalty/nominal — bagian yang menentukan apakah dan berapa rupiah
 * yang dibayar. Kunci hasil = id pendaftaran (indikator_target.id).
 */
export async function muatMekanismeTarget(targetIds: string[]): Promise<Record<string, import("@/lib/laporan-indikator").MekanismeTarget>> {
  if (!targetIds.length) return {};
  const [tg, gb, pt] = await Promise.all([
    q<any>(`SELECT t.id, t.peran, t.jenis_nilai, t.nilai_efek, t.pemilih_id, d.nama AS pemilih_nama
              FROM indikator_target t LEFT JOIN indikator_def d ON d.id = t.pemilih_id
             WHERE t.id = ANY($1::uuid[]) AND t.peran IN ('reward','penalty','nominal')`, [targetIds]),
    q<any>(`SELECT g.target_id, g.label, g.sumber_id, d.nama AS sumber_nama, g.operator, g.nilai
              FROM indikator_gerbang g LEFT JOIN indikator_def d ON d.id = g.sumber_id
             WHERE g.target_id = ANY($1::uuid[]) ORDER BY g.urutan`, [targetIds]),
    q<any>(`SELECT target_id, nilai_min, nilai_max, nominal, kelas FROM indikator_nominal
             WHERE target_id = ANY($1::uuid[])
             ORDER BY CASE kelas WHEN 'large' THEN 0 WHEN 'medium' THEN 1 WHEN 'small' THEN 2 ELSE 3 END, nominal DESC`, [targetIds]),
  ]);
  const n = (v: any) => (v === null || v === undefined ? null : Number(v));
  const hasil: Record<string, any> = {};
  for (const t of tg) {
    hasil[t.id] = {
      peran: t.peran, jenisNilai: t.jenis_nilai, nilaiEfek: n(t.nilai_efek),
      pemilihId: t.pemilih_id, pemilihNama: t.pemilih_nama,
      gerbang: gb.filter((g: any) => g.target_id === t.id).map((g: any) => ({
        label: g.label, sumberId: g.sumber_id, sumberNama: g.sumber_nama, operator: g.operator, nilai: Number(g.nilai) })),
      pita: pt.filter((p: any) => p.target_id === t.id).map((p: any) => ({ min: n(p.nilai_min), max: n(p.nilai_max), nominal: Number(p.nominal), kelas: p.kelas ?? null })),
    };
  }
  return hasil;
}

/** Aturan kebijakan yang berlaku pada periode laporan (atau semuanya bila periode null). */
export async function muatAturanLaporan(periode: string | null): Promise<import("@/lib/laporan-indikator").AturanLaporan[]> {
  const rows = await q<any>(
    `SELECT id, nama, jenis, persen, jabatan_pola, kondisi, produk, ambang_kpi, min_produk,
            to_char(berlaku_mulai, 'YYYY-MM-DD') AS mulai, to_char(berlaku_sampai, 'YYYY-MM-DD') AS sampai, aktif
       FROM aturan_kebijakan
      WHERE $1::date IS NULL OR ($1::date >= berlaku_mulai AND (berlaku_sampai IS NULL OR $1::date <= berlaku_sampai))
      ORDER BY jenis DESC, nama`, [periode]);
  return rows.map((r: any) => ({
    id: r.id, nama: r.nama, jenis: r.jenis, persen: Number(r.persen), jabatanPola: r.jabatan_pola,
    kondisi: r.kondisi, produk: r.produk, ambangKpi: Number(r.ambang_kpi), minProduk: Number(r.min_produk),
    berlakuMulai: r.mulai, berlakuSampai: r.sampai, aktif: r.aktif,
  }));
}
