import { q, sql } from "./db";
import {
  type BarisTarget, type BarisRiwayat, type Pita, type Nominal, jenisTarget, samaTarget,
} from "./target-indikator";

const iso = (d: any) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);
const tgl = (d: any) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Semua pendaftaran target di satu periode, lengkap dengan pita & perubahan terakhir. */
export async function muatTarget(periode: string): Promise<BarisTarget[]> {
  const rows = await q<any>(
    `SELECT t.id, t.periode, t.indikator_id, d.nama, d.satuan, d.kali_seratus, t.alias, t.produk, t.peran,
            COALESCE(t.sumber_target, 'manual') AS sumber, t.target_tier_bucket,
            COALESCE((SELECT json_agg(json_build_object('nilai_min', p.nilai_min, 'nilai_max', p.nilai_max,
                               'poin_min', p.poin_min, 'poin_max', p.poin_max) ORDER BY p.urutan)
                        FROM indikator_pita p WHERE p.target_id = t.id), '[]') AS pita,
            COALESCE((SELECT json_agg(json_build_object('nilai_min', n.nilai_min, 'nilai_max', n.nilai_max,
                               'nominal', n.nominal, 'kelas', n.kelas) ORDER BY n.urutan)
                        FROM indikator_nominal n WHERE n.target_id = t.id), '[]') AS nominal,
            r.diubah_pada, r.diubah_oleh, COALESCE(r.jml, 0)::int AS jml
       FROM indikator_target t
       JOIN indikator_def d ON d.id = t.indikator_id
       LEFT JOIN LATERAL (
         SELECT MAX(diubah_pada) AS diubah_pada,
                (ARRAY_AGG(diubah_oleh ORDER BY diubah_pada DESC))[1] AS diubah_oleh, COUNT(*) AS jml
           FROM target_riwayat h
          WHERE h.indikator_id = t.indikator_id AND h.alias = t.alias AND h.produk = t.produk AND h.periode = t.periode
       ) r ON true
      WHERE t.periode = $1::date AND t.aktif AND d.aktif
      ORDER BY d.nama, t.alias, t.produk`, [periode]);
  const angka = (v: any) => (v === null || v === undefined ? null : Number(v));
  return rows.map((r) => ({
    id: r.id, periode: tgl(r.periode), indikatorId: r.indikator_id, indikator: r.nama, satuan: r.satuan,
    kaliSeratus: !!r.kali_seratus, alias: r.alias, produk: r.produk, peran: r.peran ?? "kpi",
    sumber: r.sumber === "target_tier" ? "target_tier" : "manual", bucket: r.target_tier_bucket,
    pita: (r.pita ?? []).map((p: any): Pita => ({ nilai_min: angka(p.nilai_min), nilai_max: angka(p.nilai_max), poin_min: Number(p.poin_min), poin_max: Number(p.poin_max) })),
    nominal: (r.nominal ?? []).map((n: any): Nominal => ({ nilai_min: angka(n.nilai_min), nilai_max: angka(n.nilai_max), nominal: Number(n.nominal), kelas: n.kelas ?? null })),
    diubahPada: iso(r.diubah_pada), diubahOleh: r.diubah_oleh, jmlUbah: r.jml,
  }));
}

/**
 * Tulis target baru ke satu pendaftaran + catat riwayat. Dipanggil di dalam
 * satu transaksi per baris (DELETE pita lama → INSERT pita baru) supaya
 * mesin tidak pernah membaca pendaftaran tanpa pita.
 */
export async function simpanTarget(targetId: string, isi: Pita[] | Nominal[], alasan: string, oleh: string, sumber = "target_indicator") {
  const [t] = await q<any>(
    `SELECT t.id, t.periode, t.indikator_id, d.nama, t.alias, t.produk, t.peran, COALESCE(t.sumber_target,'manual') AS sumber
       FROM indikator_target t JOIN indikator_def d ON d.id = t.indikator_id WHERE t.id = $1`, [targetId]);
  if (!t) throw new Error("Pendaftaran target tidak ditemukan — mungkin baru disimpan ulang dari Create Indicator. Muat ulang halaman.");
  if (t.sumber === "target_tier") throw new Error(`${t.nama} · ${t.alias}: target diambil dari Target Tier, ubah di menu Target Tier.`);
  const jenis = jenisTarget(t.peran);
  const tabel = jenis === "pita" ? "indikator_pita" : "indikator_nominal";
  const lama = jenis === "pita"
    ? await q<any>(`SELECT nilai_min, nilai_max, poin_min, poin_max FROM indikator_pita WHERE target_id = $1 ORDER BY urutan`, [targetId])
    : await q<any>(`SELECT nilai_min, nilai_max, nominal, kelas FROM indikator_nominal WHERE target_id = $1 ORDER BY urutan`, [targetId]);
  const norm = (xs: any[]) => xs.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v === null || k === "kelas" ? v ?? null : Number(v)])));
  const sebelum = norm(lama), sesudah = norm(isi as any[]);
  if (samaTarget(sebelum, sesudah)) return { berubah: false };

  // Satu transaksi: hapus pita lama → tulis pita baru → catat riwayat.
  // Dijalankan berurutan (bukan CTE paralel) karena (target_id, urutan) unik.
  const kolom = jenis === "pita"
    ? "x.nilai_min, x.nilai_max, x.poin_min, x.poin_max"
    : "x.nilai_min, x.nilai_max, x.nominal, x.kelas";
  const tipe = jenis === "pita"
    ? "x(urutan int, nilai_min numeric, nilai_max numeric, poin_min numeric, poin_max numeric)"
    : "x(urutan int, nilai_min numeric, nilai_max numeric, nominal numeric, kelas text)";
  const baris = (isi as any[]).map((x, i) => ({ urutan: i, ...x }));
  await sql.transaction([
    sql(`DELETE FROM ${tabel} WHERE target_id = $1`, [targetId]),
    sql(`INSERT INTO ${tabel} (target_id, urutan, ${kolom.replace(/x\./g, "")})
         SELECT $1, x.urutan, ${kolom} FROM jsonb_to_recordset($2::jsonb) AS ${tipe}`, [targetId, JSON.stringify(baris)]),
    sql(`UPDATE indikator_target SET updated_at = now() WHERE id = $1`, [targetId]),
    sql(`INSERT INTO target_riwayat (periode, indikator_id, indikator, alias, produk, jenis, sebelum, sesudah, alasan, sumber, diubah_oleh)
         VALUES ($1::date, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)`,
        [tgl(t.periode), t.indikator_id, t.nama, t.alias, t.produk, jenis, JSON.stringify(sebelum), JSON.stringify(sesudah), alasan || null, sumber, oleh]),
  ]);
  return { berubah: true };
}

/** Riwayat perubahan. periode null = semua. */
export async function muatRiwayat(periode: string | null, batas = 2000): Promise<BarisRiwayat[]> {
  const rows = await q<any>(
    `SELECT h.id, h.periode, h.indikator, h.alias, h.produk, h.jenis, h.sebelum, h.sesudah, h.alasan, h.sumber,
            h.diubah_oleh, h.diubah_pada, COALESCE(MAX(u.nama), h.diubah_oleh) AS nama_pengubah
       FROM target_riwayat h LEFT JOIN app_user u ON u.nik = h.diubah_oleh
      WHERE $1::date IS NULL OR h.periode = $1::date
      GROUP BY h.id
      ORDER BY h.diubah_pada DESC LIMIT ${Math.max(1, Math.min(10000, batas))}`, [periode]);
  return rows.map((r) => ({
    id: Number(r.id), periode: tgl(r.periode), indikator: r.indikator, alias: r.alias, produk: r.produk, jenis: r.jenis,
    sebelum: r.sebelum ?? [], sesudah: r.sesudah ?? [], alasan: r.alasan, sumber: r.sumber,
    diubahOleh: r.nama_pengubah ?? r.diubah_oleh, diubahPada: iso(r.diubah_pada)!,
  }));
}

/**
 * Dipanggil Create Indicator: bandingkan pita/nominal sebelum & sesudah simpan
 * per jabatan×produk dan catat yang berubah, supaya riwayat lengkap dari mana
 * pun target diubah.
 */
export async function potretTarget(indikatorId: string, periode: string) {
  const rows = await q<any>(
    `SELECT t.alias, t.produk, t.peran,
            COALESCE((SELECT json_agg(json_build_object('nilai_min', p.nilai_min, 'nilai_max', p.nilai_max, 'poin_min', p.poin_min, 'poin_max', p.poin_max) ORDER BY p.urutan) FROM indikator_pita p WHERE p.target_id = t.id), '[]') AS pita,
            COALESCE((SELECT json_agg(json_build_object('nilai_min', n.nilai_min, 'nilai_max', n.nilai_max, 'nominal', n.nominal, 'kelas', n.kelas) ORDER BY n.urutan) FROM indikator_nominal n WHERE n.target_id = t.id), '[]') AS nominal
       FROM indikator_target t WHERE t.indikator_id = $1 AND t.periode = $2::date`, [indikatorId, periode]);
  const norm = (xs: any[]) => (xs ?? []).map((x: any) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v === null || k === "kelas" ? v ?? null : Number(v)])));
  const m = new Map<string, { jenis: "pita" | "nominal"; isi: any[] }>();
  for (const r of rows) {
    const jenis = jenisTarget(r.peran);
    m.set(`${r.alias}|${r.produk}`, { jenis, isi: norm(jenis === "pita" ? r.pita : r.nominal) });
  }
  return m;
}

export async function catatSelisih(indikatorId: string, nama: string, periode: string,
  lama: Map<string, { jenis: "pita" | "nominal"; isi: any[] }>, baru: Map<string, { jenis: "pita" | "nominal"; isi: any[] }>, oleh: string) {
  for (const [k, b] of baru) {
    const a = lama.get(k);
    if (!a) continue;                       // pendaftaran baru: bukan perubahan target
    if (a.jenis === b.jenis && samaTarget(a.isi, b.isi)) continue;
    const [alias, produk] = k.split("|");
    await q(
      `INSERT INTO target_riwayat (periode, indikator_id, indikator, alias, produk, jenis, sebelum, sesudah, alasan, sumber, diubah_oleh)
       VALUES ($1::date, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, NULL, 'create_indicator', $9)`,
      [periode, indikatorId, nama, alias, produk, b.jenis, JSON.stringify(a.jenis === b.jenis ? a.isi : []), JSON.stringify(b.isi), oleh]);
  }
}
