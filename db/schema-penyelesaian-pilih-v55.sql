-- v55: PIC memilih kontrak yang diajukan di tiap tahap. Yang tidak dipilih di
-- tahap tengah bulan tetap bisa diajukan di akhir bulan.
ALTER TABLE penyelesaian_hasil ADD COLUMN IF NOT EXISTS dipilih boolean NOT NULL DEFAULT true;

-- Kolom baru ikut h.*, jadi view harus dibuat ulang (bukan REPLACE).
DROP VIEW IF EXISTS v_penyelesaian;
CREATE VIEW v_penyelesaian AS
SELECT x.*, CASE WHEN x.sah AND x.dipilih THEN GREATEST(x.insentif_akhir - x.dibayar_awal, 0) ELSE 0 END AS bayar,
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
         WHERE h.tahap = 0 AND m.tahap > 0 AND m.periode = h.periode AND m.agreement_no = h.agreement_no AND m.berhak AND m.dipilih
           AND NOT EXISTS (SELECT 1 FROM penyelesaian_validasi t WHERE t.periode = m.periode AND t.agreement_no = m.agreement_no AND t.keputusan = 'tolak' AND t.tahap = m.tahap)
      ) a ON true
  ) x;
