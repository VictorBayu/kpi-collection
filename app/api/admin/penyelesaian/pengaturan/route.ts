import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, sql, auditLog } from "@/lib/db";
import { muatSetting, muatTarif } from "@/lib/penyelesaian-hitung";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Isi dropdown syarat & pengecualian: nilai yang benar-benar muncul di LOC, LOC WO, dan unggahan Biaya/Litigasi. */
async function muatOpsi() {
  const loc = (kolom: "contract_status_hari" | "tipe_lunas") => q<{ nilai: string; jumlah: number }>(
    `SELECT upper(btrim(v)) AS kunci, min(btrim(v)) AS nilai, sum(n)::int AS jumlah FROM (
       SELECT ${kolom} AS v, count(*) AS n FROM data_mentah GROUP BY 1
       UNION ALL SELECT ${kolom}, count(*) FROM data_mentah_wo GROUP BY 1) x
      WHERE btrim(COALESCE(v, '')) NOT IN ('', '-') GROUP BY 1 ORDER BY 3 DESC, 2`);
  const berkas = (tabel: "biaya" | "litigasi", kolom: "reason" | "status" | "tipe") => q<{ nilai: string; jumlah: number }>(
    `SELECT upper(btrim(b.${kolom})) AS kunci, min(btrim(b.${kolom})) AS nilai, count(*)::int AS jumlah
       FROM penyelesaian_${tabel} b JOIN penyelesaian_unggah u ON u.id = b.unggah_id AND u.aktif
      WHERE btrim(COALESCE(b.${kolom}, '')) NOT IN ('', '-') GROUP BY 1 ORDER BY 3 DESC, 2`);
  const [status, tipeLunas, reason, statusBiaya, tipeLitigasi] = await Promise.all([
    loc("contract_status_hari"), loc("tipe_lunas"), berkas("biaya", "reason"), berkas("biaya", "status"), berkas("litigasi", "tipe"),
  ]);
  return { status, tipeLunas, reason, statusBiaya, tipeLitigasi };
}

export const GET = handler(async () => {
  await requireMenu("admin_penyelesaian");
  const [setting, t, opsi] = await Promise.all([muatSetting(), muatTarif(), muatOpsi()]);
  return Response.json({ setting, ...t, opsi });
});

const daftar = (v: any) => (Array.isArray(v) ? v : String(v ?? "").split(/[\n,]/)).map((x: any) => String(x).trim()).filter(Boolean);
const angka = (v: any, nama: string, min = 0, max = Infinity) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${nama} tidak valid.`);
  return n;
};
const opt = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));

/**
 * PUT { setting?, tarif?: [{id, persen, maks, nominal, batas_min, batas_max}], faktor?: [{id, biaya_min, biaya_max, faktor}] }
 * Hanya nilai yang diubah; struktur baris (skema/kategori/kendaraan) tetap.
 */
export const PUT = handler(async (req: Request) => {
  const s = await requireMenu("admin_penyelesaian");
  const b = await req.json();
  const perintah: any[] = [];
  if (b?.setting) {
    const x = b.setting;
    const lit = ["biaya", "budget", "keduanya", "tidak"].includes(x.litigasi_sebagai_biaya) ? x.litigasi_sebagai_biaya : "biaya";
    const nilai = {
      porsi_internal_eksternal: angka(x.porsi_internal_eksternal, "Porsi RAL internal", 0, 100),
      pd_ambang: angka(x.pd_ambang, "Ambang PD", 0, 100),
      pd_tambahan: angka(x.pd_tambahan, "Tambahan PD"),
      reason_tidak_dihitung: daftar(x.reason_tidak_dihitung),
      reason_gugur: daftar(x.reason_gugur),
      litigasi_sebagai_biaya: lit,
      ovd_biaya_min: angka(x.ovd_biaya_min, "OVD minimal faktor biaya", 0, 10000),
      status_lunas: daftar(x.status_lunas).map((v) => v.toUpperCase()),
      tipe_lunas_khusus: daftar(x.tipe_lunas_khusus),
      lunas_otomatis: x.lunas_otomatis !== false,
      lunas_mulai: String(x.lunas_mulai ?? ""),
      ral_hari: angka(x.ral_hari ?? NaN, "Start Date RAL", 0, 90),
      status_biaya: daftar(x.status_biaya),
      tipe_litigasi: daftar(x.tipe_litigasi),
      ovd_sp: angka(x.ovd_sp, "Batas OVD SP percepatan", 0, 31),
    };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nilai.lunas_mulai) || Number.isNaN(Date.parse(nilai.lunas_mulai))) throw new HttpError(400, "Tanggal mulai pelunasan belum diisi.");
    if (!Number.isInteger(nilai.ral_hari)) throw new HttpError(400, "Start Date RAL harus bilangan bulat, 0 sampai 90 hari.");
    if (!nilai.status_biaya.length) throw new HttpError(400, "Status Biaya minimal satu.");
    if (!nilai.tipe_litigasi.length) throw new HttpError(400, "Tipe Litigasi minimal satu. Untuk tidak menghitungnya, pilih Tidak ada pada Litigasi yang mengurangi.");
    if ((lit === "biaya" || lit === "budget") && !nilai.tipe_litigasi.some((v) => v.toLowerCase() === lit)) throw new HttpError(400, `Litigasi yang mengurangi memakai ${lit === "biaya" ? "Biaya" : "Budget"}, tetapi tipe itu belum dipilih di Syarat.`);
    if (!Number.isInteger(nilai.ovd_sp)) throw new HttpError(400, "Batas OVD SP percepatan harus bilangan bulat.");
    if (!nilai.status_lunas.length) throw new HttpError(400, "Status kontrak pelunasan minimal satu.");
    // Nilai baru harus ada di data; yang sudah tersimpan boleh tetap walau bulan ini tidak muncul.
    const [lama, opsi] = await Promise.all([muatSetting(), muatOpsi()]);
    const periksa = (isi: string[], tersimpan: string[], ada: { nilai: string }[], nama: string) => {
      const sah = new Set([...tersimpan, ...ada.map((o) => o.nilai)].map((v) => v.toUpperCase()));
      const asing = isi.find((v) => !sah.has(v.toUpperCase()));
      if (asing) throw new HttpError(400, `${nama} "${asing}" tidak ditemukan di data.`);
    };
    const reasonLama = [...lama.reason_tidak_dihitung, ...lama.reason_gugur];
    periksa(nilai.status_lunas, lama.status_lunas, opsi.status, "Status kontrak");
    periksa(nilai.tipe_lunas_khusus, lama.tipe_lunas_khusus, opsi.tipeLunas, "Tipe pelunasan");
    periksa([...nilai.reason_tidak_dihitung, ...nilai.reason_gugur], reasonLama, opsi.reason, "Jenis biaya");
    periksa(nilai.status_biaya, lama.status_biaya, opsi.statusBiaya, "Status Biaya");
    periksa(nilai.tipe_litigasi, lama.tipe_litigasi, opsi.tipeLitigasi, "Tipe Litigasi");
    const gugur = new Set(nilai.reason_gugur.map((v) => v.toUpperCase()));
    const ganda = nilai.reason_tidak_dihitung.find((v) => gugur.has(v.toUpperCase()));
    if (ganda) throw new HttpError(400, `"${ganda}" tidak bisa sekaligus menjadi Biaya yang tidak mengurangi dan Biaya pihak ketiga.`);
    perintah.push(sql(`UPDATE penyelesaian_setting SET nilai = $1::jsonb, diubah_oleh = $2, diubah_pada = now() WHERE id = 1`, [JSON.stringify(nilai), s.nik ?? s.sub]));
  }
  for (const t of Array.isArray(b?.tarif) ? b.tarif : []) {
    const persen = opt(t.persen), maks = opt(t.maks), nominal = opt(t.nominal);
    if ([persen, maks, nominal].some((v) => v !== null && (!Number.isFinite(v) || v < 0))) throw new HttpError(400, "Angka tarif tidak boleh negatif.");
    if (persen !== null && persen > 100) throw new HttpError(400, "Persen tarif maksimal 100.");
    perintah.push(sql(`UPDATE penyelesaian_tarif SET persen = $2, maks = $3, nominal = $4 WHERE id = $1`, [Number(t.id), persen, maks, nominal]));
  }
  for (const f of Array.isArray(b?.faktor) ? b.faktor : []) {
    perintah.push(sql(`UPDATE penyelesaian_faktor_biaya SET biaya_min = $2, biaya_max = $3, faktor = $4 WHERE id = $1`,
      [Number(f.id), opt(f.biaya_min), opt(f.biaya_max), angka(f.faktor, "Faktor biaya", 0, 100)]));
  }
  if (!perintah.length) throw new HttpError(400, "Tidak ada perubahan.");
  await sql.transaction(perintah);
  await auditLog(s.sub, "penyelesaian.pengaturan", undefined, { setting: !!b?.setting, tarif: b?.tarif?.length ?? 0, faktor: b?.faktor?.length ?? 0 });
  const [setting, t] = await Promise.all([muatSetting(), muatTarif()]);
  return Response.json({ ok: true, setting, ...t });
});
