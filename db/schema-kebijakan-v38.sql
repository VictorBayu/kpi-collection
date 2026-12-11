-- =====================================================================
-- v38 — Pengaturan kebijakan SE KPI & Insentif Rev 26
--   periode_setting   : tanggal Half Month per periode (bab IX.A).
--   karyawan_penanda  : penanda karyawan baru (OKARU) & resign karena
--                       fraud/integritas (bab XI.H & XI.J).
-- =====================================================================

CREATE TABLE IF NOT EXISTS periode_setting (
  periode         DATE PRIMARY KEY CHECK (EXTRACT(DAY FROM periode) = 1),
  tgl_half_month  DATE,
  catatan         TEXT,
  diubah_oleh     TEXT,
  diubah_pada     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_hm_bulan_sama CHECK (
    tgl_half_month IS NULL OR date_trunc('month', tgl_half_month)::date = periode)
);

CREATE TABLE IF NOT EXISTS karyawan_penanda (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nik              VARCHAR NOT NULL,
  jenis            TEXT NOT NULL CHECK (jenis IN ('okaru','resign_fraud')),
  -- okaru: tanggal efektif setelah OKARU & dapat login.
  -- resign_fraud: tanggal resign.
  tanggal          DATE NOT NULL,
  keterangan       TEXT,
  dibuat_oleh      TEXT,
  dibuat_pada      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (nik, jenis)
);
CREATE INDEX IF NOT EXISTS idx_penanda_nik ON karyawan_penanda (nik);

-- Periode pertama yang diakui untuk karyawan baru: tanggal 1 bulan
-- SETELAH tanggal efektif OKARU (contoh SE: efektif s.d. akhir Januari
-- -> diakui mulai 1 Februari).
CREATE OR REPLACE FUNCTION periode_mulai_okaru(p_nik TEXT)
RETURNS DATE LANGUAGE sql STABLE AS $$
  SELECT (date_trunc('month', tanggal) + interval '1 month')::date
    FROM karyawan_penanda WHERE nik = p_nik AND jenis = 'okaru'
$$;
