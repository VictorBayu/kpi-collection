-- Daftar karyawan dari API employee-assignments + getAllListCollectionGroup.
-- Dipakai mengisi Pengguna & Akses (akun tanpa login).
CREATE TABLE IF NOT EXISTS karyawan_api (
  nik TEXT PRIMARY KEY, nama TEXT NOT NULL, kode_cg TEXT, role_code TEXT,
  jabatan_api TEXT, jabatan TEXT, bucket TEXT, product TEXT, area_tagih TEXT,
  cabang TEXT, area TEXT, ditarik_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE api_bawaan DROP CONSTRAINT IF EXISTS api_bawaan_kode_check,
  ADD CONSTRAINT api_bawaan_kode_check CHECK (kode IN ('loc','wo','lkh','karyawan','cg'));
