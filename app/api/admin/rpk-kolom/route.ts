import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { daftarKolomRpk, katalogLoc, periksaAturan, periodeRpk, settingRpk, sqlAturan } from "@/lib/rpk-db";
import { KUNCI_RPK, periksaRumus, TIPE_UNTUK, type KolomRpk } from "@/lib/rpk";
import { kolomDipakai, urai } from "@/lib/rpk-rumus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MENU = "admin_rpk_kolom";

/** Jumlah kontrak yang lolos aturan, per cabang. */
async function hitungKontrak(aturan: any, loc: Awaited<ReturnType<typeof katalogLoc>>) {
  const params: any[] = [];
  const [r] = await q<any>(
    `SELECT COALESCE(sum(n), 0)::int AS kontrak, count(*)::int AS cabang, COALESCE(max(n), 0)::int AS terbanyak,
            (SELECT count(*) FROM data_mentah)::int AS semua
       FROM (SELECT norm_wilayah(c.cabang) AS cabang, count(*) AS n FROM data_mentah d JOIN cabang_api c ON c.branch_id = d.branch_id
              WHERE ${sqlAturan(aturan, loc, params)} GROUP BY 1) x`, params);
  return r;
}

export const GET = handler(async (req) => {
  await requireMenu(MENU);
  const loc = await katalogLoc();

  // Nilai yang ada di satu kolom teks, untuk pilihan syarat.
  const minta = new URL(req.url).searchParams.get("nilai");
  if (minta) {
    const k = loc.find((x) => x.kolom === minta && x.jenis === "teks");
    if (!k) return Response.json({ nilai: [] });
    const rows = await q<{ v: string }>(
      `SELECT DISTINCT "${k.kolom}" AS v FROM data_mentah WHERE btrim("${k.kolom}") <> '' ORDER BY 1 LIMIT 201`);
    return Response.json({ nilai: rows.length > 200 ? [] : rows.map((r) => r.v) });
  }

  // Mencari pengguna untuk ditambahkan ke akses nasional.
  const cari = (new URL(req.url).searchParams.get("pengguna") ?? "").trim();
  if (cari) {
    return Response.json({ pengguna: await q(
      `SELECT nik, nama, jabatan, cabang FROM app_user
        WHERE aktif AND bisa_login AND (nik ILIKE $1 OR nama ILIKE $1) ORDER BY nama LIMIT 20`, [`%${cari.replace(/[\\%_]/g, "\\$&")}%`]) });
  }

  const [kolom, { aturan, beku }, terisi, contoh, nasional] = await Promise.all([
    daftarKolomRpk(), settingRpk(),
    q<any>(`SELECT e.key AS kode, count(*)::int AS n FROM rpk_isian i, jsonb_each_text(i.nilai) e
             WHERE i.periode = $1::date AND e.value IS NOT NULL GROUP BY 1`, [periodeRpk()]),
    // Baris contoh untuk pratinjau rumus.
    q<any>(`SELECT ${loc.map((k) => `"${k.kolom}"${k.jenis === "tanggal" ? "::text" : k.jenis === "angka" ? "::float8" : ""} AS "${k.kolom}"`).join(", ")}
              FROM data_mentah WHERE ovd_days > 0 ORDER BY id LIMIT 5`),
    q<any>(`SELECT n.nik, COALESCE(u.nama, '(tidak terdaftar)') AS nama, u.jabatan, u.cabang, COALESCE(u.aktif AND u.bisa_login AND u.suspended_at IS NULL, false) AS login
              FROM rpk_nasional n LEFT JOIN app_user u ON u.nik = n.nik ORDER BY u.nama`).catch((e) => { if (e?.code === "42P01") return []; throw e; }),
  ]);
  return Response.json({
    kolom, aturan, beku, nasional, loc, contoh, hitung: await hitungKontrak(aturan, loc),
    terisi: Object.fromEntries(terisi.map((r) => [r.kode, r.n])),
  });
});

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "kolom";

/** Menambah atau mengubah satu kolom. */
export const POST = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const b = await req.json();
  const [kolom, loc] = await Promise.all([daftarKolomRpk(), katalogLoc()]);
  const lama = b.kode ? kolom.find((k) => k.kode === b.kode) : undefined;
  if (b.kode && !b.baru && !lama) throw new HttpError(404, "Kolom tidak ditemukan. Muat ulang halaman.");

  const asal = (lama?.asal ?? b.asal) as KolomRpk["asal"];
  if (!TIPE_UNTUK[asal]) throw new HttpError(400, "Jenis kolom tidak dikenal.");
  const label = String(b.label ?? "").trim().replace(/\s+/g, " ");
  if (!label || label.length > 60) throw new HttpError(400, "Nama kolom wajib diisi, maksimal 60 huruf.");
  if (kolom.some((k) => k !== lama && k.label.toLowerCase() === label.toLowerCase())) throw new HttpError(400, `Nama "${label}" sudah dipakai kolom lain.`);
  if (!TIPE_UNTUK[asal].includes(b.tipe)) throw new HttpError(400, "Tipe tidak cocok untuk kolom ini.");
  const lebar = Math.min(480, Math.max(70, Math.round(Number(b.lebar)) || 150));

  let kode = lama?.kode ?? "";
  if (!lama) {
    if (asal === "loc") {
      kode = String(b.kode ?? "");
      if (!loc.some((k) => k.kolom === kode)) throw new HttpError(400, "Pilih kolom LOC.");
      if (kolom.some((k) => k.kode === kode)) throw new HttpError(400, "Kolom LOC itu sudah ada di RPK.");
    } else {
      const dasar = (asal === "rumus" ? "r_" : "i_") + slug(label);
      const pakai = new Set([...kolom.map((k) => k.kode), ...loc.map((k) => k.kolom)]);
      kode = dasar;
      for (let i = 2; pakai.has(kode); i++) kode = `${dasar}_${i}`;
    }
  }

  let opsi = {}, rumus: string | null = null;
  if (b.tipe === "pilihan") {
    const daftar = [...new Map((Array.isArray(b.opsi?.daftar) ? b.opsi.daftar : []).map((x: any) => String(x).trim()).filter(Boolean)
      .map((x: string) => [x.toLowerCase(), x])).values()] as string[];
    if (!daftar.length) throw new HttpError(400, "Isi minimal satu pilihan.");
    if (daftar.length > 100 || daftar.some((x) => x.length > 80)) throw new HttpError(400, "Maksimal 100 pilihan, masing-masing 80 huruf.");
    opsi = { daftar };
  } else if (b.tipe === "daftar_tanggal") {
    opsi = { mulai: b.opsi?.mulai === "hari_ini" ? "hari_ini" : "awal", sampai: b.opsi?.sampai === "akhir_depan" ? "akhir_depan" : "akhir" };
  }
  if (asal === "rumus") {
    rumus = String(b.rumus ?? "").trim();
    const salah = periksaRumus(kode, rumus, kolom.filter((k) => k !== lama), new Set(loc.map((k) => k.kolom)));
    if (salah) throw new HttpError(400, salah);
  }

  const kunci = kode === KUNCI_RPK;
  await q(
    `INSERT INTO rpk_kolom (kode, label, asal, tipe, opsi, rumus, wajib, tampil, lebar, diubah_oleh, urutan)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,(SELECT COALESCE(max(urutan), 0) + 10 FROM rpk_kolom))
     ON CONFLICT (kode) DO UPDATE SET label = EXCLUDED.label, tipe = EXCLUDED.tipe, opsi = EXCLUDED.opsi, rumus = EXCLUDED.rumus,
       wajib = EXCLUDED.wajib, tampil = EXCLUDED.tampil, lebar = EXCLUDED.lebar, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`,
    [kode, label, asal, b.tipe, JSON.stringify(opsi), rumus, asal === "isian" && b.wajib === true, kunci || b.tampil !== false, lebar, admin.nik]);
  await auditLog(admin.sub, lama ? "rpk_kolom.ubah" : "rpk_kolom.tambah", kode, { label, asal, tipe: b.tipe, opsi, rumus });
  return Response.json({ ok: true, kode });
});

/** Urutan kolom, kolom beku, akses nasional, atau aturan kontrak (dengan `uji` hanya menghitung). */
export const PUT = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const b = await req.json();
  if (Array.isArray(b.urutan)) {
    await q(`UPDATE rpk_kolom k SET urutan = x.n * 10 FROM unnest($1::text[]) WITH ORDINALITY x(kode, n) WHERE x.kode = k.kode`, [b.urutan.map(String)]);
    await auditLog(admin.sub, "rpk_kolom.urutan");
    return Response.json({ ok: true });
  }
  if (b.beku !== undefined) {
    const n = Number(b.beku);
    if (!Number.isInteger(n) || n < 0 || n > 10) throw new HttpError(400, "Kolom yang dibekukan maksimal 10.");
    await q(`UPDATE rpk_setting SET beku = $1, diubah_oleh = $2, diubah_pada = now() WHERE id = 1`, [n, admin.nik]);
    await auditLog(admin.sub, "rpk_beku.ubah", undefined, { beku: n });
    return Response.json({ ok: true });
  }
  if (b.nasional) {
    const nik = String(b.nasional.nik ?? "");
    if (b.nasional.hapus) await q(`DELETE FROM rpk_nasional WHERE nik = $1`, [nik]);
    else {
      const r = await q(`INSERT INTO rpk_nasional (nik, ditambah_oleh) SELECT nik, $2 FROM app_user WHERE nik = $1 AND aktif
                         ON CONFLICT (nik) DO UPDATE SET nik = EXCLUDED.nik RETURNING nik`, [nik, admin.nik]);
      if (!r.length) throw new HttpError(400, "NIK tidak terdaftar atau tidak aktif.");
    }
    await auditLog(admin.sub, b.nasional.hapus ? "rpk_nasional.hapus" : "rpk_nasional.tambah", nik);
    return Response.json({ ok: true });
  }
  const loc = await katalogLoc();
  const aturan = periksaAturan(b.aturan, loc);
  if (!b.uji) {
    await q(`INSERT INTO rpk_setting (id, aturan, diubah_oleh) VALUES (1, $1::jsonb, $2)
             ON CONFLICT (id) DO UPDATE SET aturan = EXCLUDED.aturan, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`, [JSON.stringify(aturan), admin.nik]);
    await auditLog(admin.sub, "rpk_aturan.ubah", undefined, aturan);
  }
  return Response.json({ ok: true, aturan, hitung: await hitungKontrak(aturan, loc) });
});

/** Isian cabang yang sudah tersimpan tidak ikut terhapus. */
export const DELETE = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const kode = new URL(req.url).searchParams.get("kode") ?? "";
  if (kode === KUNCI_RPK) throw new HttpError(400, "Agreement No adalah kunci kontrak dan tidak bisa dihapus.");
  const kolom = await daftarKolomRpk();
  const k = kolom.find((x) => x.kode === kode);
  if (!k) throw new HttpError(404, "Kolom tidak ditemukan.");
  // Rumus boleh menyebut kolom LOC yang tidak ditampilkan, jadi hanya isian dan rumus yang ditahan.
  const pemakai = k.asal === "loc" ? [] : kolom.filter((x) => {
    if (x.asal !== "rumus" || x.kode === kode) return false;
    try { return kolomDipakai(urai(x.rumus ?? "")).has(kode); } catch { return false; }
  });
  if (pemakai.length) throw new HttpError(400, `Dipakai rumus ${pemakai.map((x) => x.label).join(", ")}. Ubah rumusnya dulu.`);
  await q(`DELETE FROM rpk_kolom WHERE kode = $1`, [kode]);
  await auditLog(admin.sub, "rpk_kolom.hapus", kode, k);
  return Response.json({ ok: true });
});
