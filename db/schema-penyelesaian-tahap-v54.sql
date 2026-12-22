-- v54: tahap pembayaran Insentif Penyelesaian di tengah bulan.
-- tahap > 0  : range tanggal yang diatur admin, tarif dasar tanpa progresif.
-- tahap 0    : akhir bulan. Memuat seluruh kontrak sebulan dengan tarif
--              progresif; yang dibayar = nominal akhir - yang sudah disetujui
--              di tahap tengah bulan.
CREATE TABLE IF NOT EXISTS penyelesaian_tahap (
  periode date NOT NULL,
  tahap smallint NOT NULL CHECK (tahap > 0),
  dari date NOT NULL, sampai date NOT NULL CHECK (sampai >= dari),
  diubah_oleh text, diubah_pada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (periode, tahap)
);
ALTER TABLE penyelesaian_hasil
  ADD COLUMN IF NOT EXISTS tahap smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tanggal date;
CREATE INDEX IF NOT EXISTS penyelesaian_hasil_tahap_idx ON penyelesaian_hasil (periode, agreement_no, tahap);

ALTER TABLE penyelesaian_pengajuan ADD COLUMN IF NOT EXISTS tahap smallint NOT NULL DEFAULT 0;
ALTER TABLE penyelesaian_pengajuan DROP CONSTRAINT IF EXISTS penyelesaian_pengajuan_pkey;
ALTER TABLE penyelesaian_pengajuan ADD CONSTRAINT penyelesaian_pengajuan_pkey PRIMARY KEY (periode, nik, tahap);
ALTER TABLE penyelesaian_pengajuan_log ADD COLUMN IF NOT EXISTS tahap smallint NOT NULL DEFAULT 0;
ALTER TABLE penyelesaian_validasi ADD COLUMN IF NOT EXISTS tahap smallint NOT NULL DEFAULT 0;
ALTER TABLE penyelesaian_validasi DROP CONSTRAINT IF EXISTS penyelesaian_validasi_pkey;
ALTER TABLE penyelesaian_validasi ADD CONSTRAINT penyelesaian_validasi_pkey PRIMARY KEY (periode, agreement_no, tahap);

-- bayar = nominal yang benar-benar diajukan di tahap itu. dibayar_awal dibaca
-- langsung dari tahap yang sudah disetujui, jadi tidak pernah basi.
CREATE OR REPLACE VIEW v_penyelesaian AS
SELECT x.*, CASE WHEN x.sah THEN GREATEST(x.insentif_akhir - x.dibayar_awal, 0) ELSE 0 END AS bayar,
       GREATEST(x.dibayar_awal - CASE WHEN x.sah THEN x.insentif_akhir ELSE 0 END, 0) AS lebih
  FROM (
    SELECT h.*, COALESCE(a.n, 0) AS dibayar_awal,
           h.berhak AND NOT EXISTS (SELECT 1 FROM penyelesaian_validasi t WHERE t.periode = h.periode AND t.agreement_no = h.agreement_no
                                       AND t.keputusan = 'tolak' AND (t.tahap = h.tahap OR h.tahap = 0)) AS sah
      FROM penyelesaian_hasil h
      LEFT JOIN LATERAL (
        SELECT sum(m.insentif_akhir) AS n
          FROM penyelesaian_hasil m
          JOIN penyelesaian_pengajuan g ON g.periode = m.periode AND g.nik = m.nik AND g.tahap = m.tahap AND g.status IN ('disetujui', 'dibayar')
         WHERE h.tahap = 0 AND m.tahap > 0 AND m.periode = h.periode AND m.agreement_no = h.agreement_no AND m.berhak
           AND NOT EXISTS (SELECT 1 FROM penyelesaian_validasi t WHERE t.periode = m.periode AND t.agreement_no = m.agreement_no AND t.keputusan = 'tolak' AND t.tahap = m.tahap)
      ) a ON true
  ) x;
