-- v48: validasi & persetujuan Insentif Penyelesaian.
-- Status per periode: estimasi → diajukan → disetujui → dibayar.
-- Keputusan per kontrak disimpan terpisah dari hasil hitung supaya bertahan
-- saat dihitung ulang; nik + nominal dipotret, jadi bila angkanya berubah
-- setelah divalidasi, kontrak itu otomatis minta dicek ulang.
CREATE TABLE IF NOT EXISTS penyelesaian_validasi (
  periode date NOT NULL,
  agreement_no text NOT NULL,
  keputusan text NOT NULL CHECK (keputusan IN ('valid','tolak')),
  alasan text,
  nik text,
  nominal numeric,
  oleh text,
  pada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (periode, agreement_no)
);
CREATE TABLE IF NOT EXISTS penyelesaian_status (
  periode date PRIMARY KEY,
  status text NOT NULL DEFAULT 'estimasi' CHECK (status IN ('estimasi','diajukan','disetujui','dibayar')),
  diajukan_oleh text, diajukan_pada timestamptz,
  disetujui_oleh text, disetujui_pada timestamptz,
  dibayar_oleh text, dibayar_pada timestamptz,
  total numeric, kontrak int
);
CREATE TABLE IF NOT EXISTS penyelesaian_status_log (
  id bigserial PRIMARY KEY,
  periode date NOT NULL,
  dari text NOT NULL, ke text NOT NULL,
  alasan text, total numeric, oleh text,
  pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS penyelesaian_status_log_idx ON penyelesaian_status_log (periode, pada DESC);

-- Bahan penelusuran per kontrak (Tracing KPI, detail PIC).
ALTER TABLE penyelesaian_hasil
  ADD COLUMN IF NOT EXISTS tgl_tarik date,
  ADD COLUMN IF NOT EXISTS od_movement text,
  ADD COLUMN IF NOT EXISTS status_kontrak text,
  ADD COLUMN IF NOT EXISTS ral_no text,
  ADD COLUMN IF NOT EXISTS ral_status text,
  ADD COLUMN IF NOT EXISTS ral_tanggal date;
