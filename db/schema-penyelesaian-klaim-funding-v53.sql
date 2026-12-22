-- Penanda klaim asuransi (E.2h) dan potong funding (E.2i) per kontrak.
-- tgl_klaim: Tgl Klaim Asuransi dari LOC. funding_*: kontrak baru untuk unit
-- yang sama yang cair di periode perhitungan.
ALTER TABLE penyelesaian_hasil
  ADD COLUMN IF NOT EXISTS tgl_klaim TEXT,
  ADD COLUMN IF NOT EXISTS funding_kontrak TEXT,
  ADD COLUMN IF NOT EXISTS funding_tgl TEXT;
