-- v43: riwayat perubahan target indikator (menu Master > Target Indicator
-- dan simpanan dari Create Indicator). Kunci alami dipakai, bukan target_id,
-- karena Create Indicator menulis ulang baris indikator_target tiap simpan.
CREATE TABLE IF NOT EXISTS target_riwayat (
  id            bigserial PRIMARY KEY,
  periode       date        NOT NULL,
  indikator_id  uuid        NOT NULL,
  indikator     text        NOT NULL,
  alias         text        NOT NULL,
  produk        text        NOT NULL,
  jenis         text        NOT NULL CHECK (jenis IN ('pita', 'nominal')),
  sebelum       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  sesudah       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  alasan        text,
  sumber        text        NOT NULL DEFAULT 'target_indicator',
  diubah_oleh   text,
  diubah_pada   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS target_riwayat_periode_idx ON target_riwayat (periode, diubah_pada DESC);
CREATE INDEX IF NOT EXISTS target_riwayat_kunci_idx ON target_riwayat (indikator_id, alias, produk, periode);
