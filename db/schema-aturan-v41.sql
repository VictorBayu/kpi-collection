-- =====================================================================
-- v41 — Aturan kebijakan insentif (reward / penalty berbentuk persen
-- dari nominal dasar) yang bisa diatur dan dicek di menu Pengaturan
-- Kebijakan. Menggantikan angka tetap jabatan MIX di mesin insentif.
--
--   kondisi 'produk_kurang'       : KPI produk tertentu < ambang
--   kondisi 'semua_produk_lolos'  : jumlah produk >= min_produk dan KPI
--                                   SEMUA produk >= ambang
-- Berlaku untuk jabatan yang cocok dengan jabatan_pola (LIKE, atas
-- jabatan ter-normalisasi), pada periode berlaku_mulai..berlaku_sampai.
-- =====================================================================
CREATE TABLE IF NOT EXISTS aturan_kebijakan (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama          TEXT NOT NULL,
  jenis         TEXT NOT NULL CHECK (jenis IN ('reward','penalty')),
  persen        NUMERIC NOT NULL CHECK (persen >= 0 AND persen <= 100),
  jabatan_pola  TEXT NOT NULL,
  kondisi       TEXT NOT NULL CHECK (kondisi IN ('produk_kurang','semua_produk_lolos')),
  produk        TEXT,
  ambang_kpi    NUMERIC NOT NULL DEFAULT 3,
  min_produk    INTEGER NOT NULL DEFAULT 1,
  berlaku_mulai DATE NOT NULL DEFAULT date '2026-10-01',
  berlaku_sampai DATE,
  aktif         BOOLEAN NOT NULL DEFAULT true,
  keterangan    TEXT,
  diubah_oleh   TEXT,
  diubah_pada   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (kondisi <> 'produk_kurang' OR produk IS NOT NULL)
);

INSERT INTO aturan_kebijakan (nama, jenis, persen, jabatan_pola, kondisi, produk, ambang_kpi, min_produk, keterangan)
SELECT 'Penalty MIX', 'penalty', 10, '%MIX', 'produk_kurang', 'R2', 3, 1,
       'Jabatan MIX: KPI produk R2 di bawah 3 dikenai penalty 10% dari insentif prestasi (SE Rev 26).'
WHERE NOT EXISTS (SELECT 1 FROM aturan_kebijakan WHERE nama = 'Penalty MIX');
INSERT INTO aturan_kebijakan (nama, jenis, persen, jabatan_pola, kondisi, produk, ambang_kpi, min_produk, keterangan)
SELECT 'Tambahan MIX', 'reward', 10, '%MIX', 'semua_produk_lolos', NULL, 3, 2,
       'Jabatan MIX: KPI semua produk (minimal 2 produk) >= 3 mendapat tambahan 10% dari insentif prestasi (SE Rev 26).'
WHERE NOT EXISTS (SELECT 1 FROM aturan_kebijakan WHERE nama = 'Tambahan MIX');
