-- v60: aturan potensi per RPK dan simpanan rekap hariannya.
-- Aman dijalankan ulang. Selama kolom potensi NULL, aplikasi memakai aturan bawaan.
ALTER TABLE rpk_kelompok ADD COLUMN IF NOT EXISTS potensi jsonb;

CREATE TABLE IF NOT EXISTS rpk_potensi (
  posisi      date        NOT NULL,
  rpk_id      integer     NOT NULL,
  periode     date        NOT NULL,
  isi         jsonb       NOT NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (posisi, rpk_id)
);
