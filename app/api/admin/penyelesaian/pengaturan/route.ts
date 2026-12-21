import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, sql, auditLog } from "@/lib/db";
import { muatSetting, muatTarif } from "@/lib/penyelesaian-hitung";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async () => {
  await requireMenu("admin_penyelesaian");
  const [setting, t] = await Promise.all([muatSetting(), muatTarif()]);
  return Response.json({ setting, ...t });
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
    };
    if (!nilai.status_lunas.length) throw new HttpError(400, "Status kontrak pelunasan minimal satu.");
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
