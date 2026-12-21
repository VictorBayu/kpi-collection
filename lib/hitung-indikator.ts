import { q } from "./db";
import { susunRumus, susunPenyebut, bacaRumus, RumusSalah, type Komponen, type Syarat } from "./rumus";
import { hitungSemuaTurunan } from "./turunan";
import { daftarSumber, sumberUtama, penunjukKolom, gabungUntuk } from "./sumber";
import { sumberUntukPeriode, type SumberMentah } from "./arsip-mentah";

/**
 * Mesin hitung indikator.
 *
 * Mengubah data mentah dari API menjadi baris KPI, mengikuti definisi rumus
 * yang dirakit admin. Menggantikan peran unggahan Excel untuk periode
 * berjalan; periode lampau tetap dari Excel dan tidak disentuh berkas ini.
 *
 * Penghitungan dilakukan per pasangan indikator-dan-produk, bukan per
 * indikator saja. Pemegang jabatan MIX menangani dua produk, dan angka
 * pencapaiannya untuk R2 tidak boleh tercampur dengan R4 walau orangnya
 * sama — keduanya baris terpisah dengan target masing-masing.
 */

export type HasilHitung = {
  indikator: number;
  baris: number;
  /** Baris insentif yang terbentuk dari gabungan skor indikator. */
  insentif: number;
  periode: string;
  gagal: { indikator: string; pesan: string }[];
  /** true bila dihitung dari Rekon Data EOM (bukan data_mentah langsung). */
  dariArsip: boolean;
};

type DefIndikator = {
  id: string;
  nama: string;
  satuan: string;
  kali_seratus: boolean;
  peran_pic: "staff" | "spv" | "bch";
  /** pic = baris milik PIC; cabang = seluruh baris cabang tempat ia PIC. */
  cakupan?: "pic" | "cabang";
  /** Peran PIC lain yang ikut dihitung dengan rumus yang sama. */
  peran_pic_tambahan?: string[];
  komponen: Komponen[];
};

/**
 * Skor KPI terendah yang mungkin diperoleh.
 *
 * Skala penilaian perusahaan adalah 1-5: 1 berarti "tidak mencapai apa
 * pun", bukan nol. Ada TIGA jalan yang sebelumnya menembus lantai itu:
 * pita yang poin terendahnya disetel 0; interpolasi lurus tiga-ambang
 * (3 x nilai / target_kpi3) yang memang menuju nol saat pencapaiannya
 * nol; dan -- yang paling sering -- rumus yang tidak menghasilkan angka
 * sama sekali (NULL), misalnya karena orangnya tidak memegang satu
 * kontrak pun di produk itu, atau karena penyebut rasionya nol.
 *
 * Ketiganya berakhir sama: skornya berhenti di 1.
 *
 * Lantai ini HANYA untuk peran 'kpi' dan 'reguler' -- lihat alasannya di
 * ekspresi `skor` di hitungSatu().
 */
const SKOR_MINIMUM = 1;

/** Kolom NIK yang dipakai mengelompokkan, sesuai peran pemegang indikator. */
const KOLOM_PIC: Record<string, string> = {
  staff: "nik_staff",
  spv: "nik_spv",
  bch: "nik_bch",
};

/** Periode berjalan: tanggal 1 bulan ini, waktu Jakarta. */
export function periodeBerjalan(): string {
  const jkt = new Date(Date.now() + 7 * 3600 * 1000);
  return `${jkt.getUTCFullYear()}-${String(jkt.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Katalog kolom yang boleh dipakai rumus.
 *
 * Dibaca dari database, bukan ditulis di kode, supaya penambahan kolom
 * cukup lewat satu baris INSERT. Yang penting: pencocokannya tetap ketat —
 * kolom di luar katalog ditolak sebelum menyentuh SQL.
 */
async function muatKatalog() {
  const [rows, daftar] = await Promise.all([
    q<{ kolom: string; label: string; jenis: string; sumber: string }>(
      `SELECT kolom, label, jenis, COALESCE(sumber,'api') AS sumber FROM mentah_kolom`),
    daftarSumber(),
  ]);

  const sah = new Set(rows.map((r) => r.kolom));
  const label = new Map(rows.map((r) => [r.kolom, r.label]));
  const sumberKolom = new Map(rows.map((r) => [r.kolom, r.sumber]));

  const peta = new Map(daftar.map((s) => [s.kode, s]));
  const utama = sumberUtama(daftar);

  /**
   * Sumber yang tersentuh selama satu rumus dirakit.
   *
   * Dicatat sambil jalan, bukan ditebak di muka: hanya sumber yang benar-
   * benar dipakai rumusnya yang perlu digabung, dan penggabungan yang
   * tidak perlu membuat setiap perhitungan membayar ongkos join tanpa
   * alasan.
   */
  const dipakai = new Set<string>();

  return {
    /** Mengembalikan nama kolom yang aman ditempel ke SQL, atau melempar. */
    kolomSah(kode: string): string {
      if (!sah.has(kode)) {
        throw new RumusSalah(`Kolom "${kode}" tidak ada di katalog data mentah.`);
      }
      const s = sumberKolom.get(kode) ?? utama.kode;
      dipakai.add(s);
      return penunjukKolom(kode, s, utama.kode);
    },
    labelKolom: (k: string) => label.get(k) ?? k,
    /**
     * Klausa gabung untuk seluruh sumber tambahan yang tersentuh rumus
     * terakhir. Kosong bila rumusnya hanya memakai data utama.
     */
    gabungDipakai: () => gabungUntuk(dipakai, peta, utama),
    /** Dikosongkan sebelum merakit rumus berikutnya. */
    resetPakai: () => dipakai.clear(),
  };
}

/** Seluruh definisi indikator aktif beserta komponen dan syaratnya. */
async function muatIndikator(): Promise<DefIndikator[]> {
  const def = await q<any>(
    `SELECT id, nama, satuan, kali_seratus, peran_pic, cakupan, peran_pic_tambahan
       FROM indikator_def WHERE aktif ORDER BY nama`);
  if (!def.length) return [];

  const ids = def.map((d) => d.id);

  const komponen = await q<any>(
    `SELECT id, indikator_id, urutan, agregat, kolom, operator_sebelum,
            gabung_syarat, pengakuan_kolom
       FROM indikator_komponen WHERE indikator_id = ANY($1::uuid[])
      ORDER BY indikator_id, urutan`, [ids]);

  const [syarat, pengakuan] = komponen.length
    ? await Promise.all([
        q<any>(
          `SELECT komponen_id, kolom, operator, nilai
             FROM indikator_syarat WHERE komponen_id = ANY($1::uuid[])
            ORDER BY komponen_id, urutan`,
          [komponen.map((k) => k.id)]),
        q<any>(
          `SELECT komponen_id, nilai, persen
             FROM indikator_pengakuan WHERE komponen_id = ANY($1::uuid[])
            ORDER BY komponen_id, urutan`,
          [komponen.map((k) => k.id)]),
      ])
    : [[], []];

  const perPengakuan = new Map<string, { nilai: string; persen: number }[]>();
  for (const b of pengakuan) {
    const arr = perPengakuan.get(b.komponen_id) ?? [];
    arr.push({ nilai: b.nilai, persen: Number(b.persen) });
    perPengakuan.set(b.komponen_id, arr);
  }

  const perKomponen = new Map<string, Syarat[]>();
  for (const s of syarat) {
    const arr = perKomponen.get(s.komponen_id) ?? [];
    arr.push({ kolom: s.kolom, operator: s.operator, nilai: s.nilai ?? [] });
    perKomponen.set(s.komponen_id, arr);
  }

  const perIndikator = new Map<string, Komponen[]>();
  for (const k of komponen) {
    const arr = perIndikator.get(k.indikator_id) ?? [];
    arr.push({
      agregat: k.agregat,
      kolom: k.kolom,
      operator_sebelum: k.operator_sebelum,
      gabung_syarat: k.gabung_syarat,
      syarat: perKomponen.get(k.id) ?? [],
      pengakuan_kolom: k.pengakuan_kolom,
      pengakuan: perPengakuan.get(k.id) ?? [],
    });
    perIndikator.set(k.indikator_id, arr);
  }

  return def.map((d) => ({ ...d, komponen: perIndikator.get(d.id) ?? [] }));
}

/**
 * Menghitung satu indikator untuk satu produk, lalu menyimpan hasilnya.
 *
 * Baris data mentah disaring dua kali sebelum diagregasi: hanya baris
 * berproduk yang sedang dihitung, dan hanya milik orang yang jabatannya
 * benar-benar terdaftar untuk pasangan indikator-produk ini. Penyaringan
 * kedua penting supaya staf yang kebetulan memegang kontrak R4 tapi tidak
 * pernah didaftarkan ke indikator R4 tidak tiba-tiba muncul dinilai.
 */
async function hitungSatu(
  d: DefIndikator,
  produk: string,
  periode: string,
  kat: Awaited<ReturnType<typeof muatKatalog>>,
  sumber: SumberMentah,
  semua?: Map<string, DefIndikator>,
): Promise<number> {
  const params: any[] = [];
  kat.resetPakai();
  const ekspresi = susunRumus(
    { komponen: d.komponen, kali_seratus: d.kali_seratus },
    kat.kolomSah, params,
  );
  // Target Tier bisa berisi cabang bertarget RASIO dan cabang bertarget
  // AMOUNT dalam satu produk. Cabang amount dinilai dengan rumus indikator
  // pendamping (indikator_amount_id) — dihitung berdampingan di sini.
  const pendamping = await q<{ id: string }>(
    `SELECT DISTINCT indikator_amount_id AS id FROM indikator_target
      WHERE indikator_id = $1 AND produk = $2 AND periode = $3::date AND aktif
        AND sumber_target = 'target_tier' AND indikator_amount_id IS NOT NULL`,
    [d.id, produk, periode]);
  if (pendamping.length > 1) {
    throw new Error("Pendaftaran indikator ini memakai lebih dari satu rumus amount untuk produk yang sama; samakan dulu di Create Indicator.");
  }
  const defAmount = pendamping[0] ? semua?.get(pendamping[0].id) : undefined;
  if (pendamping[0] && !defAmount) {
    throw new Error("Indikator rumus amount yang dipilih tidak aktif / tidak ditemukan.");
  }
  const ekspresiAmount = defAmount
    ? susunRumus({ komponen: defAmount.komponen, kali_seratus: false }, kat.kolomSah, params)
    : "NULL::numeric";
  // Saldo awal = penyebut rumus rasio (bahan kerja), supaya kolom "Saldo
  // awal" di Data KPI terisi untuk baris hasil API, bukan hanya impor Excel.
  const ekspresiSaldo = susunPenyebut(
    { komponen: d.komponen, kali_seratus: false }, kat.kolomSah, params) ?? "NULL::numeric";
  // Sumber tambahan digabung hanya bila rumusnya benar-benar memakainya.
  const joinPendukung = kat.gabungDipakai();

  const kolomNik = KOLOM_PIC[d.peran_pic] ?? "nik_staff";
  // Semua kolom PIC yang dipilih (utama + tambahan), tanpa duplikat.
  const kolomList = [...new Set([kolomNik,
    ...(d.peran_pic_tambahan ?? []).map((p) => KOLOM_PIC[p]).filter(Boolean)])];
  // NIK unik per baris dari kolom-kolom itu: satu baris tidak terhitung dua
  // kali walau NIK yang sama kebetulan ada di dua kolom PIC.
  const lateralNik = (a: string) =>
    `CROSS JOIN LATERAL (SELECT DISTINCT x AS nik FROM (VALUES ${kolomList.map((k) => `(${a}.${k})`).join(", ")}) t(x) WHERE x IS NOT NULL) `;
  const catatan = bacaRumus(
    { komponen: d.komponen, kali_seratus: d.kali_seratus }, kat.labelKolom);

  // Parameter tambahan diberi nomor lanjutan dari yang sudah dipakai rumus.
  const pIndikator = `$${params.push(d.id)}`;
  const pProduk    = `$${params.push(produk)}`;
  const pPeriode   = `$${params.push(periode)}`;
  // Jabatan menurut arsip periode ini (null = pakai app_user.jabatan).
  const pJabPeriode = `$${params.push(sumber.jabatanPeriode ? JSON.stringify(sumber.jabatanPeriode) : null)}`;
  const pNama      = `$${params.push(d.nama)}`;
  const pSatuan    = `$${params.push(d.satuan)}`;
  const pKali      = `$${params.push(!!d.kali_seratus)}::boolean`;
  const pCatatan   = `$${params.push(catatan)}`;

  /**
   * Skor dari pencapaian.
   *
   * Kalau target ini punya pita (indikator_pita), pakai interpolasi pita —
   * ini bentuk umum yang menggantikan tiga ambang tetap, dan mendukung
   * berapa pun banyaknya tingkat, termasuk target yang dipakai indikator
   * berperan 'tier' (di sana poin pita adalah nomor tier itu sendiri).
   *
   * Kalau tidak ada pita terdaftar, jatuh balik ke tiga ambang KPI3/4/5
   * lama dengan interpolasi lurus, supaya indikator yang belum dipindah
   * ke pita tetap jalan seperti sebelumnya.
   */
  // Pita KPI dibaca "> min s.d. <= max" dengan puncak band x.99 (SE Rev 26,
  // Lampiran A); pita tier/nominal tetap memakai poin_dari_pita().
  const skorPita = `(CASE WHEN g.peran IN ('kpi','reguler')
                          THEN poin_kpi_dari_pita(g.target_id, g.nilai)
                          ELSE poin_dari_pita(g.target_id, g.nilai) END)`;
  const skorLama = `
    CASE
      WHEN g.nilai IS NULL OR g.target_kpi3 IS NULL THEN NULL
      WHEN g.target_kpi5 IS NOT NULL AND g.nilai >= g.target_kpi5 THEN 5
      WHEN g.target_kpi5 IS NOT NULL AND g.target_kpi4 IS NOT NULL
           AND g.nilai >= g.target_kpi4 AND g.target_kpi5 <> g.target_kpi4
        THEN 4 + (g.nilai - g.target_kpi4) / (g.target_kpi5 - g.target_kpi4)
      WHEN g.target_kpi4 IS NOT NULL AND g.nilai >= g.target_kpi3
           AND g.target_kpi4 <> g.target_kpi3
        THEN 3 + (g.nilai - g.target_kpi3) / (g.target_kpi4 - g.target_kpi3)
      WHEN g.nilai >= g.target_kpi3 THEN 3
      WHEN g.target_kpi3 = 0 THEN 0
      ELSE GREATEST(0, 3 * g.nilai / NULLIF(g.target_kpi3, 0))
    END`;
  /**
   * Mesin Target Tier (indikator bersumber tabel target_tier).
   * Arah: bucket Delq makin KECIL makin baik; Coll1-30 makin BESAR makin
   * baik. Agar satu rumus melayani keduanya, nilai & tangga Delq dibalik
   * tandanya (dikali -1) sebelum dibandingkan.
   *  - standard: ambang = t{tier_aktif}. Lolos -> skor = tier_aktif;
   *    tidak lolos -> 1. Ambang kosong -> tidak bisa dinilai (NULL).
   *  - rasio: kelima t1..t5 wajib terisi (NULL -> tidak bisa dinilai,
   *    tidak jatuh ke standard). BERTANGGA, bukan interpolasi: skor = n
   *    tertinggi (5..1) yang t{n}-nya sudah terlampaui pencapaian, searah
   *    indikator. Belum melewati t1 -> skor 1 (lantai, bukan 0).
   */
  const arah = `(CASE WHEN g.target_tier_bucket LIKE 'delq%' THEN -1 ELSE 1 END)`;
  const v = (x: string) => `(${arah} * ${x})`;
  const skorTargetTier = `
    CASE
      WHEN NOT g.tt_ada THEN NULL
      WHEN g.mekanisme_target_tier = 'rasio' THEN
        CASE
          WHEN g.tt1 IS NULL OR g.tt2 IS NULL OR g.tt3 IS NULL OR g.tt4 IS NULL OR g.tt5 IS NULL THEN NULL
          WHEN ${v("g.nilai")} >= ${v("g.tt5")} THEN 5
          WHEN ${v("g.nilai")} >= ${v("g.tt4")} THEN 4
          WHEN ${v("g.nilai")} >= ${v("g.tt3")} THEN 3
          WHEN ${v("g.nilai")} >= ${v("g.tt2")} THEN 2
          ELSE 1
        END
      ELSE
        CASE
          WHEN g.tt_tier IS NULL THEN NULL
          WHEN (CASE g.tt_tier WHEN 1 THEN g.tt1 WHEN 2 THEN g.tt2 WHEN 3 THEN g.tt3
                               WHEN 4 THEN g.tt4 ELSE g.tt5 END) IS NULL THEN NULL
          WHEN ${v("g.nilai")} >= ${v(`(CASE g.tt_tier WHEN 1 THEN g.tt1 WHEN 2 THEN g.tt2 WHEN 3 THEN g.tt3 WHEN 4 THEN g.tt4 ELSE g.tt5 END)`)}
            THEN g.tt_tier
          ELSE 1
        END
    END`;

  const skorMentah = `
    CASE
      WHEN g.nilai IS NULL THEN NULL
      WHEN g.sumber_target = 'target_tier' THEN (${skorTargetTier})
      WHEN g.ada_pita THEN ${skorPita}
      ELSE (${skorLama})
    END`;

  /**
   * Skor akhir: SKOR_MINIMUM untuk apa pun yang berada di bawahnya --
   * termasuk yang tidak menghasilkan angka sama sekali.
   *
   * SKOR KOSONG IKUT DINAIKKAN, dan ini bagian yang mudah keliru.
   * Terdaftar di sebuah indikator berarti DINILAI; kalau rumusnya tidak
   * menghasilkan angka (orangnya tidak memegang kontrak di produk itu,
   * atau penyebut rasionya nol), yang benar adalah nilai terendah pada
   * skala, bukan "tidak punya skor". Membiarkannya NULL membuat seluruh
   * total terbobot orang itu ikut NULL, dan layar menampilkannya sebagai
   * 0,00 -- angka yang bahkan tidak ada di skala 1-5.
   *
   * `pencapaian` sengaja DIBIARKAN NULL. Jadi Tracing tetap jujur: tidak
   * ada pencapaian yang terukur, tapi skornya minimum. Membuatnya nol
   * akan mengaburkan beda antara "tidak ada datanya" dan "datanya ada,
   * hasilnya nol".
   *
   * Dibatasi pada peran 'kpi' dan 'reguler' dengan sengaja. Peran 'tier'
   * TIDAK boleh ikut: di sana angka skor bukan nilai KPI melainkan NOMOR
   * TIER (lihat hitungInsentif, `MAX(ROUND(k.skor_kpi)) FILTER (WHERE
   * k.peran = 'tier')`). Menaikkannya dari 0 ke 1 berarti diam-diam
   * memberi tier 1 kepada orang yang sebenarnya tidak masuk tier mana
   * pun -- dan tier 1 punya nominal rupiah di tabel insentif_tier.
   * Peran 'reward', 'penalty', 'nominal', dan 'pendukung' juga dibiarkan
   * apa adanya karena nominalnya berasal dari `pencapaian`, bukan dari
   * skor ini; menaikkan skornya hanya akan menyesatkan pembaca Tracing.
   *
   * Yang menjaga lantai ini tidak berubah jadi rupiah adalah
   * insentif_pagu.skor_minimal (bawaannya 3): skor 1 tetap di bawah
   * ambang, jadi nominalnya nol. Kalau ada jabatan yang skor_minimal-nya
   * disetel <= 1, di sanalah lantai ini mulai membayar -- periksa di
   * layar Pagu Insentif sebelum menyimpulkan angkanya keliru.
   */
  const skor = `
    CASE
      WHEN g.peran NOT IN ('kpi','reguler') THEN g.skor_mentah
      WHEN g.skor_mentah IS NULL OR g.skor_mentah < ${SKOR_MINIMUM}
        THEN ${SKOR_MINIMUM}
      ELSE g.skor_mentah
    END`;

  const sql = `
    WITH terdaftar AS (
      SELECT u.nik, u.nama, COALESCE(jp_per.jab, u.jabatan) AS jabatan, u.cabang, u.area,
             t.id AS target_id, t.peran, t.jenis_nilai, t.nilai_efek,
             t.sumber_target, t.target_tier_bucket, t.mekanisme_target_tier,
             t.bobot_kpi, t.bobot_insentif, t.faktor_pengakuan,
             t.target_kpi3, t.target_kpi4, t.target_kpi5,
             EXISTS (SELECT 1 FROM indikator_pita p WHERE p.target_id = t.id) AS ada_pita
        FROM indikator_target t
        JOIN jabatan_produk jp ON jp.alias = t.alias AND jp.produk = t.produk
        JOIN app_user u ON u.aktif
        LEFT JOIN LATERAL (
          SELECT ${pJabPeriode}::jsonb ->> u.nik AS jab
        ) jp_per ON TRUE
       WHERE norm_jabatan(COALESCE(jp_per.jab, u.jabatan)) = t.alias
         AND t.periode = ${pPeriode}::date
         AND t.indikator_id = ${pIndikator} AND t.produk = ${pProduk} AND t.aktif
    ),
    hitung AS (${d.cakupan === "cabang" ? `
      -- Cakupan CABANG: orang dipetakan ke cabang tempat ia muncul sebagai
      -- PIC (nama cabang dari cabang_api, jadi semua branch_id bernama sama
      -- ikut), lalu rumus dihitung atas SELURUH baris cabang itu.
      SELECT pc.nik, (${ekspresi}) AS nilai, (${ekspresiAmount}) AS nilai_amount, (${ekspresiSaldo}) AS saldo
        FROM ${sumber.ekspresiDari(params)} dm
        JOIN cabang_api ca_dm ON ca_dm.branch_id = dm.branch_id
        JOIN (
          SELECT DISTINCT v2.nik, upper(btrim(ca2.cabang)) AS cab
            FROM ${sumber.ekspresiDari(params)} dm2
            ${lateralNik("dm2")}v2
            JOIN cabang_api ca2 ON ca2.branch_id = dm2.branch_id
           WHERE upper(btrim(COALESCE(dm2.product, ''))) = upper(${pProduk})
        ) pc ON pc.cab = upper(btrim(ca_dm.cabang))${joinPendukung}
       WHERE upper(btrim(COALESCE(dm.product, ''))) = upper(${pProduk})
       GROUP BY pc.nik` : `
      SELECT v.nik, (${ekspresi}) AS nilai, (${ekspresiAmount}) AS nilai_amount, (${ekspresiSaldo}) AS saldo
        FROM ${sumber.ekspresiDari(params)} dm${joinPendukung}
        ${lateralNik("dm")}v
       WHERE upper(btrim(COALESCE(dm.product, ''))) = upper(${pProduk})
       GROUP BY v.nik`}
    ),
    -- Pengakuan sebagian diterapkan di sini, sebelum dicocokkan ke
    -- pita/target apa pun — bukan cuma di tampilan. Jabatan yang
    -- menghandle lebih dari satu produk (mis. MBS MIX di R2 dan R4) bisa
    -- diberi faktor < 100 di pendaftarannya, supaya pencapaian mentah
    -- yang ikut dinilai memang cuma porsi kerjanya di produk ini — bukan
    -- seluruh portofolio produk itu dihitung penuh untuknya. 100 (nilai
    -- baku) berarti tidak mengubah apa pun.
    gabung AS (
      SELECT t.nik, t.nama, t.jabatan, t.cabang, t.area, t.target_id, t.peran,
             t.jenis_nilai, t.nilai_efek, t.bobot_kpi, t.bobot_insentif,
             t.target_kpi3, t.target_kpi4, t.target_kpi5, t.ada_pita, h.saldo,
             t.sumber_target, t.target_tier_bucket, t.mekanisme_target_tier,
             tt.id IS NOT NULL AS tt_ada, tt.tier_aktif AS tt_tier,
             -- Target rasio disimpan sebagai pecahan (0,0601); dinilai dalam
             -- persen (6,01) supaya pencapaian & target di kpi_row terbaca.
             tt.satuan AS tt_satuan,
             tt.t1 * CASE WHEN tt.satuan = 'persen' THEN 100 ELSE 1 END AS tt1,
             tt.t2 * CASE WHEN tt.satuan = 'persen' THEN 100 ELSE 1 END AS tt2,
             tt.t3 * CASE WHEN tt.satuan = 'persen' THEN 100 ELSE 1 END AS tt3,
             tt.t4 * CASE WHEN tt.satuan = 'persen' THEN 100 ELSE 1 END AS tt4,
             tt.t5 * CASE WHEN tt.satuan = 'persen' THEN 100 ELSE 1 END AS tt5,
             tt.tipe_lokasi AS tt_lokasi, tt.cabang_atau_area AS tt_tempat,
             tt.kelompok_produk AS tt_kelompok,
             -- Target amount -> rumus pendamping; target rasio -> rumus ini,
             -- disamakan ke persen (pecahan x100 bila rumusnya belum x100).
             (CASE WHEN t.sumber_target = 'target_tier' AND tt.satuan = 'nominal' THEN h.nilai_amount
                   WHEN t.sumber_target = 'target_tier' AND tt.satuan = 'persen' AND NOT ${pKali} THEN h.nilai * 100
                   ELSE h.nilai END) * t.faktor_pengakuan / 100 AS nilai
        FROM terdaftar t
        LEFT JOIN hitung h ON h.nik = t.nik
        -- Target Tier: dicari per periode, kelompok produk (akhiran alias
        -- MIX/R2/R4, atau kode produk), dan cabang orangnya; bila baris
        -- cabang tidak ada, jatuh ke baris area-nya.
        LEFT JOIN LATERAL (
          SELECT x.* FROM target_tier x
           WHERE t.sumber_target = 'target_tier'
             AND x.periode = ${pPeriode}::date
             AND x.bucket = t.target_tier_bucket
             AND x.kelompok_produk = COALESCE(
                   substring(norm_jabatan(t.jabatan) from '(MIX|R2|R4)$'),
                   upper(${pProduk}))
             AND ((x.tipe_lokasi = 'cabang' AND upper(btrim(x.cabang_atau_area)) = upper(btrim(t.cabang)))
               OR (x.tipe_lokasi = 'area'   AND upper(btrim(x.cabang_atau_area)) = upper(btrim(t.area))))
           ORDER BY (x.tipe_lokasi = 'cabang') DESC
           LIMIT 1
        ) tt ON TRUE
    ),
    -- Skor mentah dihitung SEKALI di sini, bukan tiga kali di dalam
    -- INSERT (skor_kpi, skor_terbobot, skor_terbobot_ins semuanya
    -- memakainya). Selain lebih hemat -- poin_dari_pita() adalah fungsi
    -- plpgsql yang dipanggil per baris -- ini juga menjamin ketiganya
    -- berangkat dari angka yang sama persis.
    skoran AS (
      SELECT g.*, (${skorMentah}) AS skor_mentah FROM gabung g
    )
    INSERT INTO kpi_row
      (periode, nik, nama, jabatan, cabang, produk, indikator, indikator_id,
       bobot, bobot_insentif, saldo_awal, pencapaian, skor_kpi, skor_terbobot, skor_terbobot_ins,
       target_kpi3, target_kpi4, target_kpi5, satuan, catatan,
       peran, jenis_nilai, nilai_efek,
       sumber, batch_id, dihitung_pada)
    SELECT ${pPeriode}::date, g.nik, g.nama, g.jabatan, g.cabang, ${pProduk},
           ${pNama}, ${pIndikator}::uuid,
           g.bobot_kpi, g.bobot_insentif, ROUND(g.saldo::numeric, 2), g.nilai,
           ROUND((${skor})::numeric, 2),
           -- Bobot kosong berarti indikator ini memang tidak ikut skema
           -- tersebut, jadi hasilnya NULL — bukan nol. Nol akan terbaca
           -- sebagai "ikut dinilai tapi tidak dapat apa-apa", padahal
           -- yang benar adalah "tidak ikut dinilai sama sekali". Peran di
           -- luar kpi/reguler (reward, penalty, tier, nominal, pendukung)
           -- juga dipaksa NULL di sini walau bobotnya terisi, supaya baris
           -- semacam itu tidak pernah ikut menyumbang skor KPI atau skor
           -- insentif reguler secara tidak sengaja — sumbangannya ke
           -- nominal dihitung terpisah, bukan lewat jalur bobot ini.
           -- 'pendukung' bahkan tidak membayar apa pun: ia ada semata
           -- supaya angkanya bisa dibaca gerbang dan pemilih pita.
           CASE WHEN g.peran NOT IN ('kpi','reguler') OR g.bobot_kpi IS NULL THEN NULL
                ELSE ROUND((${skor})::numeric * g.bobot_kpi / 100, 2) END,
           CASE WHEN g.peran NOT IN ('kpi','reguler') OR g.bobot_insentif IS NULL THEN NULL
                ELSE ROUND((${skor})::numeric * g.bobot_insentif / 100, 2) END,
           CASE WHEN g.sumber_target = 'target_tier' THEN g.tt3 ELSE g.target_kpi3 END,
           CASE WHEN g.sumber_target = 'target_tier' THEN g.tt4 ELSE g.target_kpi4 END,
           CASE WHEN g.sumber_target = 'target_tier' THEN g.tt5 ELSE g.target_kpi5 END,
           CASE WHEN g.sumber_target = 'target_tier' AND g.tt_satuan = 'nominal' THEN 'rupiah'
                WHEN g.sumber_target = 'target_tier' AND g.tt_satuan = 'persen' THEN 'persen'
                ELSE ${pSatuan} END,
           -- Target yang terpakai ikut disimpan di catatan, supaya hasil
           -- periode lampau tetap bisa dijelaskan walau orangnya pindah
           -- cabang atau tabel target diubah.
           CASE WHEN g.sumber_target <> 'target_tier' THEN ${pCatatan}
                WHEN NOT g.tt_ada THEN ${pCatatan} || ' | TARGET TIER TIDAK DITEMUKAN untuk cabang '
                     || COALESCE(g.cabang, '-') || ' / area ' || COALESCE(g.area, '-')
                     || ' · bucket ' || g.target_tier_bucket
                WHEN g.tt_satuan = 'nominal' AND ${String(!defAmount)}
                  THEN ${pCatatan} || ' | TARGET TIER AMOUNT tapi rumus amount belum dipilih di Create Indicator: '
                     || g.tt_tempat || ' · ' || g.tt_kelompok || ' · ' || g.target_tier_bucket
                WHEN g.mekanisme_target_tier = 'rasio'
                     AND (g.tt1 IS NULL OR g.tt2 IS NULL OR g.tt3 IS NULL OR g.tt4 IS NULL OR g.tt5 IS NULL)
                  THEN ${pCatatan} || ' | TARGET TIER RASIO BELUM LENGKAP (t1..t5 wajib terisi): '
                     || g.tt_tempat || ' · ' || g.tt_kelompok || ' · ' || g.target_tier_bucket
                ELSE ${pCatatan} || ' | Target Tier: ' || g.tt_tempat
                     || CASE WHEN g.tt_lokasi = 'area' THEN ' (area)' ELSE '' END
                     || ' · ' || g.tt_kelompok || ' · ' || g.target_tier_bucket
                     || ' · Tier ' || COALESCE(g.tt_tier::text, '-')
                     || ' · ' || g.mekanisme_target_tier
                     || ' · ' || CASE WHEN g.tt_satuan = 'nominal' THEN 'amount' ELSE 'rasio %' END
                     || ' · t1..t5 = ' || concat_ws(' / ', COALESCE(g.tt1::text,'-'), COALESCE(g.tt2::text,'-'),
                          COALESCE(g.tt3::text,'-'), COALESCE(g.tt4::text,'-'), COALESCE(g.tt5::text,'-'))
           END,
           g.peran, g.jenis_nilai, g.nilai_efek,
           'api', NULL, now()
      FROM skoran g
    ON CONFLICT (nik, periode, indikator_id, produk) WHERE sumber = 'api'
    DO UPDATE SET
      saldo_awal        = EXCLUDED.saldo_awal,
      pencapaian        = EXCLUDED.pencapaian,
      skor_kpi          = EXCLUDED.skor_kpi,
      skor_terbobot     = EXCLUDED.skor_terbobot,
      skor_terbobot_ins = EXCLUDED.skor_terbobot_ins,
      bobot             = EXCLUDED.bobot,
      bobot_insentif    = EXCLUDED.bobot_insentif,
      target_kpi3   = EXCLUDED.target_kpi3,
      target_kpi4   = EXCLUDED.target_kpi4,
      target_kpi5   = EXCLUDED.target_kpi5,
      satuan        = EXCLUDED.satuan,
      catatan       = EXCLUDED.catatan,
      peran         = EXCLUDED.peran,
      jenis_nilai   = EXCLUDED.jenis_nilai,
      nilai_efek    = EXCLUDED.nilai_efek,
      nama          = EXCLUDED.nama,
      jabatan       = EXCLUDED.jabatan,
      cabang        = EXCLUDED.cabang,
      dihitung_pada = now()`;

  const hasil = await q<any>(sql, params);
  return Array.isArray(hasil) ? hasil.length : 0;
}

/**
 * Menilai gerbang kelayakan lalu menetapkan nominal datar per baris.
 *
 * Dijalankan setelah seluruh indikator selesai dihitung dan sebelum
 * insentif dirangkum, karena sebuah gerbang boleh menunjuk indikator lain
 * — "jumlah kontrak >= 5" tidak bisa dinilai sebelum jumlah kontraknya
 * sendiri ada di kpi_row.
 *
 * Hasilnya ditulis balik ke barisnya (nominal_baris, gerbang_gagal), bukan
 * dihitung ulang saat merangkum insentif. Dua alasan: kueri insentif tidak
 * perlu menjangkau baris indikator lain milik orang yang sama, dan alasan
 * "kenapa saya tidak dapat" ikut tersimpan permanen — pertanyaan itu pasti
 * datang, dan jawabannya sebaiknya sudah ada sejak angkanya dihitung.
 */
async function nilaiGerbang(periode: string): Promise<number> {
  const hasil = await q<any>(
    `WITH baris AS (
       SELECT k.id, k.nik, k.produk, k.periode, k.indikator_id,
              k.pencapaian, k.peran, t.id AS target_id, t.pemilih_id,
              EXISTS (SELECT 1 FROM indikator_nominal n WHERE n.target_id = t.id) AS ada_pita,
              -- Pita nominal per grading cabang: kelas cabang PIC untuk produk ini.
              EXISTS (SELECT 1 FROM indikator_nominal n WHERE n.target_id = t.id AND n.kelas IS NOT NULL) AS pita_berkelas,
              kelas_cabang(k.cabang, k.produk, k.periode) AS kelas
         FROM kpi_row k
         JOIN indikator_target t
           ON t.indikator_id = k.indikator_id
          AND t.produk       = k.produk
          AND t.alias        = norm_jabatan(k.jabatan)
          AND t.periode      = k.periode
          AND t.aktif
        -- Reward dan penalty ikut dinilai: syarat kelayakan seperti "SR TT 1
        -- >= 90" menahan efeknya sama seperti menahan nominal datar.
        WHERE k.sumber = 'api' AND k.periode = $1
          AND k.peran IN ('nominal','reward','penalty')
     ),
     -- Tiap gerbang dicarikan angka ukurnya. sumber_id kosong berarti
     -- diuji pada indikator baris ini sendiri; terisi berarti pada
     -- indikator lain milik orang dan produk yang sama.
     diukur AS (
       SELECT b.id AS row_id, g.urutan, g.operator, g.nilai,
              COALESCE(NULLIF(BTRIM(g.label), ''), d.nama, 'Syarat') AS label,
              (SELECT s.pencapaian FROM kpi_row s
                WHERE s.sumber = 'api' AND s.periode = b.periode
                  AND s.nik = b.nik AND s.produk = b.produk
                  AND s.indikator_id = COALESCE(g.sumber_id, b.indikator_id)
                LIMIT 1) AS ukur
         FROM baris b
         JOIN indikator_gerbang g ON g.target_id = b.target_id
         LEFT JOIN indikator_def d ON d.id = g.sumber_id
     ),
     dinilai AS (
       SELECT row_id, urutan, label, ukur, operator, nilai,
              CASE
                -- Angka ukur tidak ada berarti indikator sumbernya belum
                -- didaftarkan atau belum terhitung. Dianggap GAGAL, bukan
                -- lulus: membayar karena syaratnya tak terperiksa adalah
                -- kekeliruan yang jauh lebih mahal daripada menahan bayar.
                WHEN ukur IS NULL           THEN FALSE
                WHEN operator = 'lebih'      THEN ukur >  nilai
                WHEN operator = 'lebih_sama' THEN ukur >= nilai
                WHEN operator = 'kurang'     THEN ukur <  nilai
                WHEN operator = 'kurang_sama'THEN ukur <= nilai
                WHEN operator = 'sama'       THEN ukur =  nilai
                ELSE FALSE
              END AS lulus
         FROM diukur
     ),
     rekap AS (
       SELECT b.id, b.target_id, b.pemilih_id, b.nik, b.produk, b.periode,
              b.indikator_id, b.pencapaian, b.peran, b.ada_pita, b.pita_berkelas, b.kelas,
              -- Tanpa gerbang sama sekali berarti tidak ada yang menahan.
              COALESCE(bool_and(d.lulus), TRUE) AS lolos,
              string_agg(
                d.label || ' ' ||
                CASE d.operator WHEN 'lebih' THEN '>' WHEN 'lebih_sama' THEN '>='
                                WHEN 'kurang' THEN '<' WHEN 'kurang_sama' THEN '<='
                                ELSE '=' END || ' ' ||
                TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM d.nilai::text)) ||
                ' (nilai ' || COALESCE(
                  TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM d.ukur::text)),
                  'tidak ada') || ')',
                '; ' ORDER BY d.urutan
              ) FILTER (WHERE NOT d.lulus) AS gagal
         FROM baris b
         LEFT JOIN dinilai d ON d.row_id = b.id
        GROUP BY b.id, b.target_id, b.pemilih_id, b.nik, b.produk,
                 b.periode, b.indikator_id, b.pencapaian, b.peran, b.ada_pita, b.pita_berkelas, b.kelas
     ),
     -- Nilai pemilih pita: indikator lain kalau ditunjuk, kalau tidak
     -- nilai baris ini sendiri.
     final AS (
       SELECT r.*,
              CASE WHEN r.pemilih_id IS NULL THEN r.pencapaian
                   ELSE (SELECT s.pencapaian FROM kpi_row s
                          WHERE s.sumber = 'api' AND s.periode = r.periode
                            AND s.nik = r.nik AND s.produk = r.produk
                            AND s.indikator_id = r.pemilih_id
                          LIMIT 1) END AS nilai_pemilih
         FROM rekap r
     )
     UPDATE kpi_row k
        -- Peran nominal selalu memakai pita. Reward/penalty memakai pita
        -- hanya bila pendaftarannya punya pita rupiah; selain itu efeknya
        -- tetap nilai_efek x pencapaian dan nominal_baris dibiarkan NULL.
        SET nominal_baris = CASE WHEN f.peran <> 'nominal' AND NOT f.ada_pita THEN NULL
                                 WHEN f.lolos
                                 THEN nominal_dari_pita(f.target_id, f.nilai_pemilih, f.kelas)
                                 ELSE 0 END,
            gerbang_gagal = CASE WHEN f.pita_berkelas AND f.kelas IS NULL
                                 THEN concat_ws('; ', f.gagal, 'grading cabang belum ditetapkan untuk produk ini')
                                 ELSE f.gagal END
       FROM final f
      WHERE k.id = f.id`,
    [periode]);

  return Array.isArray(hasil) ? hasil.length : 0;
}

/**
 * Mengubah skor dan efek indikator menjadi nominal insentif akhir.
 *
 * Dijalankan sekali setelah SELURUH indikator selesai dihitung, bukan per
 * indikator, karena nominal berasal dari gabungan beberapa indikator
 * berperan berbeda sekaligus (skor reguler, tier, reward, penalty).
 * Menghitungnya sebelum semua terkumpul akan menghasilkan angka setengah
 * jadi yang sempat tersimpan.
 *
 * Nominal dasar berasal dari salah satu dari dua mekanisme, dipilih per
 * jabatan+produk lewat insentif_pagu.mekanisme — keduanya hidup
 * berdampingan karena tidak semua jabatan memakai tier:
 *
 *  - pagu : (jumlah skor terbobot insentif ÷ pembagi) × pagu jabatan,
 *           nol bila skor di bawah ambang minimal.
 *  - tier : dicari langsung dari tabel insentif_tier memakai tier (dari
 *           indikator berperan 'tier') disilang kelas cabang periode ini.
 *
 * Untuk mekanisme 'pagu', jabatan yang menghandle lebih dari satu produk
 * sekaligus (mis. MBS MIX menghandle R2 & R4) TIDAK dinilai per produk
 * sendiri-sendiri. SKOR seluruh produknya dijumlahkan dulu (lihat CTE
 * gabung_pagu), lalu: ambang minimal dicek dari skor gabungan itu, dan
 * nominalnya dihitung sekali untuk seluruh jabatan dengan pembagi dan pagu
 * jabatan — bukan pembagi/pagu yang ikut dijumlahkan, karena satu orang
 * hanya punya satu pagu meski baris paguya tercatat per produk. Hasilnya
 * baru dibagi kembali ke tiap produk sesuai porsi sumbangan skornya, agar
 * jumlah seluruh baris insentif orang itu tepat sama dengan nominal
 * jabatannya. Jabatan satu produk tidak berubah sama sekali.
 *
 * Reward dan penalty lalu menambah/mengurangi nominal dasar itu. Efeknya
 * mengikuti hasil hitungan indikator masing-masing (bukan nilai tetap):
 * nilai_efek × pencapaian. Untuk jenis nominal, hasilnya rupiah langsung;
 * untuk jenis persen, hasilnya persentase yang baru diterapkan ke nominal
 * dasar pada langkah terakhir — karena itu reward/penalty dihitung
 * SETELAH nominal dasar diketahui, bukan sebelumnya.
 *
 * Baris tetap ditulis walau nominalnya nol. Orang yang tidak mencapai
 * ambang perlu melihat bahwa dirinya dinilai dan hasilnya nol, bukan
 * sekadar tidak muncul sama sekali.
 */
async function hitungInsentif(periode: string): Promise<number> {
  const hasil = await q<any>(
    `WITH dasar AS (
       SELECT k.nik, MAX(k.nama) AS nama, MAX(k.jabatan) AS jabatan,
              MAX(k.cabang) AS cabang, k.produk,
              SUM(k.skor_terbobot_ins) AS total_skor,
              MAX(ROUND(k.skor_kpi)) FILTER (WHERE k.peran = 'tier') AS tier,
              COALESCE(SUM(COALESCE(k.nominal_baris, k.nilai_efek * k.pencapaian))
                FILTER (WHERE k.peran = 'reward'  AND k.jenis_nilai = 'nominal' AND k.gerbang_gagal IS NULL), 0) AS reward_nominal,
              COALESCE(SUM(k.nilai_efek * k.pencapaian)
                FILTER (WHERE k.peran = 'reward'  AND k.jenis_nilai = 'persen' AND k.gerbang_gagal IS NULL),  0) AS reward_persen,
              COALESCE(SUM(COALESCE(k.nominal_baris, k.nilai_efek * k.pencapaian))
                FILTER (WHERE k.peran = 'penalty' AND k.jenis_nilai = 'nominal' AND k.gerbang_gagal IS NULL), 0) AS penalty_nominal,
              COALESCE(SUM(k.nilai_efek * k.pencapaian)
                FILTER (WHERE k.peran = 'penalty' AND k.jenis_nilai = 'persen' AND k.gerbang_gagal IS NULL),  0) AS penalty_persen,
              -- Nominal datar bersyarat sudah dinilai per baris oleh
              -- nilaiGerbang(); di sini tinggal dijumlahkan.
              COALESCE(SUM(k.nominal_baris)
                FILTER (WHERE k.peran = 'nominal'), 0) AS nominal_bersyarat,
              COUNT(*) FILTER (WHERE k.peran = 'nominal')::int AS jml_bersyarat,
              string_agg(k.gerbang_gagal, '; ')
                FILTER (WHERE k.peran = 'nominal' AND k.gerbang_gagal IS NOT NULL)
                AS sebab_gagal
         FROM kpi_row k
        WHERE k.sumber = 'api' AND k.periode = $1
        GROUP BY k.nik, k.produk
     ),
     lengkap AS (
       SELECT d.*, kelas_cabang(d.cabang, d.produk, $1::date) AS kelas
         FROM dasar d
     ),
     -- KPI final per produk, untuk aturan jabatan MIX (SE Rev 26): KPI
     -- R2 < 3 -> penalty 10% insentif prestasi; KPI semua produk >= 3
     -- -> tambahan 10%.
     kpi_produk AS (
       SELECT nik, produk,
              SUM(skor_terbobot) * 100 /
                GREATEST(100, COALESCE(SUM(bobot) FILTER (WHERE skor_terbobot IS NOT NULL), 0)) AS kpi
         FROM kpi_row
        WHERE sumber = 'api' AND periode = $1 AND COALESCE(peran, 'kpi') IN ('kpi','reguler')
        GROUP BY nik, produk
     ),
     -- Aturan kebijakan (menu Pengaturan Kebijakan): reward/penalty persen
     -- dari nominal dasar, mis. jabatan MIX. Satu baris = satu NIK yang
     -- memenuhi kondisi satu aturan pada periode ini.
     aturan_hit AS (
       SELECT a.id, a.nama, a.jenis, a.persen, a.jabatan_pola, x.nik,
              CASE a.kondisi
                WHEN 'produk_kurang' THEN 'KPI ' || a.produk || ' < ' || TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM a.ambang_kpi::text))
                ELSE 'KPI semua produk >= ' || TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM a.ambang_kpi::text))
              END AS ringkas
         FROM aturan_kebijakan a
         JOIN LATERAL (
           SELECT kp.nik FROM kpi_produk kp GROUP BY kp.nik
           HAVING CASE a.kondisi
                    WHEN 'produk_kurang' THEN COALESCE(bool_or(kp.produk = a.produk AND kp.kpi < a.ambang_kpi), false)
                    ELSE COUNT(*) >= a.min_produk AND bool_and(kp.kpi >= a.ambang_kpi)
                  END
         ) x ON true
        WHERE a.aktif AND $1::date >= a.berlaku_mulai
          AND (a.berlaku_sampai IS NULL OR $1::date <= a.berlaku_sampai)
     ),
     -- Half Month (bab IX.A): snapshot pencapaian vs target Lampiran B.
     hm AS (
       SELECT s.nik, s.produk,
              bool_and(s.pencapaian >= t.target) AS capai,
              COUNT(*) FILTER (WHERE s.pencapaian IS NULL OR s.pencapaian < t.target)::int AS gagal_n
         FROM kpi_snapshot_hm s
         JOIN hm_target t ON t.indikator = s.indikator
                         AND norm_jabatan(s.jabatan) ~ ('^' || t.prefix || '( |$)')
        WHERE s.periode = $1
        GROUP BY s.nik, s.produk
     ),
     -- Penanda karyawan: resign karena fraud -> tidak dibayar; karyawan
     -- baru -> baru diakui mulai bulan setelah efektif OKARU.
     penanda AS (
       SELECT nik,
              bool_or(jenis = 'resign_fraud' AND tanggal < ($1::date + interval '1 month')) AS fraud,
              MAX((date_trunc('month', tanggal) + interval '1 month')::date)
                FILTER (WHERE jenis = 'okaru') AS mulai_okaru
         FROM karyawan_penanda GROUP BY nik
     ),
     -- Skor seluruh produk 'pagu' milik satu jabatan dijumlahkan per
     -- (nik, jabatan) -- supaya jabatan yang menghandle lebih dari satu
     -- produk (mis. MBS MIX menghandle R2 & R4) dinilai dari HASIL AKHIR
     -- gabungan, bukan tiap produk harus sendiri-sendiri menembus ambang
     -- minimal.
     --
     -- Yang DIJUMLAHKAN hanya skornya. Pembagi dan pagu TIDAK: keduanya
     -- milik jabatan, bukan milik produk -- satu orang MBS MIX punya satu
     -- pagu, walau baris paguya tercatat dua kali (sekali untuk R2,
     -- sekali untuk R4) karena tabelnya memang berkunci jabatan+produk.
     -- Menjumlahkannya akan melipatgandakan pagu jabatan. Dipakai MAX
     -- supaya kalau baris pagu antarproduk kebetulan tidak seragam,
     -- yang terpakai tetap satu angka yang jelas (dan Tracing memberi
     -- peringatan kalau nilainya berbeda-beda).
     --
     -- Jabatan yang cuma menghandle satu produk tidak berubah sama
     -- sekali: gabungannya ya cuma dirinya sendiri, porsinya 100%.
     gabung_pagu AS (
       SELECT l.nik, norm_jabatan(l.jabatan) AS alias, g.mekanisme,
              -- 'pagu'      : skor dijumlahkan (bobot sudah dibagi antarproduk).
              -- 'pagu_kelas': skor tiap produk berbobot penuh 100, jadi
              --               digabung dengan DIRATA-RATAKAN (jumlah x 50%
              --               untuk dua produk) supaya tetap skala 1-5.
              CASE WHEN g.mekanisme = 'pagu_kelas'
                   THEN AVG(l.total_skor) ELSE SUM(l.total_skor) END AS skor_gabungan,
              MAX(g.pembagi)      AS pembagi_gabungan,
              MAX(g.nominal)      AS pagu_gabungan,
              MAX(g.skor_minimal) AS ambang_gabungan,
              COUNT(*)::int       AS jml_produk_gabungan
         FROM lengkap l
         JOIN insentif_pagu g
           ON g.alias = norm_jabatan(l.jabatan) AND g.produk = l.produk AND g.aktif
        -- 'pagu_kelas' ikut digabung: jabatan MIX (mis. BCH F MIX R2+R4)
        -- dinilai ambang minimalnya dari skor R2+R4 yang sudah terbobot,
        -- bukan tiap produk sendiri-sendiri.
        WHERE g.mekanisme IN ('pagu','pagu_kelas')
        GROUP BY l.nik, norm_jabatan(l.jabatan), g.mekanisme
     ),
     pokok AS (
       SELECT l.*, g.alias, g.mekanisme,
              g.nominal AS pagu_nominal, g.skor_minimal, g.pembagi,
              (SELECT it.nominal FROM insentif_tier it
                WHERE it.alias = g.alias AND it.produk = g.produk
                  AND it.tier = 1 AND it.kelas = l.kelas) AS pagu_kelas_nominal,
              gp.skor_gabungan, gp.pembagi_gabungan, gp.pagu_gabungan,
              gp.ambang_gabungan, gp.jml_produk_gabungan,
              COALESCE((SELECT SUM(h.persen) FROM aturan_hit h
                         WHERE h.nik = l.nik AND h.jenis = 'reward' AND g.alias LIKE h.jabatan_pola), 0) AS mix_reward_persen,
              COALESCE((SELECT SUM(h.persen) FROM aturan_hit h
                         WHERE h.nik = l.nik AND h.jenis = 'penalty' AND g.alias LIKE h.jabatan_pola), 0) AS mix_penalty_persen,
              (SELECT string_agg(' · ' || h.nama || CASE h.jenis WHEN 'reward' THEN ' +' ELSE ' −' END
                                 || TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM h.persen::text)) || '% (' || h.ringkas || ')',
                                 '' ORDER BY h.jenis DESC, h.nama)
                 FROM aturan_hit h WHERE h.nik = l.nik AND g.alias LIKE h.jabatan_pola) AS aturan_ket,
              -- Half Month: +10% bila tercapai & KPI >= 3; -10% bila tidak
              -- tercapai (FC F: -5% per indikator yang tidak tercapai).
              CASE WHEN hm.capai AND COALESCE(kp.kpi, 0) >= 3 THEN 10 ELSE 0 END AS hm_reward_persen,
              CASE WHEN hm.nik IS NOT NULL AND NOT hm.capai
                   THEN CASE WHEN g.alias LIKE 'FC F%' THEN 5 * hm.gagal_n ELSE 10 END
                   ELSE 0 END AS hm_penalty_persen,
              hm.capai AS hm_capai,
              COALESCE(pd.fraud, false) AS fraud,
              (pd.mulai_okaru IS NOT NULL AND pd.mulai_okaru > $1::date) AS belum_okaru,
              pd.mulai_okaru,
              CASE
                WHEN g.mekanisme = 'bersyarat' THEN l.nominal_bersyarat
                -- Tier: tanpa indikator penentu tier, orangnya dianggap tier 1
                -- (jabatan yang nominalnya hanya bergantung grading cabang).
                -- Skor total tetap harus mencapai skor minimal jabatan ini.
                -- Pagu per grading cabang: skor / pembagi x pagu kelas
                -- (pagu kelas = baris tier 1 di Tabel Tier Insentif).
                WHEN g.mekanisme = 'pagu_kelas' THEN
                  CASE
                    WHEN gp.skor_gabungan IS NULL
                      OR gp.skor_gabungan < gp.ambang_gabungan THEN 0
                    -- Jabatan MIX: skor rata-rata (R2+R4) x 50% dipakai
                    -- untuk nominal, bukan skor produk ini sendiri. Tiap
                    -- produk menyumbang 1/n dari pagu kelasnya, jadi total
                    -- orang = skor rata-rata / pembagi x rata-rata pagu
                    -- kelas (= pagu itu sendiri bila kelasnya sama).
                    -- Jabatan satu produk: n = 1, skor rata-rata = skornya.
                    ELSE COALESCE(ROUND(
                      gp.skor_gabungan / NULLIF(g.pembagi, 0) *
                      (SELECT it.nominal FROM insentif_tier it
                        WHERE it.alias = g.alias AND it.produk = g.produk
                          AND it.tier = 1 AND it.kelas = l.kelas)
                      / NULLIF(gp.jml_produk_gabungan, 0)
                    , 0), 0)
                  END
                WHEN g.mekanisme = 'tier' THEN
                  CASE
                    WHEN l.total_skor IS NULL OR l.total_skor < g.skor_minimal THEN 0
                    ELSE COALESCE((SELECT it.nominal FROM insentif_tier it
                             WHERE it.alias = g.alias AND it.produk = g.produk
                               AND it.tier = COALESCE(l.tier, 1) AND it.kelas = l.kelas), 0)
                  END
                WHEN g.mekanisme = 'pagu' THEN
                  CASE
                    WHEN gp.skor_gabungan IS NULL
                      OR gp.skor_gabungan < gp.ambang_gabungan THEN 0
                    ELSE COALESCE(ROUND(
                      -- Nominal utuh jabatan ini: skor gabungan seluruh
                      -- produknya dibagi pembagi jabatan dikali pagu
                      -- jabatan. Lalu diambil bagian yang sebanding dengan
                      -- sumbangan skor produk ini terhadap skor gabungan,
                      -- supaya jumlah seluruh barisnya persis nominal itu.
                      (gp.skor_gabungan / NULLIF(gp.pembagi_gabungan, 0) * gp.pagu_gabungan)
                      * (l.total_skor / NULLIF(gp.skor_gabungan, 0))
                    , 0), 0)
                  END
                ELSE 0
              END AS nominal_dasar
         FROM lengkap l
         JOIN insentif_pagu g
           ON g.alias = norm_jabatan(l.jabatan) AND g.produk = l.produk AND g.aktif
         LEFT JOIN gabung_pagu gp
           ON gp.nik = l.nik AND gp.alias = norm_jabatan(l.jabatan) AND gp.mekanisme = g.mekanisme
         LEFT JOIN hm ON hm.nik = l.nik AND hm.produk = l.produk
         LEFT JOIN kpi_produk kp ON kp.nik = l.nik AND kp.produk = l.produk
         LEFT JOIN penanda pd ON pd.nik = l.nik
     )
     INSERT INTO insentif_row
       (periode, nik, kategori, produk, jabatan, cabang,
        skor_insentif, tier, kelas_cabang,
        nominal_dasar, nominal_reward, nominal_penalty, nominal,
        sumber, batch_id, keterangan, dihitung_pada)
     SELECT $1::date, p.nik, 'Insentif ' || p.produk, p.produk, p.jabatan, p.cabang,
            ROUND(p.total_skor, 2),
            CASE WHEN p.mekanisme = 'tier' THEN COALESCE(p.tier, 1) ELSE p.tier END,
            p.kelas,
            p.nominal_dasar,
            ROUND(p.reward_nominal + ((p.reward_persen + p.mix_reward_persen + p.hm_reward_persen) / 100) * p.nominal_dasar, 0),
            ROUND(p.penalty_nominal + ((p.penalty_persen + p.mix_penalty_persen + p.hm_penalty_persen) / 100) * p.nominal_dasar, 0),
            CASE WHEN p.fraud OR p.belum_okaru THEN 0 ELSE
            GREATEST(0, ROUND(
              p.nominal_dasar
              + p.reward_nominal + ((p.reward_persen + p.mix_reward_persen + p.hm_reward_persen) / 100) * p.nominal_dasar
              - p.penalty_nominal - ((p.penalty_persen + p.mix_penalty_persen + p.hm_penalty_persen) / 100) * p.nominal_dasar
            , 0)) END,
            'api', NULL,
            CASE
              WHEN p.mekanisme = 'bersyarat' THEN
                CASE
                  WHEN p.jml_bersyarat = 0
                    THEN 'Mekanisme bersyarat, tapi belum ada indikator berperan nominal'
                  WHEN p.sebab_gagal IS NOT NULL
                    THEN 'Tidak cair — ' || p.sebab_gagal
                  ELSE 'Semua syarat terpenuhi, nominal dari pita'
                END
              WHEN p.mekanisme = 'tier' AND
                   (p.total_skor IS NULL OR p.total_skor < p.skor_minimal)
                THEN 'Skor ' || COALESCE(ROUND(p.total_skor, 2)::text, '-') ||
                     ' di bawah minimal ' || p.skor_minimal
              WHEN p.mekanisme = 'tier' THEN
                'Tier ' || COALESCE(p.tier::text, '1 (tanpa indikator tier)') ||
                ' x kelas ' || COALESCE(p.kelas, '-') ||
                CASE WHEN p.kelas IS NULL OR p.nominal_dasar = 0
                     THEN ' (cek: kelas belum ditetapkan atau tidak ada di tabel tier)'
                     ELSE '' END
              -- Mekanisme 'pagu' dengan lebih dari satu produk gabungan
              -- (jabatan menghandle beberapa produk sekaligus, mis. MBS
              -- MIX R2+R4): ambang dan nominal dihitung dari HASIL AKHIR
              -- gabungan seluruh produk, bukan tiap produk sendiri-sendiri.
              WHEN p.mekanisme = 'pagu' AND p.jml_produk_gabungan > 1 AND
                   (p.skor_gabungan IS NULL OR p.skor_gabungan < p.ambang_gabungan)
                THEN 'Skor gabungan ' || COALESCE(ROUND(p.skor_gabungan, 2)::text, '-') ||
                     ' dari ' || p.jml_produk_gabungan || ' produk (' || p.produk ||
                     ' menyumbang ' || COALESCE(ROUND(p.total_skor, 2)::text, '-') ||
                     ') di bawah minimal gabungan ' || p.ambang_gabungan
              WHEN p.mekanisme = 'pagu' AND p.jml_produk_gabungan > 1 THEN
                'Skor gabungan ' || ROUND(p.skor_gabungan, 2) || ' / ' || p.pembagi_gabungan ||
                ' x pagu ' || p.pagu_gabungan || ' (gabungan ' || p.jml_produk_gabungan ||
                ' produk) — bagian ' || p.produk || ' = ' || ROUND(p.total_skor, 2) || '/' ||
                ROUND(p.skor_gabungan, 2) || ' dari nominal gabungan itu'
              WHEN p.mekanisme = 'pagu' AND
                   (p.total_skor IS NULL OR p.total_skor < p.skor_minimal)
                THEN 'Skor ' || COALESCE(ROUND(p.total_skor, 2)::text, '-') ||
                     ' di bawah minimal ' || p.skor_minimal
              WHEN p.mekanisme = 'pagu' THEN
                ROUND(p.total_skor, 2) || ' / ' || p.pembagi ||
                ' x pagu ' || p.pagu_nominal
              WHEN p.mekanisme = 'pagu_kelas' AND
                   (p.skor_gabungan IS NULL OR p.skor_gabungan < p.ambang_gabungan)
                THEN CASE WHEN p.jml_produk_gabungan > 1
                       THEN 'Skor rata-rata ' || COALESCE(ROUND(p.skor_gabungan, 2)::text, '-') ||
                            ' dari ' || p.jml_produk_gabungan || ' produk di bawah minimal ' || p.ambang_gabungan
                       ELSE 'Skor ' || COALESCE(ROUND(p.total_skor, 2)::text, '-') ||
                            ' di bawah minimal ' || p.skor_minimal END
              WHEN p.mekanisme = 'pagu_kelas' THEN
                CASE WHEN p.jml_produk_gabungan > 1
                     THEN 'Skor rata-rata ' || ROUND(p.skor_gabungan, 2) || ' (lolos minimal ' ||
                          p.ambang_gabungan || ') / ' || p.pembagi ||
                          ' x pagu kelas ' || COALESCE(p.kelas, '-') || ' ' ||
                          COALESCE(p.pagu_kelas_nominal::text, '(belum ada di Tabel Tier)') ||
                          ' x 1/' || p.jml_produk_gabungan || ' (bagian ' || p.produk || ')'
                     ELSE ROUND(p.total_skor, 2) || ' / ' || p.pembagi ||
                          ' x pagu kelas ' || COALESCE(p.kelas, '-') || ' ' ||
                          COALESCE(p.pagu_kelas_nominal::text, '(belum ada di Tabel Tier)') END
              ELSE 'Mekanisme insentif tidak dikenal'
            END
            || COALESCE(p.aturan_ket, '')
            || CASE WHEN p.hm_reward_persen > 0 THEN ' · Half Month tercapai +10%'
                    WHEN p.hm_penalty_persen > 0 THEN ' · Half Month tidak tercapai −' || p.hm_penalty_persen || '%'
                    ELSE '' END
            || CASE WHEN p.fraud THEN ' · TIDAK DIBAYAR: resign karena fraud/integritas'
                    WHEN p.belum_okaru THEN ' · TIDAK DIBAYAR: karyawan baru, diakui mulai ' || to_char(p.mulai_okaru, 'YYYY-MM')
                    ELSE '' END,
            now()
       FROM pokok p
     ON CONFLICT (nik, periode, produk) WHERE sumber = 'api'
     DO UPDATE SET
       skor_insentif   = EXCLUDED.skor_insentif,
       tier            = EXCLUDED.tier,
       kelas_cabang    = EXCLUDED.kelas_cabang,
       nominal_dasar   = EXCLUDED.nominal_dasar,
       nominal_reward  = EXCLUDED.nominal_reward,
       nominal_penalty = EXCLUDED.nominal_penalty,
       nominal         = EXCLUDED.nominal,
       keterangan      = EXCLUDED.keterangan,
       jabatan         = EXCLUDED.jabatan,
       cabang          = EXCLUDED.cabang,
       dihitung_pada   = now()`,
    [periode]);

  return Array.isArray(hasil) ? hasil.length : 0;
}

/**
 * Menghitung seluruh indikator aktif untuk periode berjalan.
 *
 * Satu indikator yang rumusnya bermasalah tidak menggagalkan yang lain —
 * kesalahannya dicatat dan dikembalikan, sisanya tetap dihitung. Kalau
 * semuanya dibatalkan bersama, satu rumus setengah jadi milik admin akan
 * membekukan angka seluruh perusahaan.
 */
export async function hitungSemuaIndikator(periode?: string): Promise<HasilHitung> {
  const p = periode ?? periodeBerjalan();

  // Kolom turunan dihitung LEBIH DULU: indikator boleh memakainya seperti
  // kolom biasa, jadi isinya harus sudah mutakhir sebelum rumus dijalankan.
  // Kegagalannya tidak menghentikan proses — kolom itu saja yang tertinggal,
  // dan sebabnya tercatat untuk dilihat admin.
  const turunan = await hitungSemuaTurunan().catch(
    () => ({ berhasil: 0, gagal: [] as { kolom: string; pesan: string }[] }));

  const kat = await muatKatalog();
  const daftar = await muatIndikator();
  const gagal: { indikator: string; pesan: string }[] = [];

  // Pasangan indikator-produk yang benar-benar terdaftar; yang belum
  // didaftarkan ke jabatan mana pun tidak perlu dihitung.
  const pasangan = await q<{ indikator_id: string; produk: string }>(
    `SELECT DISTINCT indikator_id, produk FROM indikator_target
      WHERE aktif AND periode = $1::date`, [p]);
  if (!pasangan.length) {
    gagal.push({
      indikator: "Set indikator periode ini",
      pesan: `Periode ${p} belum punya pendaftaran indikator. Buat atau duplikasi dulu di menu Create Indicator.`,
    });
  }

  const perIndikator = new Map<string, string[]>();
  for (const x of pasangan) {
    const arr = perIndikator.get(x.indikator_id) ?? [];
    arr.push(x.produk);
    perIndikator.set(x.indikator_id, arr);
  }

  let baris = 0;
  let terhitung = 0;

  // Sumber data mentah ditentukan SEKALI di sini, dipakai ulang untuk
  // seluruh pasangan indikator×produk periode ini: kalau periode ini
  // sudah punya Rekon Data EOM yang diterbitkan (lihat menu "Rekon
  // Data EOM"), rumus dihitung dari arsip itu, bukan dari data_mentah
  // (yang hanya berisi snapshot hari ini). Kalau belum ada arsipnya —
  // termasuk periode berjalan — jatuh balik ke data_mentah seperti biasa.
  const sumber = await sumberUntukPeriode(p);

  const petaDef = new Map(daftar.map((x) => [x.id, x]));
  for (const d of daftar) {
    const produkList = perIndikator.get(d.id) ?? [];
    if (!produkList.length) continue;

    let adaYangJalan = false;
    for (const produk of produkList) {
      try {
        baris += await hitungSatu(d, produk, p, kat, sumber, petaDef);
        adaYangJalan = true;
      } catch (e) {
        gagal.push({
          indikator: `${d.nama} (${produk})`,
          pesan: e instanceof Error ? e.message : String(e),
        });
      }
    }
    if (adaYangJalan) terhitung++;
  }

  // Gerbang dinilai setelah semua indikator ada di kpi_row — sebuah
  // gerbang boleh menunjuk indikator lain, jadi urutannya tidak bisa
  // dibalik. Kegagalannya tidak menghentikan perhitungan insentif:
  // baris bersyarat akan bernominal kosong, dan itu lebih baik daripada
  // seluruh insentif satu periode tidak terbit.
  try {
    await nilaiGerbang(p);
  } catch (e) {
    gagal.push({
      indikator: "Gerbang nominal bersyarat",
      pesan: e instanceof Error ? e.message : String(e),
    });
  }

  // Snapshot Half Month: selama hari ini (Jakarta) belum melewati tanggal
  // Half Month periode ini, hasil hitung terbaru disalin sebagai snapshot.
  // Tarikan terakhir sampai tanggal itu yang tersisa (SE Rev 26 bab IX.A).
  try {
    await q(
      `INSERT INTO kpi_snapshot_hm (periode, nik, jabatan, produk, indikator, pencapaian, diambil_pada)
       SELECT k.periode, k.nik, k.jabatan, k.produk, k.indikator, k.pencapaian, now()
         FROM kpi_row k
         JOIN periode_setting ps ON ps.periode = k.periode
        WHERE k.sumber = 'api' AND k.periode = $1::date
          AND ps.tgl_half_month IS NOT NULL
          AND (now() AT TIME ZONE 'Asia/Jakarta')::date <= ps.tgl_half_month
          AND EXISTS (SELECT 1 FROM hm_target t
                       WHERE t.indikator = k.indikator
                         AND norm_jabatan(k.jabatan) ~ ('^' || t.prefix || '( |$)'))
       ON CONFLICT (periode, nik, produk, indikator) DO UPDATE
         SET pencapaian = EXCLUDED.pencapaian, jabatan = EXCLUDED.jabatan,
             diambil_pada = now()`, [p]);
  } catch (e) {
    gagal.push({ indikator: "Snapshot Half Month", pesan: e instanceof Error ? e.message : String(e) });
  }

  // Nominal insentif dihitung terakhir, setelah seluruh skor terkumpul.
  let insentif = 0;
  try {
    insentif = await hitungInsentif(p);
  } catch (e) {
    gagal.push({
      indikator: "Nominal insentif",
      pesan: e instanceof Error ? e.message : String(e),
    });
  }

  for (const t of turunan.gagal) {
    gagal.push({ indikator: `Kolom turunan ${t.kolom}`, pesan: t.pesan });
  }

  return { indikator: terhitung, baris, insentif, periode: p, gagal, dariArsip: sumber.arsip };
}

/**
 * Uji rumus tanpa menyimpan apa pun.
 *
 * Dipakai tombol "Uji rumus" di pembangun indikator. Admin butuh melihat
 * angka sungguhan dari beberapa orang sebelum mendaftarkan rumusnya ke
 * puluhan jabatan — memeriksa rumus lewat hasil akhir yang sudah tersimpan
 * berarti kesalahan baru ketahuan setelah semua orang melihatnya.
 */
export async function ujiRumus(
  komponen: Komponen[],
  kali_seratus: boolean,
  peran_pic: "staff" | "spv" | "bch",
  produk: string | null,
  batas = 10,
) {
  const kat = await muatKatalog();
  const params: any[] = [];
  kat.resetPakai();
  const ekspresi = susunRumus({ komponen, kali_seratus }, kat.kolomSah, params);
  const joinPendukung = kat.gabungDipakai();
  const kolomNik = KOLOM_PIC[peran_pic] ?? "nik_staff";

  const syaratProduk = produk
    ? ` AND upper(btrim(COALESCE(dm.product,''))) = upper($${params.push(produk)})`
    : "";
  const pBatas = `$${params.push(batas)}`;

  const rows = await q<any>(
    `SELECT dm.${kolomNik} AS nik,
            MAX(u.nama)   AS nama,
            MAX(u.cabang) AS cabang,
            COUNT(*)      AS baris,
            (${ekspresi})  AS nilai
       FROM data_mentah dm${joinPendukung}
       LEFT JOIN app_user u ON u.nik = dm.${kolomNik}
      WHERE dm.${kolomNik} IS NOT NULL${syaratProduk}
      GROUP BY dm.${kolomNik}
      ORDER BY 5 DESC NULLS LAST
      LIMIT ${pBatas}`, params);

  return {
    rumus: bacaRumus({ komponen, kali_seratus }, kat.labelKolom),
    contoh: rows.map((r) => ({
      nik: r.nik,
      nama: r.nama ?? "(tidak ada di daftar pengguna)",
      cabang: r.cabang,
      baris: Number(r.baris),
      nilai: r.nilai === null ? null : Number(r.nilai),
    })),
  };
}
