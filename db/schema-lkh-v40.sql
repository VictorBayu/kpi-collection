-- =====================================================================
-- v40 — Laporan Kunjungan Harian (LKH) dari API Collar getreportlkh.
-- Dipakai untuk regularity (bab IX.C) dan syarat insentif penyelesaian.
-- =====================================================================
CREATE TABLE IF NOT EXISTS lkh_aktivitas (
  activity_code      TEXT PRIMARY KEY,
  trans_no           TEXT,
  rym                TEXT NOT NULL,
  branch_id          TEXT NOT NULL,
  agreement_no       TEXT,
  nik                VARCHAR,
  nama_collector     TEXT,
  jabatan            TEXT,
  product            TEXT,
  due_date           DATE,
  tgl_kunjungan      DATE,
  tanggal_aktifitas  TIMESTAMPTZ,
  tipe_aktifitas     TEXT,
  hasil_aktifitas    TEXT,
  interaksi_by       TEXT,
  case_category      TEXT,
  tgl_bayar          DATE,
  tgl_upload         DATE,
  ptp_date           DATE,
  nominal_bayar      NUMERIC,
  ovd_days           INTEGER,
  bucket_ovd         INTEGER,
  outstanding_principal NUMERIC,
  installment_amount NUMERIC,
  ditarik_pada       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lkh_rym_nik ON lkh_aktivitas (rym, nik);
CREATE INDEX IF NOT EXISTS idx_lkh_agreement ON lkh_aktivitas (agreement_no, tanggal_aktifitas);

CREATE TABLE IF NOT EXISTS lkh_tarik_log (
  id           BIGSERIAL PRIMARY KEY,
  rym          TEXT NOT NULL,
  mulai        TIMESTAMPTZ NOT NULL DEFAULT now(),
  selesai      TIMESTAMPTZ,
  jumlah_baris INTEGER,
  cabang_gagal TEXT[],
  pesan        TEXT,
  pemicu       TEXT
);
