import { requireMenu, handler, HttpError } from "@/lib/auth";
import { q, auditLog } from "@/lib/db";
import { daftarKelompok, daftarKolomRpk, jabatanRpk, katalogLoc, periksaAturan, periodeRpk, rapiJabatan, periksaTampilan, settingRpk, sqlKelompok } from "@/lib/rpk-db";
import { KUNCI_RPK, periksaRumus, terapkanTata, TIPE_UNTUK, type KelompokRpk, type KolomRpk, type TataKolom } from "@/lib/rpk";
import { periksaRiwayat, PERLU_V61, ukuranRiwayat } from "@/lib/rpk-riwayat";
import { kolomDipakai, urai } from "@/lib/rpk-rumus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MENU = "admin_rpk_kolom";

/** Jumlah kontrak yang masuk salah satu RPK ini, per cabang. */
async function hitungKontrak(kelompok: KelompokRpk[], loc: Awaited<ReturnType<typeof katalogLoc>>) {
  const params: any[] = [];
  const [r] = await q<any>(
    `SELECT COALESCE(sum(n), 0)::int AS kontrak, count(*)::int AS cabang, COALESCE(max(n), 0)::int AS terbanyak,
            (SELECT count(*) FROM data_mentah)::int AS semua
       FROM (SELECT norm_wilayah(c.cabang) AS cabang, count(*) AS n FROM data_mentah d JOIN cabang_api c ON c.branch_id = d.branch_id
              WHERE ${sqlKelompok(kelompok, loc, params)} GROUP BY 1) x`, params);
  return r;
}

export const GET = handler(async (req) => {
  await requireMenu(MENU);
  const loc = await katalogLoc();

  if (new URL(req.url).searchParams.has("riwayat")) {
    const { riwayat } = await settingRpk();
    if (!riwayat) throw new HttpError(409, PERLU_V61);
    return Response.json({ riwayat, ukuran: await ukuranRiwayat() });
  }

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

  const [kolom, { beku, tampilan }, terisi, contoh, nasional, kelompok, jabatan] = await Promise.all([
    daftarKolomRpk(), settingRpk(),
    q<any>(`SELECT e.key AS kode, count(*)::int AS n FROM rpk_isian i, jsonb_each_text(i.nilai) e
             WHERE i.periode = $1::date AND e.value IS NOT NULL GROUP BY 1`, [periodeRpk()]),
    // Baris contoh untuk pratinjau rumus.
    q<any>(`SELECT ${loc.map((k) => `"${k.kolom}"${k.jenis === "tanggal" ? "::text" : k.jenis === "angka" ? "::float8" : ""} AS "${k.kolom}"`).join(", ")}
              FROM data_mentah WHERE ovd_days > 0 ORDER BY id LIMIT 5`),
    q<any>(`SELECT n.nik, COALESCE(u.nama, '(tidak terdaftar)') AS nama, u.jabatan, u.cabang, COALESCE(u.aktif AND u.bisa_login AND u.suspended_at IS NULL, false) AS login
              FROM rpk_nasional n LEFT JOIN app_user u ON u.nik = n.nik ORDER BY u.nama`).catch((e) => { if (e?.code === "42P01") return []; throw e; }),
    daftarKelompok(),
    q<{ jabatan: string }>(`SELECT DISTINCT jabatan FROM app_user WHERE peran = 'atasan' AND aktif AND jabatan IS NOT NULL ORDER BY 1`),
  ]);
  const [hitung, ...perKelompok] = await Promise.all([hitungKontrak(kelompok, loc), ...kelompok.map((k) => hitungKontrak([k], loc))]);
  return Response.json({
    kolom, nasional, loc, contoh, hitung, tampilan, kelompok: kelompok.map((k, i) => ({ ...k, tata: { beku: k.tata?.beku ?? beku, kolom: terapkanTata(kolom, k.tata).map((x) => ({ kode: x.kode, tampil: x.tampil, wajib: x.wajib })) }, hitung: perKelompok[i] })),
    jabatan: [...new Set(jabatan.filter((j) => jabatanRpk(j.jabatan)).map((j) => rapiJabatan(j.jabatan)))],
    terisi: Object.fromEntries(terisi.map((r) => [r.kode, r.n])),
  });
});

/** Susunan kolom per RPK baru ada sesudah migrasi v59. */
async function kelompokBertata() {
  const k = await daftarKelompok();
  if (k.some((x) => !x.tata)) throw new HttpError(409, "Jalankan dulu db/schema-rpk-tata-v59.sql di Neon.");
  return k as (KelompokRpk & { tata: TataKolom })[];
}
const simpanTata = (id: number, tata: TataKolom, nik: string) =>
  q<any>(`UPDATE rpk_kelompok SET tata = $2::jsonb, diubah_oleh = $3, diubah_pada = now() WHERE id = $1 RETURNING id`, [id, JSON.stringify(tata), nik]);

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "kolom";

/** Menambah atau mengubah satu kolom. */
export const POST = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const b = await req.json();
  const [kolom, loc, kelompok] = await Promise.all([daftarKolomRpk(), katalogLoc(), kelompokBertata()]);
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
    const rapi = (x: any) => String(x ?? "").trim().replace(/\s+/g, " ");
    const label: any[] = Array.isArray(b.opsi?.label) ? b.opsi.label : [];
    const isi = new Map<string, { v: string; l: string }>();
    (Array.isArray(b.opsi?.daftar) ? b.opsi.daftar : []).forEach((x: any, i: number) => {
      const v = rapi(x), l = rapi(label[i]), ada = isi.get(v.toLowerCase());
      if (!v) return;
      // Yang tersimpan di isian hanya pilihannya, jadi labelnya harus bisa dipastikan dari situ.
      if (ada && ada.l.toLowerCase() !== l.toLowerCase()) throw new HttpError(400, `"${v}" ada di dua label. Satu pilihan hanya boleh punya satu label.`);
      if (!ada) isi.set(v.toLowerCase(), { v, l });
    });
    const daftar = [...isi.values()];
    if (!daftar.length) throw new HttpError(400, "Isi minimal satu pilihan.");
    if (daftar.length > 100 || daftar.some((x) => x.v.length > 80 || x.l.length > 60)) throw new HttpError(400, "Maksimal 100 pilihan, masing-masing 80 huruf, dan label 60 huruf.");
    // Yang selabel dirapatkan; yang tanpa label di depan supaya tidak terbaca milik label sebelumnya.
    const urut = [...new Set(["", ...daftar.map((x) => x.l.toLowerCase())])];
    daftar.sort((x, y) => urut.indexOf(x.l.toLowerCase()) - urut.indexOf(y.l.toLowerCase()));
    opsi = { daftar: daftar.map((x) => x.v), ...(daftar.some((x) => x.l) && { label: daftar.map((x) => x.l) }) };
  } else if (b.tipe === "daftar_tanggal") {
    opsi = { mulai: b.opsi?.mulai === "hari_ini" ? "hari_ini" : "awal", sampai: b.opsi?.sampai === "akhir_depan" ? "akhir_depan" : "akhir" };
  }
  if (asal === "rumus") {
    rumus = String(b.rumus ?? "").trim();
    const salah = periksaRumus(kode, rumus, kolom.filter((k) => k !== lama), new Set(loc.map((k) => k.kolom)));
    if (salah) throw new HttpError(400, salah);
  }

  const kunci = kode === KUNCI_RPK;
  const minta = new Map((Array.isArray(b.rpk) ? b.rpk : []).map((x: any) => [Number(x?.id), x]));
  const letak = kelompok.map((g) => {
    const x: any = minta.get(g.id), lama = g.tata.kolom.find((t) => t.kode === kode);
    const tampil = kunci || (x ? x.tampil === true : lama?.tampil ?? false);
    return { g, kode, tampil, wajib: asal === "isian" && tampil && (x ? x.wajib === true : lama?.wajib ?? false) };
  });
  await q(
    `INSERT INTO rpk_kolom (kode, label, asal, tipe, opsi, rumus, wajib, tampil, lebar, diubah_oleh, urutan)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,(SELECT COALESCE(max(urutan), 0) + 10 FROM rpk_kolom))
     ON CONFLICT (kode) DO UPDATE SET label = EXCLUDED.label, tipe = EXCLUDED.tipe, opsi = EXCLUDED.opsi, rumus = EXCLUDED.rumus,
       wajib = EXCLUDED.wajib, tampil = EXCLUDED.tampil, lebar = EXCLUDED.lebar, diubah_oleh = EXCLUDED.diubah_oleh, diubah_pada = now()`,
    [kode, label, asal, b.tipe, JSON.stringify(opsi), rumus, letak.some((x) => x.wajib), letak.some((x) => x.tampil), lebar, admin.nik]);
  for (const { g, ...t } of letak) {
    const ada = g.tata.kolom.some((x) => x.kode === kode);
    await simpanTata(g.id, { ...g.tata, kolom: ada ? g.tata.kolom.map((x) => x.kode === kode ? t : x) : [...g.tata.kolom, t] }, admin.nik);
  }
  await auditLog(admin.sub, lama ? "rpk_kolom.ubah" : "rpk_kolom.tambah", kode, { label, asal, tipe: b.tipe, opsi, rumus, rpk: letak.map(({ g, ...t }) => ({ rpk: g.nama, ...t })) });
  return Response.json({ ok: true, kode });
});

/** Susunan kolom satu RPK, akses nasional, atau satu RPK (dengan `uji` hanya menghitung). */
export const PUT = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const b = await req.json();
  if (b.tata) {
    const g = (await kelompokBertata()).find((k) => k.id === Number(b.tata.id));
    if (!g) throw new HttpError(404, "RPK ini sudah dihapus. Muat ulang halaman.");
    const beku = Number(b.tata.beku);
    if (!Number.isInteger(beku) || beku < 0 || beku > 10) throw new HttpError(400, "Kolom yang dibekukan maksimal 10.");
    const isi: TataKolom["kolom"] = (Array.isArray(b.tata.kolom) ? b.tata.kolom : []).map((x: any) => ({ kode: String(x?.kode), tampil: x?.tampil === true, wajib: x?.wajib === true }));
    if (!isi.length) throw new HttpError(400, "Susunan kolom kosong. Muat ulang halaman.");
    // Dirapikan lewat daftar kolom yang sebenarnya, jadi kode asing atau ganda tidak ikut tersimpan.
    const unik = [...new Map(isi.map((x) => [x.kode, x])).values()];
    const tata = { beku, kolom: terapkanTata(await daftarKolomRpk(), { beku, kolom: unik }).map((k) => ({ kode: k.kode, tampil: k.tampil, wajib: k.asal === "isian" && k.wajib })) };
    await simpanTata(g.id, tata, admin.nik);
    await auditLog(admin.sub, "rpk_tata.ubah", g.nama, tata);
    return Response.json({ ok: true });
  }
  if (b.riwayat) {
    if (!(await settingRpk()).riwayat) throw new HttpError(409, PERLU_V61);
    const [kolom, loc] = await Promise.all([daftarKolomRpk(), katalogLoc()]);
    const riwayat = periksaRiwayat(b.riwayat, kolom, loc);
    await q(`UPDATE rpk_setting SET riwayat = $1::jsonb, diubah_oleh = $2, diubah_pada = now() WHERE id = 1`, [JSON.stringify(riwayat), admin.nik]);
    await auditLog(admin.sub, "rpk_riwayat.atur", undefined, riwayat);
    return Response.json({ riwayat });
  }
  if (b.tampilan) {
    if (!(await settingRpk()).adaTampilan) throw new HttpError(409, "Jalankan dulu db/schema-rpk-tampilan-v62.sql di Neon.");
    const tampilan = periksaTampilan(b.tampilan);
    await q(`UPDATE rpk_setting SET tampilan = $1::jsonb, diubah_oleh = $2, diubah_pada = now() WHERE id = 1`, [JSON.stringify(tampilan), admin.nik]);
    await auditLog(admin.sub, "rpk_tampilan.atur", undefined, tampilan);
    return Response.json({ tampilan });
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
  if (!b.kelompok) throw new HttpError(400, "Permintaan tidak dikenal. Muat ulang halaman.");
  const loc = await katalogLoc();
  const aturan = periksaAturan(b.kelompok.aturan, loc);
  let id = Number(b.kelompok.id) || 0;
  const nama = String(b.kelompok.nama ?? "").trim().replace(/\s+/g, " ");
  const jabatan = [...new Set((Array.isArray(b.kelompok.jabatan) ? b.kelompok.jabatan : []).map((j: any) => rapiJabatan(String(j))))] as string[];
  if (!b.uji) {
    if (!nama || nama.length > 30) throw new HttpError(400, "Nama RPK wajib diisi, maksimal 30 huruf.");
    if (!jabatan.length) throw new HttpError(400, "Pilih minimal satu jabatan.");
    if (jabatan.length > 50 || jabatan.some((j) => !jabatanRpk(j) || j.length > 60)) throw new HttpError(400, "RPK hanya untuk jabatan BCH.");
    try {
      const r = id
        ? await q<any>(`UPDATE rpk_kelompok SET nama = $2, jabatan = $3::text[], aturan = $4::jsonb, diubah_oleh = $5, diubah_pada = now() WHERE id = $1 RETURNING id`,
            [id, nama, jabatan, JSON.stringify(aturan), admin.nik])
        : await q<any>(`INSERT INTO rpk_kelompok (nama, jabatan, aturan, diubah_oleh, tata)
                   VALUES ($1, $2::text[], $3::jsonb, $4, (SELECT tata FROM rpk_kelompok ORDER BY id LIMIT 1)) RETURNING id`,
            [nama, jabatan, JSON.stringify(aturan), admin.nik]);
      if (!r.length) throw new HttpError(404, "RPK ini sudah dihapus. Muat ulang halaman.");
      id = r[0].id;
    } catch (e: any) {
      if (e?.code === "42P01") throw new HttpError(409, "Jalankan dulu db/schema-rpk-kelompok-v58.sql di Neon.");
      if (e?.code === "42703") throw new HttpError(409, "Jalankan dulu db/schema-rpk-tata-v59.sql di Neon.");
      if (e?.code === "23505") throw new HttpError(400, `Nama "${nama}" sudah dipakai RPK lain.`);
      throw e;
    }
    await auditLog(admin.sub, "rpk_kelompok.simpan", String(id), { nama, jabatan, aturan });
  }
  const k = { id, nama, jabatan, aturan, tata: null };
  return Response.json({ ok: true, kelompok: k, hitung: await hitungKontrak([k], loc) });
});

/** Isian cabang yang sudah tersimpan tidak ikut terhapus. */
export const DELETE = handler(async (req) => {
  const admin = await requireMenu(MENU);
  const p = new URL(req.url).searchParams;
  if (p.has("kelompok")) {
    const r = await q<any>(`DELETE FROM rpk_kelompok WHERE id = $1 AND (SELECT count(*) FROM rpk_kelompok) > 1 RETURNING nama, jabatan, aturan`, [Number(p.get("kelompok")) || 0]);
    if (!r.length) throw new HttpError(400, "RPK terakhir tidak bisa dihapus.");
    await auditLog(admin.sub, "rpk_kelompok.hapus", p.get("kelompok")!, r[0]);
    return Response.json({ ok: true });
  }
  const kode = p.get("kode") ?? "";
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
  const potensi = k.asal !== "isian" ? [] : (await daftarKelompok()).filter((g) => g.potensi && (g.potensi.tanggal === kode || g.potensi.kelompok.includes(kode) || g.potensi.nilai.includes(kode) || g.potensi.aturan.syarat.some((s) => s.kolom === kode)));
  if (potensi.length) throw new HttpError(400, "Dipakai aturan potensi. Ubah aturannya dulu.");
  await q(`DELETE FROM rpk_kolom WHERE kode = $1`, [kode]);
  await auditLog(admin.sub, "rpk_kolom.hapus", kode, k);
  return Response.json({ ok: true });
});
