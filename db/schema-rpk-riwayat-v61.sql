-- v61: riwayat harian isian RPK dan jumlah update per kontrak.
-- Satu kontrak satu baris per hari: diubah lagi di hari yang sama menimpa
-- barisnya, jadi yang tersimpan selalu keadaan terakhir hari itu.
-- Aman dijalankan ulang.
BEGIN;

ALTER TABLE rpk_isian ADD COLUMN IF NOT EXISTS jumlah_update integer NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS rpk_riwayat (
  periode       date        NOT NULL,
  agreement_no  text        NOT NULL,
  tanggal       date        NOT NULL,             -- tanggal Jakarta
  cabang        text        NOT NULL,
  nilai         jsonb       NOT NULL,             -- hanya kolom yang dipilih di tab Riwayat
  rpk           integer[],                        -- RPK kontrak saat disimpan; NULL = isian sebelum v61
  jumlah_update integer     NOT NULL DEFAULT 1,   -- jumlah update sampai hari itu
  diubah_oleh   text        NOT NULL,
  diubah_pada   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (periode, agreement_no, tanggal)
);

-- Kolom isian yang tidak disimpan, kolom LOC yang ikut disimpan, dan lama simpan (bulan).
ALTER TABLE rpk_setting ADD COLUMN IF NOT EXISTS riwayat jsonb;

-- Isian yang sudah ada menjadi titik awal, pada tanggal terakhir diubahnya.
INSERT INTO rpk_riwayat (periode, agreement_no, tanggal, cabang, nilai, jumlah_update, diubah_oleh, diubah_pada)
SELECT periode, agreement_no, (diubah_pada AT TIME ZONE 'Asia/Jakarta')::date, cabang, nilai, jumlah_update, diubah_oleh, diubah_pada
  FROM rpk_isian WHERE nilai <> '{}'::jsonb
ON CONFLICT DO NOTHING;

COMMIT;
