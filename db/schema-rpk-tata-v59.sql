-- v59: susunan kolom (tampil, urutan, wajib, kolom beku) dipisah per RPK.
-- Aman dijalankan ulang. Semua RPK mulai dari susunan yang sekarang berlaku.
ALTER TABLE rpk_kelompok ADD COLUMN IF NOT EXISTS tata jsonb;

UPDATE rpk_kelompok SET tata = jsonb_build_object(
  'beku', COALESCE((SELECT beku FROM rpk_setting WHERE id = 1), 1),
  'kolom', (SELECT jsonb_agg(jsonb_build_object('kode', kode, 'tampil', tampil, 'wajib', wajib)
                             ORDER BY (kode = 'agreement_no') DESC, urutan, label) FROM rpk_kolom))
 WHERE tata IS NULL;
