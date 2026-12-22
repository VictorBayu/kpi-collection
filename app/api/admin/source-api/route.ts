import { randomBytes } from "crypto";
import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, sql, auditLog } from "@/lib/db";
import { daftarSumber, namaTabelSumber, satuSumber, SUMBER_UTAMA_BAWAAN, type Sumber } from "@/lib/sumber";
import { FORMAT_TANGGAL, tarikSumber, ujiSumber } from "@/lib/tarik-sumber";
import { API_BAWAAN } from "@/lib/api-bawaan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Nilai header rahasia tidak pernah dikirim ke peramban. */
const TUTUP = "••••••";
const POLA_KODE = /^[a-z][a-z0-9_]{1,30}$/;
const POLA_KOLOM = /^[a-z][a-z0-9_]{0,50}$/;
const TIPE: Record<string, string> = { angka: "NUMERIC(18,2)", teks: "TEXT", tanggal: "DATE" };
const TERPAKAI = new Set(["id", "agreement_no", "aktif", "catatan", "ditarik_pada", "diperbarui"]);
const tokenBaru = () => randomBytes(24).toString("hex");
const siput = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

function urlSah(v: unknown): string {
  try {
    const u = new URL(String(v ?? "").trim());
    if (!/^https?:$/.test(u.protocol) || /^(localhost|127\.|0\.|169\.254\.|\[)/i.test(u.hostname)) throw 0;
    return u.toString();
  } catch { throw new HttpError(400, "Alamat API tidak sah. Sertakan https:// di depannya."); }
}

/** Konfigurasi dari layar; header yang ditutup diisi kembali dari yang tersimpan. */
function bacaDraf(b: any, lama: Sumber | null): Sumber {
  const t = (v: any) => (String(v ?? "").trim() || null);
  const nama = String(b.nama ?? "").trim().slice(0, 80);
  const header: Record<string, string> = {};
  for (const h of Array.isArray(b.header) ? b.header : []) {
    const k = String(h?.nama ?? "").trim(), v = String(h?.nilai ?? "");
    if (!k) continue;
    if (!/^[A-Za-z0-9-]+$/.test(k)) throw new HttpError(400, `Nama header "${k}" tidak sah.`);
    header[k] = v === TUTUP ? lama?.header[k] ?? "" : v;
  }
  // Header rahasia lama tidak boleh ikut terkirim ke server lain.
  const url = urlSah(b.url);
  const pindah = lama?.url && new URL(lama.url).host !== new URL(url).host;
  if (pindah && (b.header ?? []).some((h: any) => h?.nilai === TUTUP)) throw new HttpError(400, "Alamat server berubah. Isi ulang nilai header rahasianya.");
  return {
    ...SUMBER_UTAMA_BAWAAN, kode: lama?.kode ?? "", nama, jenis: "api", tabel: lama?.tabel ?? "", kunci_gabung: "agreement_no",
    field_kunci: t(b.field_kunci), url, metode: b.metode === "POST" ? "POST" : "GET", header, badan: lama?.badan ?? null,
    per_cabang: b.per_cabang !== false, param_cabang: b.per_cabang !== false ? t(b.param_cabang) : null,
    param_tanggal: t(b.param_tanggal), format_tanggal: FORMAT_TANGGAL.includes(b.format_tanggal) ? b.format_tanggal : FORMAT_TANGGAL[0],
    param_halaman: t(b.param_halaman), param_ukuran: t(b.param_ukuran), ukuran_halaman: Math.min(5000, Math.max(1, Math.round(Number(b.ukuran_halaman)) || 300)),
    jalur_data: t(b.jalur_data), jalur_total: null, aktif: b.aktif !== false,
  };
}

async function isi() {
  const [sumber, kolom, log, ubahan] = await Promise.all([
    daftarSumber(),
    q<any>(`SELECT kolom, label, jenis, field_api, sumber, COALESCE(ditarik, true) AS ditarik FROM mentah_kolom WHERE NOT COALESCE(turunan, false) AND sumber <> 'api' ORDER BY urutan, kolom`),
    q<any>(`SELECT kode, mulai, durasi_ms, berhasil, baris, pesan, pemicu FROM (
              SELECT *, row_number() OVER (PARTITION BY kode ORDER BY mulai DESC) AS n FROM sumber_tarik_log) x WHERE n <= 10 ORDER BY mulai DESC`),
    q<any>(`SELECT a.kode, a.url, a.diubah_pada, a.diubah_oleh || COALESCE(' - ' || u.nama, '') AS oleh FROM api_bawaan a LEFT JOIN app_user u ON u.nik = a.diubah_oleh`),
  ]);
  return {
    sumber: sumber.filter((s) => s.jenis === "api").map((s) => ({
      ...s, header: Object.keys(s.header).map((nama) => ({ nama, nilai: TUTUP })), badan: undefined,
      kolom: kolom.filter((k) => k.sumber === s.kode), log: log.filter((l) => l.kode === s.kode),
    })),
    bawaan: API_BAWAAN.map((a) => { const u = ubahan.find((x) => x.kode === a.kode); return { ...a, urlAsli: a.url, url: u?.url ?? a.url, oleh: u?.oleh ?? null }; }),
  };
}

export const GET = handler(async () => { await requireMenu("admin_source_api"); return Response.json(await isi()); });

/** Menyimpan sumber beserta field yang diambil. Tanpa `kode` = membuat baru. */
export const POST = handler(async (req) => {
  const admin = await requireMenu("admin_source_api");
  const b = await req.json();

  if (b.bawaan) {
    const a = API_BAWAAN.find((x) => x.kode === b.bawaan);
    if (!a) throw new HttpError(400, "API bawaan tidak dikenal.");
    if (b.url === null) await q(`DELETE FROM api_bawaan WHERE kode = $1`, [a.kode]);
    else await q(`INSERT INTO api_bawaan (kode, url, diubah_oleh) VALUES ($1, $2, $3)
                  ON CONFLICT (kode) DO UPDATE SET url = EXCLUDED.url, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`, [a.kode, urlSah(b.url), admin.nik]);
    await auditLog(admin.sub, "source_api.bawaan", a.kode, { url: b.url });
    return Response.json({ ok: true, ...(await isi()) });
  }

  const lama = b.kode ? await satuSumber(String(b.kode)) : null;
  if (b.kode && lama?.jenis !== "api") throw new HttpError(404, "Sumber tidak ditemukan.");
  const d = bacaDraf(b, lama);
  if (d.nama.length < 2) throw new HttpError(400, "Nama sumber belum diisi.");
  if (!d.field_kunci) throw new HttpError(400, "Pilih field yang berisi nomor kontrak.");

  const kode = lama?.kode ?? siput(d.nama).replace(/^[^a-z]+/, "").slice(0, 30).replace(/_+$/, "");
  if (!POLA_KODE.test(kode)) throw new HttpError(400, "Nama sumber harus memuat huruf.");
  const tabel = lama?.tabel ?? namaTabelSumber(kode);
  if (!lama) {
    const [ada] = await q<any>(`SELECT EXISTS (SELECT 1 FROM sumber_data WHERE kode = $1) OR to_regclass('public.' || $2::text) IS NOT NULL AS ada`, [kode, tabel]);
    if (ada.ada) throw new HttpError(400, `Nama "${d.nama}" sudah pernah dipakai. Pakai nama lain.`);
  }

  // Field → kolom. Nama kolom unik di semua sumber, jadi yang bentrok diberi awalan kode.
  const minta: any[] = Array.isArray(b.field) ? b.field : [];
  const semua = await q<{ kolom: string; sumber: string; field_api: string | null }>(`SELECT kolom, COALESCE(sumber,'api') AS sumber, field_api FROM mentah_kolom`);
  const nama = new Set(semua.map((k) => k.kolom));
  const milik = new Map(semua.filter((k) => k.sumber === kode && k.field_api).map((k) => [k.field_api!, k.kolom]));
  const baru: { kolom: string; field: string; jenis: string; label: string }[] = [];
  const dipilih = new Set<string>();
  for (const f of minta) {
    const field = String(f?.field ?? "").trim();
    if (!field || field === d.field_kunci || dipilih.has(field)) continue;
    dipilih.add(field);
    if (milik.has(field)) continue;
    if (!TIPE[f.jenis]) throw new HttpError(400, `Jenis field "${field}" tidak dikenal.`);
    let k = siput(field); if (!/^[a-z]/.test(k)) k = "f_" + k;
    if (nama.has(k) || TERPAKAI.has(k)) k = `${kode}_${k}`;
    k = k.slice(0, 48); const dasar = k;
    for (let i = 2; nama.has(k); i++) k = `${dasar}_${i}`;
    if (!POLA_KOLOM.test(k)) throw new HttpError(400, `Field "${field}" tidak bisa dijadikan kolom.`);
    nama.add(k);
    baru.push({ kolom: k, field, jenis: f.jenis, label: siput(field).split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ").slice(0, 80) || field });
  }
  if (!dipilih.size) throw new HttpError(400, "Pilih minimal satu field selain nomor kontrak.");

  const p = [kode, d.nama, d.field_kunci, d.url, d.metode, JSON.stringify(d.header), d.per_cabang, d.param_cabang, d.param_tanggal, d.format_tanggal,
    d.param_halaman, d.param_ukuran, d.ukuran_halaman, d.jalur_data, d.aktif];
  const langkah: any[] = [];
  if (!lama) {
    for (const t of [tabel, `${tabel}_staging`]) langkah.push(sql(
      `CREATE TABLE ${t} (id BIGSERIAL PRIMARY KEY, "agreement_no" TEXT NOT NULL, aktif BOOLEAN NOT NULL DEFAULT true, catatan TEXT,
         ditarik_pada TIMESTAMPTZ NOT NULL DEFAULT now(), diperbarui TIMESTAMPTZ)`, []));
    langkah.push(sql(`CREATE UNIQUE INDEX uq_${tabel}_kunci ON ${tabel} ("agreement_no")`, []));
    langkah.push(sql(
      `INSERT INTO sumber_data (kode, nama, field_kunci, url, metode, header, per_cabang, param_cabang, param_tanggal, format_tanggal,
                                param_halaman, param_ukuran, ukuran_halaman, jalur_data, aktif, jenis, tabel, kunci_gabung, token_cron)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,'api',$16,'agreement_no',$17)`, [...p, tabel, tokenBaru()]));
  } else {
    langkah.push(sql(
      `UPDATE sumber_data SET nama=$2, field_kunci=$3, url=$4, metode=$5, header=$6::jsonb, per_cabang=$7, param_cabang=$8, param_tanggal=$9,
              format_tanggal=$10, param_halaman=$11, param_ukuran=$12, ukuran_halaman=$13, jalur_data=$14, aktif=$15, token_cron=COALESCE(token_cron, $16)
        WHERE kode=$1`, [...p, tokenBaru()]));
    // Field yang dilepas berhenti ditarik; kolomnya tetap ada supaya rumus yang memakainya tidak rusak.
    langkah.push(sql(`UPDATE mentah_kolom SET ditarik = (field_api = ANY($2::text[])) WHERE sumber = $1 AND NOT COALESCE(turunan,false) AND field_api IS NOT NULL`, [kode, [...dipilih]]));
  }
  for (const k of baru) {
    for (const t of [tabel, `${tabel}_staging`]) langkah.push(sql(`ALTER TABLE ${t} ADD COLUMN "${k.kolom}" ${TIPE[k.jenis]}`, []));
    langkah.push(sql(`INSERT INTO mentah_kolom (kolom, label, jenis, agregat, kelompok, urutan, field_api, bawaan, aktif, sumber, ditarik)
                      VALUES ($1,$2,$3,$4,$5,900,$6,false,true,$7,true)`, [k.kolom, k.label, k.jenis, k.jenis === "angka", d.nama, k.field, kode]));
  }
  await sql.transaction(langkah);
  await auditLog(admin.sub, lama ? "source_api.ubah" : "source_api.tambah", kode, { url: d.url, kolomBaru: baru.map((k) => k.kolom) });
  return Response.json({ ok: true, kode, ...(await isi()) });
});

/** Uji konfigurasi (belum tentu tersimpan), tarik sekarang, atau ganti token. */
export const PATCH = handler(async (req) => {
  const admin = await requireMenu("admin_source_api");
  const b = await req.json();
  const lama = b.kode ? await satuSumber(String(b.kode)) : null;
  if (b.aksi === "uji") return Response.json(await ujiSumber(bacaDraf(b.draf ?? {}, lama?.jenis === "api" ? lama : null)));
  if (lama?.jenis !== "api") throw new HttpError(404, "Sumber tidak ditemukan.");
  if (b.aksi === "tarik") {
    const hasil = await tarikSumber(lama.kode);
    await auditLog(admin.sub, "source_api.tarik", lama.kode, { berhasil: hasil.berhasil, baris: hasil.baris });
    return Response.json({ hasil, ...(await isi()) });
  }
  if (b.aksi === "token") {
    await q(`UPDATE sumber_data SET token_cron = $2 WHERE kode = $1`, [lama.kode, tokenBaru()]);
    await auditLog(admin.sub, "source_api.token", lama.kode);
    return Response.json(await isi());
  }
  throw new HttpError(400, "Aksi tidak dikenal.");
});

/** Menghapus sumber yang kolomnya tidak dipakai di mana pun. Tabel datanya dibiarkan. */
export const DELETE = handler(async (req) => {
  const admin = await requireMenu("admin_source_api");
  const s = await satuSumber(new URL(req.url).searchParams.get("kode") ?? "");
  if (s?.jenis !== "api") throw new HttpError(404, "Sumber tidak ditemukan.");
  const pakai = await q<{ nama: string }>(
    `WITH k AS (SELECT kolom FROM mentah_kolom WHERE sumber = $1)
     SELECT DISTINCT 'indikator ' || d.nama AS nama FROM indikator_def d
       LEFT JOIN indikator_komponen c ON c.indikator_id = d.id LEFT JOIN indikator_syarat y ON y.komponen_id = c.id
      WHERE d.sumber_kode = $1 OR c.kolom IN (SELECT kolom FROM k) OR c.pengakuan_kolom IN (SELECT kolom FROM k) OR y.kolom IN (SELECT kolom FROM k)
     UNION SELECT 'kolom turunan ' || t.kolom FROM kolom_turunan t JOIN k ON (COALESCE(t.ekspresi_sql,'') || COALESCE(t.aturan::text,'')) ~ ('\\m' || k.kolom || '\\M')
     UNION SELECT 'tabel parameter ' || p.nama FROM param_tabel p JOIN param_dimensi m ON m.tabel_id = p.id WHERE m.kolom_sumber IN (SELECT kolom FROM k)`, [s.kode]);
  if (pakai.length) throw new HttpError(400, `Masih dipakai ${pakai.map((p) => p.nama).join(", ")}. Nonaktifkan saja, atau lepaskan dulu.`);
  await sql.transaction([sql(`DELETE FROM mentah_kolom WHERE sumber = $1`, [s.kode]), sql(`DELETE FROM sumber_data WHERE kode = $1`, [s.kode])]);
  await auditLog(admin.sub, "source_api.hapus", s.kode, { tabel: s.tabel });
  return Response.json({ ok: true, ...(await isi()) });
});
