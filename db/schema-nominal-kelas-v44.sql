-- v44: pita nominal per grading cabang (large/medium/small).
-- kelas NULL = berlaku untuk semua kelas (perilaku lama, tidak berubah).
ALTER TABLE indikator_nominal ADD COLUMN IF NOT EXISTS kelas text;
ALTER TABLE indikator_nominal DROP CONSTRAINT IF EXISTS ck_nominal_kelas;
ALTER TABLE indikator_nominal ADD CONSTRAINT ck_nominal_kelas CHECK (kelas IS NULL OR kelas IN ('large','medium','small'));
-- urutan unik per target saja masih aman: tiap kelas memakai urutan berbeda.

-- Pita pertama yang memuat nilai, mendahulukan pita kelas cabang PIC;
-- pita tanpa kelas menjadi cadangan. Tanpa pita cocok → 0.
CREATE OR REPLACE FUNCTION nominal_dari_pita(p_target UUID, p_nilai NUMERIC, p_kelas TEXT)
RETURNS NUMERIC LANGUAGE sql STABLE AS $$
  SELECT COALESCE((
    SELECT n.nominal FROM indikator_nominal n
     WHERE n.target_id = p_target
       AND p_nilai IS NOT NULL
       AND (n.kelas IS NULL OR n.kelas = lower(p_kelas))
       AND (n.nilai_min IS NULL OR p_nilai >= n.nilai_min)
       AND (n.nilai_max IS NULL OR p_nilai <  n.nilai_max)
     ORDER BY (n.kelas IS NULL), n.urutan
     LIMIT 1
  ), 0)
$$;
