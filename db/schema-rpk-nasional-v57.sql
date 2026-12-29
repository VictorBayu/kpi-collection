-- v57: RPK Nasional untuk NIK tertentu, dan jumlah kolom yang dibekukan.
-- Hanya menambah; isian cabang yang sudah ada tidak tersentuh.
BEGIN;
ALTER TABLE rpk_setting ADD COLUMN IF NOT EXISTS beku int NOT NULL DEFAULT 1 CHECK (beku BETWEEN 0 AND 10);

CREATE TABLE IF NOT EXISTS rpk_nasional (
  nik          text PRIMARY KEY,
  ditambah_oleh text NOT NULL,
  ditambah_pada timestamptz NOT NULL DEFAULT now()
);
COMMIT;
