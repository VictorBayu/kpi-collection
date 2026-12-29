-- v56: Rencana Penanganan Kontrak (RPK).
-- Kontraknya selalu dibaca langsung dari data_mentah (tarikan LOC terjadwal);
-- yang disimpan di sini hanya susunan kolom, aturan kontrak, dan isian cabang.
BEGIN;

CREATE TABLE IF NOT EXISTS rpk_kolom (
  kode        text PRIMARY KEY CHECK (kode ~ '^[a-z][a-z0-9_]{0,60}$'),
  label       text NOT NULL,
  asal        text NOT NULL CHECK (asal IN ('loc','rumus','isian')),
  tipe        text NOT NULL CHECK (tipe IN ('teks','angka','rupiah','persen','tanggal','pilihan','daftar_tanggal')),
  opsi        jsonb NOT NULL DEFAULT '{}'::jsonb,   -- isi pilihan / rentang daftar tanggal
  rumus       text,
  wajib       boolean NOT NULL DEFAULT false,
  tampil      boolean NOT NULL DEFAULT true,
  urutan      int NOT NULL DEFAULT 0,
  lebar       int NOT NULL DEFAULT 150 CHECK (lebar BETWEEN 70 AND 480),
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);

-- Aturan kontrak yang muncul; satu baris supaya selalu utuh.
CREATE TABLE IF NOT EXISTS rpk_setting (
  id          smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  aturan      jsonb NOT NULL,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);

-- Satu rencana per kontrak per bulan. Terpisah dari data_mentah karena tabel
-- itu dikosongkan setiap tarikan.
CREATE TABLE IF NOT EXISTS rpk_isian (
  periode      date NOT NULL,
  agreement_no text NOT NULL,
  cabang       text NOT NULL,
  nilai        jsonb NOT NULL DEFAULT '{}'::jsonb,   -- kode kolom isian -> nilai
  diubah_oleh  text NOT NULL,
  diubah_pada  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (periode, agreement_no)
);
CREATE INDEX IF NOT EXISTS rpk_isian_cabang_idx ON rpk_isian (periode, cabang, diubah_pada);

INSERT INTO rpk_kolom (kode, label, asal, tipe, opsi, wajib, urutan, lebar) VALUES
  ('agreement_no',           'Agreement No',           'loc',   'teks',           '{}', false, 10, 140),
  ('product',                'Product',                'loc',   'teks',           '{}', false, 20, 100),
  ('model',                  'Model',                  'loc',   'teks',           '{}', false, 30, 200),
  ('due_date_awal_bulan',    'Jatuh Tempo Awal Bulan', 'loc',   'tanggal',        '{}', false, 40, 122),
  ('due_date_harian',        'Jatuh Tempo Harian',     'loc',   'tanggal',        '{}', false, 50, 122),
  ('i_tanggal_janji_bayar',  'Tanggal Janji Bayar',    'isian', 'daftar_tanggal', '{"mulai":"awal","sampai":"akhir"}', true, 60, 145),
  ('i_plan_penyelesaian',    'Plan Penyelesaian',      'isian', 'pilihan',        '{"daftar":["BTC","Flow","Share Matel"]}', true, 70, 145),
  ('i_kuadran_bulan_ini',    'Kuadran Bulan Ini',      'isian', 'pilihan',        '{"daftar":["Kuadran 1","Kuadran 2","Kuadran 3","Kuadran 4"]}', true, 80, 140),
  ('i_kronologis',           'Kronologis',             'isian', 'teks',           '{}', true, 90, 224)
ON CONFLICT (kode) DO NOTHING;

INSERT INTO rpk_setting (id, aturan) VALUES (1,
  '{"gabung":"dan","syarat":[
     {"kolom":"bucket_awal_bulan","operator":"tidak_termasuk","nilai":["Current"]},
     {"kolom":"od_movement","operator":"tidak_termasuk","nilai":["Lunas","Lunas Pokok","Tarik"]}]}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO peran_menu (peran_kode, menu_kode) VALUES
  ('atasan', 'rpk'), ('admin', 'rpk'), ('admin', 'admin_rpk_kolom')
ON CONFLICT DO NOTHING;

-- Letak di navigasi yang sudah diatur lewat Master Menu: RPK sesudah
-- Tim saya, CRUD Kolom RPK di dalam menu Setting.
UPDATE menu_susunan SET versi = versi + 1, nilai = (
  SELECT jsonb_agg(CASE WHEN x.e->>'jenis' = 'grup' AND x.e->>'label' = 'Setting'
                        THEN jsonb_set(x.e, '{isi}', (x.e->'isi') || '[{"kode":"admin_rpk_kolom","aktif":true,"label":null}]'::jsonb)
                        ELSE x.e END ORDER BY x.n, x.k)
    FROM (SELECT e, n, 0 AS k FROM jsonb_array_elements(nilai) WITH ORDINALITY t(e, n)
          UNION ALL
          SELECT '{"kode":"rpk","aktif":true,"jenis":"menu","label":null}'::jsonb, n, 1
            FROM jsonb_array_elements(nilai) WITH ORDINALITY t(e, n) WHERE e->>'kode' = 'tim') x)
 WHERE id = 1 AND nilai::text NOT LIKE '%"admin_rpk_kolom"%' AND nilai::text NOT LIKE '%"rpk"%';

COMMIT;
