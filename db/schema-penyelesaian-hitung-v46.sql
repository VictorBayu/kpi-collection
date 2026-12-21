-- v46: Mesin Insentif Penyelesaian — pengaturan, tarif (SE KPI Rev 26 B/C/D),
-- faktor biaya, hasil per kontrak. Semua angka tarif bisa diubah dari menu.

ALTER TABLE penyelesaian_biaya ADD COLUMN IF NOT EXISTS reason text;
ALTER TABLE penyelesaian_biaya ADD COLUMN IF NOT EXISTS issue text;

CREATE TABLE IF NOT EXISTS penyelesaian_setting (
  id          smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nilai       jsonb NOT NULL,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);
INSERT INTO penyelesaian_setting (id, nilai) VALUES (1, '{
  "porsi_internal_eksternal": 50,
  "pd_ambang": 60, "pd_tambahan": 200000,
  "reason_tidak_dihitung": ["Mobilisasi"],
  "reason_gugur": ["Pendampingan", "Tebus/Gadai", "Individu Non ProfColl"],
  "litigasi_sebagai_biaya": "biaya",
  "ovd_biaya_min": 121,
  "status_lunas": ["RRD", "EXP"],
  "tipe_lunas_khusus": ["Prepayment Pelsus"]
}'::jsonb) ON CONFLICT (id) DO NOTHING;

-- skema B = aktif ovd 0–30, C = aktif ovd ≥31, D = WO.
-- B/C: batas_min/max = jumlah kontrak progresif. D: batas = amount recovery
-- (partial: OSP sebelum bayar); rasio = pelunasan vs OSP (gt_osp/ge50/lt50).
CREATE TABLE IF NOT EXISTS penyelesaian_tarif (
  id bigserial PRIMARY KEY,
  skema text NOT NULL CHECK (skema IN ('B','C','D')),
  kategori text NOT NULL CHECK (kategori IN ('lunas','tarik','partial')),
  angke text CHECK (angke IN ('ge7','1_6')),
  kendaraan text NOT NULL CHECK (kendaraan IN ('mobil','motor')),
  batas_min numeric, batas_max numeric,
  rasio text CHECK (rasio IN ('gt_osp','ge50','lt50')),
  persen numeric, maks numeric, nominal numeric,
  urutan int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS penyelesaian_faktor_biaya (
  id bigserial PRIMARY KEY,
  kendaraan text NOT NULL CHECK (kendaraan IN ('mobil','motor')),
  biaya_min numeric, biaya_max numeric,   -- min < biaya <= max (min NULL = dari 0)
  faktor numeric NOT NULL,                -- persen insentif yang dibayar
  urutan int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS penyelesaian_hasil (
  id bigserial PRIMARY KEY,
  periode date NOT NULL,
  agreement_no text NOT NULL,
  nik text, nama_collector text, peran_penerima text,     -- internal / internal_porsi
  kategori text, skema text, angke text, kendaraan text, produk text,
  ovd_awal int, angke_awal int, cash_in numeric, osp numeric, collection_score text,
  jml_progresif int, band text, tarif_dipakai text,
  dasar numeric, persen numeric, maks numeric, insentif_awal numeric,
  rasio_khusus numeric, tambahan_pd numeric, nominal_biaya numeric, faktor_biaya numeric,
  porsi numeric, insentif_akhir numeric NOT NULL DEFAULT 0,
  berhak boolean NOT NULL, alasan text,
  dihitung_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS penyelesaian_hasil_idx ON penyelesaian_hasil (periode, nik);

-- Seed tarif SE KPI Rev 26 (hanya bila tabel masih kosong)
INSERT INTO penyelesaian_tarif (skema,kategori,angke,kendaraan,batas_min,batas_max,rasio,persen,maks,nominal,urutan)
SELECT * FROM (VALUES
('B','lunas','ge7','mobil',1,1,NULL,2,700000,NULL,0),
('B','tarik','ge7','mobil',1,1,NULL,NULL,NULL,600000,0),
('B','lunas','ge7','mobil',2,3,NULL,4,900000,NULL,1),
('B','tarik','ge7','mobil',2,3,NULL,NULL,NULL,800000,1),
('B','lunas','ge7','mobil',4,NULL,NULL,6,1300000,NULL,2),
('B','tarik','ge7','mobil',4,NULL,NULL,NULL,NULL,1200000,2),
('B','lunas','ge7','motor',1,4,NULL,5,500000,NULL,0),
('B','tarik','ge7','motor',1,4,NULL,NULL,NULL,400000,0),
('B','lunas','ge7','motor',5,7,NULL,7,700000,NULL,1),
('B','tarik','ge7','motor',5,7,NULL,NULL,NULL,600000,1),
('B','lunas','ge7','motor',8,NULL,NULL,10,1000000,NULL,2),
('B','tarik','ge7','motor',8,NULL,NULL,NULL,NULL,900000,2),
('B','lunas','1_6','mobil',1,1,NULL,2,1100000,NULL,0),
('B','tarik','1_6','mobil',1,1,NULL,NULL,NULL,900000,0),
('B','lunas','1_6','mobil',2,3,NULL,4,1600000,NULL,1),
('B','tarik','1_6','mobil',2,3,NULL,NULL,NULL,1400000,1),
('B','lunas','1_6','mobil',4,NULL,NULL,6,2300000,NULL,2),
('B','tarik','1_6','mobil',4,NULL,NULL,NULL,NULL,2100000,2),
('B','lunas','1_6','motor',1,4,NULL,10,800000,NULL,0),
('B','tarik','1_6','motor',1,4,NULL,NULL,NULL,700000,0),
('B','lunas','1_6','motor',5,7,NULL,12,1100000,NULL,1),
('B','tarik','1_6','motor',5,7,NULL,NULL,NULL,900000,1),
('B','lunas','1_6','motor',8,NULL,NULL,14,1600000,NULL,2),
('B','tarik','1_6','motor',8,NULL,NULL,NULL,NULL,1400000,2),
('C','lunas','ge7','mobil',1,1,NULL,6,1700000,NULL,0),
('C','tarik','ge7','mobil',1,1,NULL,NULL,NULL,1400000,0),
('C','lunas','ge7','mobil',2,3,NULL,6,1900000,NULL,1),
('C','tarik','ge7','mobil',2,3,NULL,NULL,NULL,1700000,1),
('C','lunas','ge7','mobil',4,NULL,NULL,6,2700000,NULL,2),
('C','tarik','ge7','mobil',4,NULL,NULL,NULL,NULL,2500000,2),
('C','lunas','ge7','motor',1,4,NULL,10,1100000,NULL,0),
('C','tarik','ge7','motor',1,4,NULL,NULL,NULL,900000,0),
('C','lunas','ge7','motor',5,7,NULL,10,1400000,NULL,1),
('C','tarik','ge7','motor',5,7,NULL,NULL,NULL,1200000,1),
('C','lunas','ge7','motor',8,NULL,NULL,10,1900000,NULL,2),
('C','tarik','ge7','motor',8,NULL,NULL,NULL,NULL,1700000,2),
('C','lunas','1_6','mobil',1,1,NULL,6,2100000,NULL,0),
('C','tarik','1_6','mobil',1,1,NULL,NULL,NULL,1800000,0),
('C','lunas','1_6','mobil',2,3,NULL,9,2600000,NULL,1),
('C','tarik','1_6','mobil',2,3,NULL,NULL,NULL,2300000,1),
('C','lunas','1_6','mobil',4,NULL,NULL,12,3300000,NULL,2),
('C','tarik','1_6','mobil',4,NULL,NULL,NULL,NULL,3000000,2),
('C','lunas','1_6','motor',1,4,NULL,10,1500000,NULL,0),
('C','tarik','1_6','motor',1,4,NULL,NULL,NULL,1300000,0),
('C','lunas','1_6','motor',5,7,NULL,12,1800000,NULL,1),
('C','tarik','1_6','motor',5,7,NULL,NULL,NULL,1600000,1),
('C','lunas','1_6','motor',8,NULL,NULL,14,2300000,NULL,2),
('C','tarik','1_6','motor',8,NULL,NULL,NULL,NULL,2100000,2),
('D','tarik',NULL,'mobil',NULL,75000000,NULL,NULL,NULL,2500000,0),
('D','tarik',NULL,'mobil',75000000,NULL,NULL,NULL,NULL,4000000,1),
('D','lunas',NULL,'mobil',NULL,75000000,'gt_osp',6,3000000,NULL,0),
('D','lunas',NULL,'mobil',NULL,75000000,'ge50',3,2000000,NULL,1),
('D','lunas',NULL,'mobil',NULL,75000000,'lt50',1,1000000,NULL,2),
('D','lunas',NULL,'mobil',75000000,NULL,'gt_osp',6,4500000,NULL,3),
('D','lunas',NULL,'mobil',75000000,NULL,'ge50',3,3500000,NULL,4),
('D','lunas',NULL,'mobil',75000000,NULL,'lt50',1,2500000,NULL,5),
('D','partial',NULL,'mobil',NULL,75000000,NULL,10,2500000,NULL,0),
('D','partial',NULL,'mobil',75000000,NULL,NULL,10,4000000,NULL,1),
('D','tarik',NULL,'motor',NULL,10000000,NULL,NULL,NULL,1600000,0),
('D','tarik',NULL,'motor',10000000,NULL,NULL,NULL,NULL,2000000,1),
('D','lunas',NULL,'motor',NULL,10000000,'gt_osp',12,1600000,NULL,0),
('D','lunas',NULL,'motor',NULL,10000000,'ge50',6,1200000,NULL,1),
('D','lunas',NULL,'motor',NULL,10000000,'lt50',3,800000,NULL,2),
('D','lunas',NULL,'motor',10000000,NULL,'gt_osp',12,2500000,NULL,3),
('D','lunas',NULL,'motor',10000000,NULL,'ge50',6,1700000,NULL,4),
('D','lunas',NULL,'motor',10000000,NULL,'lt50',3,1300000,NULL,5),
('D','partial',NULL,'motor',NULL,10000000,NULL,10,1200000,NULL,0),
('D','partial',NULL,'motor',10000000,NULL,NULL,10,1700000,NULL,1)
) t WHERE NOT EXISTS (SELECT 1 FROM penyelesaian_tarif);
INSERT INTO penyelesaian_faktor_biaya (kendaraan,biaya_min,biaya_max,faktor,urutan)
SELECT * FROM (VALUES
('mobil',NULL,5000000,75,0),
('mobil',5000000,10000000,50,1),
('mobil',10000000,15000000,40,2),
('mobil',15000000,NULL,30,3),
('motor',NULL,1000000,75,0),
('motor',1000000,2000000,50,1),
('motor',2000000,NULL,40,2)
) t WHERE NOT EXISTS (SELECT 1 FROM penyelesaian_faktor_biaya);
