-- v51: Source API — sumber API dibuat dan diubah dari layar, tiap sumber
-- punya alamat cron sendiri.
ALTER TABLE sumber_data
  ADD COLUMN IF NOT EXISTS format_tanggal text NOT NULL DEFAULT 'YYYY-MM-DD',
  ADD COLUMN IF NOT EXISTS token_cron text,
  ADD COLUMN IF NOT EXISTS sedang_sejak timestamptz;   -- kunci supaya dua tarikan tidak bertabrakan

CREATE TABLE IF NOT EXISTS sumber_tarik_log (
  id bigserial PRIMARY KEY,
  kode text NOT NULL REFERENCES sumber_data(kode) ON UPDATE CASCADE ON DELETE CASCADE,
  mulai timestamptz NOT NULL DEFAULT now(),
  durasi_ms int, berhasil boolean NOT NULL, baris int NOT NULL DEFAULT 0,
  pesan text, pemicu text NOT NULL
);
CREATE INDEX IF NOT EXISTS sumber_tarik_log_idx ON sumber_tarik_log (kode, mulai DESC);

-- Alamat API bawaan (LOC, LOC WO, LKH). Tanpa baris = memakai alamat di kode.
CREATE TABLE IF NOT EXISTS api_bawaan (
  kode text PRIMARY KEY CHECK (kode IN ('loc','wo','lkh')),
  url text NOT NULL,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);
INSERT INTO peran_menu (peran_kode, menu_kode) VALUES ('admin', 'admin_source_api') ON CONFLICT DO NOTHING;
