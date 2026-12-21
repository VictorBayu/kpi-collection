-- v45: Data Penyelesaian (Tarik & Lunas) — unggahan RAL, Biaya, Litigasi,
-- daftar collector eksternal, dan pemetaan nama collector → NIK.
-- Satu unggahan = satu jenis × satu periode; unggahan baru menggantikan yang
-- lama (aktif=false), baris lama tetap tersimpan untuk jejak.

CREATE TABLE IF NOT EXISTS penyelesaian_unggah (
  id           bigserial PRIMARY KEY,
  jenis        text NOT NULL CHECK (jenis IN ('ral','biaya','litigasi')),
  periode      date NOT NULL,
  nama_berkas  text,
  jumlah_baris integer NOT NULL DEFAULT 0,
  aktif        boolean NOT NULL DEFAULT true,
  diunggah_oleh text,
  diunggah_pada timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS penyelesaian_unggah_aktif_uq ON penyelesaian_unggah (jenis, periode) WHERE aktif;

-- agreement_no disimpan TANPA nol di depan (Excel membuangnya; LOC menyimpannya).
CREATE TABLE IF NOT EXISTS penyelesaian_ral (
  id bigserial PRIMARY KEY,
  unggah_id bigint NOT NULL REFERENCES penyelesaian_unggah(id) ON DELETE CASCADE,
  agreement_no text NOT NULL, ral_no text, office_name text, collection_group text,
  collector_name text, vendor_name text, ral_type text, ral_status text, start_date date,
  asset_name text
);
CREATE INDEX IF NOT EXISTS penyelesaian_ral_idx ON penyelesaian_ral (unggah_id, agreement_no);

CREATE TABLE IF NOT EXISTS penyelesaian_biaya (
  id bigserial PRIMARY KEY,
  unggah_id bigint NOT NULL REFERENCES penyelesaian_unggah(id) ON DELETE CASCADE,
  agreement_no text NOT NULL, tipe_biaya text, status text, no_transaksi text, subject text,
  product_code text, status_kontrak text, collector_id text, collector_name text,
  amount_before_tax numeric, amount_tax numeric, amount numeric,
  tanggal_invoice date, request_date date, branch text
);
CREATE INDEX IF NOT EXISTS penyelesaian_biaya_idx ON penyelesaian_biaya (unggah_id, agreement_no);

CREATE TABLE IF NOT EXISTS penyelesaian_litigasi (
  id bigserial PRIMARY KEY,
  unggah_id bigint NOT NULL REFERENCES penyelesaian_unggah(id) ON DELETE CASCADE,
  agreement_no text NOT NULL, tipe text, status text, request_pengajuan text,
  tanggal_request date, total_amount numeric, jumlah_budget numeric, branch text
);
CREATE INDEX IF NOT EXISTS penyelesaian_litigasi_idx ON penyelesaian_litigasi (unggah_id, agreement_no);

-- Daftar collector eksternal (nama PT). Bukan per periode.
CREATE TABLE IF NOT EXISTS collector_eksternal (
  nama_norm text PRIMARY KEY,
  nama text NOT NULL,
  ditambah_oleh text,
  ditambah_pada timestamptz NOT NULL DEFAULT now()
);

-- Pemetaan nama collector (RAL/LOC) → NIK, diingat lintas periode.
CREATE TABLE IF NOT EXISTS collector_peta (
  nama_norm text PRIMARY KEY,
  nama text NOT NULL,
  nik text NOT NULL,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);

-- Nama dibandingkan dalam bentuk huruf besar, spasi tunggal.
CREATE OR REPLACE FUNCTION norm_nama(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(regexp_replace(upper(btrim(coalesce(t, ''))), '\s+', ' ', 'g'), '')
$$;
CREATE OR REPLACE FUNCTION norm_agreement(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(ltrim(btrim(coalesce(t, '')), '0'), '')
$$;
