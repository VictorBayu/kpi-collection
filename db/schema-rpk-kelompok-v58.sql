-- v58: aturan "Kontrak yang muncul" dipisah per RPK (Front, End, dan seterusnya).
-- Aman dijalankan ulang. Tidak menyentuh isian cabang (rpk_isian).
CREATE TABLE IF NOT EXISTS rpk_kelompok (
  id          int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nama        text NOT NULL,
  jabatan     text[] NOT NULL DEFAULT '{}',
  aturan      jsonb NOT NULL,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_rpk_kelompok_nama ON rpk_kelompok (lower(nama));

-- Front memakai aturan yang sekarang berlaku. End adalah kebalikan bucketnya.
-- BCH FE memegang keduanya, jadi melihat gabungan Front dan End.
INSERT INTO rpk_kelompok (nama, jabatan, aturan)
SELECT x.nama, x.jabatan, x.aturan
  FROM (
    SELECT 1 AS n, 'Front' AS nama, ARRAY['BCH F','BCH F MIX','BCH FE','BCH FE MIX'] AS jabatan,
           (SELECT aturan FROM rpk_setting WHERE id = 1) AS aturan
    UNION ALL
    SELECT 2, 'End', ARRAY['BCH ME','BCH ME MIX','BCH FE','BCH FE MIX'],
           '{"gabung":"dan","syarat":[
              {"kolom":"od_movement","operator":"tidak_termasuk","nilai":["Bukan SA"]},
              {"kolom":"bucket_awal_bulan","operator":"tidak_termasuk","nilai":["Current","1-30","31-60"]}]}'::jsonb
  ) x
 WHERE x.aturan IS NOT NULL AND NOT EXISTS (SELECT 1 FROM rpk_kelompok)
 ORDER BY x.n;
