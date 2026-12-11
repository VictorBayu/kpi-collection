-- =====================================================================
-- v39 — Half Month, target & growth per Area (SE KPI Rev 26)
-- =====================================================================

-- Target Half Month per jabatan (Lampiran B). prefix dicocokkan ke awal
-- alias jabatan (mis. 'RE' cocok 'RE R2' dan 'RE MIX').
CREATE TABLE IF NOT EXISTS hm_target (
  prefix     TEXT NOT NULL,
  indikator  TEXT NOT NULL,
  target     NUMERIC(8,2) NOT NULL,
  PRIMARY KEY (prefix, indikator)
);
INSERT INTO hm_target VALUES
  ('FC TT','SR TT 1',80), ('FC F','SR TT 1',80), ('FC F','SR 1-30',18),
  ('FC SA','SR 1-30',18), ('FAR','SR 1-60',17), ('RE','SR 31-60',16),
  ('MBS','SR 61-90',14), ('MEBS','SR 61-210',12), ('EBS','SR 91-210',10)
ON CONFLICT DO NOTHING;

-- Snapshot pencapaian pada Half Month: diisi setiap Hitung periode
-- berjalan selama tanggal hari ini <= tanggal Half Month, sehingga yang
-- tersimpan adalah hasil tarikan terakhir sampai tanggal itu.
CREATE TABLE IF NOT EXISTS kpi_snapshot_hm (
  periode      DATE NOT NULL,
  nik          VARCHAR NOT NULL,
  jabatan      TEXT,
  produk       TEXT NOT NULL,
  indikator    TEXT NOT NULL,
  pencapaian   NUMERIC,
  diambil_pada TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (periode, nik, produk, indikator)
);

-- Target penyelesaian & growth per Area (unggah Excel).
CREATE TABLE IF NOT EXISTS area_target (
  periode              DATE NOT NULL CHECK (EXTRACT(DAY FROM periode) = 1),
  area                 TEXT NOT NULL,
  produk               TEXT NOT NULL,
  target_penyelesaian  NUMERIC,
  growth_delq          NUMERIC,
  growth_aset          NUMERIC,
  diunggah_oleh        TEXT,
  diunggah_pada        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (periode, area, produk)
);
