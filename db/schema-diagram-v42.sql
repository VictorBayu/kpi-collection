-- v42: master pengaturan diagram Dashboard Analitik.
-- Satu baris per diagram (kode tetap, didefinisikan di lib/diagram-katalog.ts).
-- Baris yang belum ada = pakai bawaan dari kode. Rumus ukuran TIDAK disimpan
-- di sini: konfigurasi hanya memilih kode ukuran/dimensi dari katalog.
CREATE TABLE IF NOT EXISTS diagram_setting (
  kode        text PRIMARY KEY,
  judul       text,
  deskripsi   text,
  tampil      boolean NOT NULL DEFAULT true,
  urutan      integer,
  konfigurasi jsonb   NOT NULL DEFAULT '{}'::jsonb,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);
