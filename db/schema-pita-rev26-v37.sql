-- =====================================================================
-- v37 — Poin KPI & pengakuan SR mengikuti SE KPI & Insentif Rev 26
-- (SE/ASM/X/26-030, Lampiran A dan bab V.A).
--
-- 1. poin_kpi_dari_pita(): pita KPI dibaca "> min s.d. <= max" seperti
--    notasi Lampiran A, dan ujung band yang bernilai bulat tertinggi
--    dikurangi 0,01 (band 1.00-1.99, bukan 1.00-2.00). Contoh SR TT 1
--    R2 86% -> 1.99. Hanya dipakai peran kpi/reguler; pita tier tetap
--    memakai poin_dari_pita() lama.
-- 2. Pita KPI periode 2026-11 & 2026-12 disusun ulang dari Lampiran A.
-- 3. Pengakuan SR dilengkapi (Bayar 1,5x, Out 30+, Out NPF, Rollback)
--    dan penyebut SR TT 1 dibatasi ovd_max > 0.
-- Cadangan data lama: bak_v37_pita, bak_v37_syarat, bak_v37_pengakuan.
-- =====================================================================

CREATE OR REPLACE FUNCTION poin_kpi_dari_pita(p_target UUID, p_nilai NUMERIC)
RETURNS NUMERIC LANGUAGE plpgsql STABLE AS $$
DECLARE r RECORD; lo NUMERIC; hi NUMERIC;
BEGIN
  IF p_nilai IS NULL THEN RETURN NULL; END IF;

  SELECT * INTO r FROM indikator_pita
   WHERE target_id = p_target
     AND (nilai_min IS NULL OR p_nilai >  nilai_min)
     AND (nilai_max IS NULL OR p_nilai <= nilai_max)
   ORDER BY urutan LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF r.nilai_min IS NULL OR r.nilai_max IS NULL
     OR r.nilai_max = r.nilai_min OR r.poin_max = r.poin_min THEN
    RETURN r.poin_min;
  END IF;

  lo := r.poin_min; hi := r.poin_max;
  -- Puncak band x.99: ujung yang poinnya lebih tinggi & bulat dikurangi 0,01.
  IF hi > lo AND hi = trunc(hi) THEN hi := hi - 0.01; END IF;
  IF lo > hi AND lo = trunc(lo) THEN lo := lo - 0.01; END IF;

  RETURN ROUND(lo + (p_nilai - r.nilai_min) / (r.nilai_max - r.nilai_min) * (hi - lo), 2);
END $$;

-- ---------------------------------------------------------------------
-- Cadangan
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bak_v37_pita AS SELECT * FROM indikator_pita;
CREATE TABLE IF NOT EXISTS bak_v37_syarat AS SELECT * FROM indikator_syarat;
CREATE TABLE IF NOT EXISTS bak_v37_pengakuan AS SELECT * FROM indikator_pengakuan;

-- ---------------------------------------------------------------------
-- 2. Pita dari Lampiran A. arah 'naik' = makin besar makin baik.
--    e1..e5 = batas band poin 1|2|3|4|5 (urut naik).
-- ---------------------------------------------------------------------
CREATE TEMP TABLE lamp_a (nama text, produk text, arah text,
  e1 numeric, e2 numeric, e3 numeric, e4 numeric, e5 numeric) ON COMMIT DROP;
INSERT INTO lamp_a VALUES
 ('SR TT 1','R2','naik',82,86,90,93,97),   ('SR TT 1','R4','naik',82,87,93,95,98),
 ('SR 1-30','R2','naik',10,20,35,45,55),   ('SR 1-30','R4','naik',5,15,35,45,55),
 ('SR 1-60','R2','naik',15,25,35,45,55),   ('SR 1-60','R4','naik',10,20,35,45,55),
 ('SR 31-60','R2','naik',10,20,40,45,55),  ('SR 31-60','R4','naik',10,20,45,55,65),
 ('SR 61-90','R2','naik',0,15,30,40,50),   ('SR 61-90','R4','naik',0,20,40,55,65),
 ('SR 91-210','R2','naik',0,7,15,25,35),   ('SR 91-210','R4','naik',0,10,25,40,55),
 ('SR 61-210','R2','naik',0,7,15,25,35),   ('SR 61-210','R4','naik',0,10,25,40,55),
 ('Flow 1','R2','turun',1.5,3,4,7,9),      ('Flow 1','R4','turun',1,2.5,3.5,7,9),
 ('Repeat Roll','R2','turun',10,20,30,40,50), ('Repeat Roll','R4','turun',10,15,20,35,50),
 ('Stay 1-30','R2','turun',20,30,40,55,65),   ('Stay 1-30','R4','turun',20,30,40,60,70),
 ('Flow 31','R2','turun',6,10,14,24,30),      ('Flow 31','R4','turun',5,7,10,22,28),
 ('Stay 31-60','R2','turun',10,15,20,35,50),  ('Stay 31-60','R4','turun',10,20,30,55,65),
 ('Flow 61','R2','turun',20,25,30,50,60),     ('Flow 61','R4','turun',5,10,15,35,50),
 ('Flow 91','R2','turun',15,25,40,60,70),     ('Flow 91','R4','turun',5,10,15,30,50),
 ('Flow 121','R2','turun',25,45,65,80,90),    ('Flow 121','R4','turun',15,25,35,60,85);

CREATE TEMP TABLE sasaran ON COMMIT DROP AS
SELECT t.id AS target_id, l.*
  FROM indikator_target t
  JOIN indikator_def d ON d.id = t.indikator_id
  JOIN lamp_a l ON l.nama = d.nama AND l.produk = t.produk
 WHERE t.aktif AND t.peran IN ('kpi','reguler')
   AND t.periode IN ('2026-11-01','2026-12-01')
   AND t.sumber_target IS DISTINCT FROM 'target_tier';

DELETE FROM indikator_pita WHERE target_id IN (SELECT target_id FROM sasaran);

INSERT INTO indikator_pita (target_id, urutan, nilai_min, nilai_max, poin_min, poin_max)
SELECT s.target_id, b.urutan, b.mn, b.mx, b.p0, b.p1
  FROM sasaran s
 CROSS JOIN LATERAL (
   SELECT * FROM (VALUES
     (0, NULL::numeric, s.e1, 1::numeric, 1::numeric),
     (1, s.e1, s.e2, 1, 2), (2, s.e2, s.e3, 2, 3),
     (3, s.e3, s.e4, 3, 4), (4, s.e4, s.e5, 4, 5),
     (5, s.e5, NULL, 5, 5)) v(urutan, mn, mx, p0, p1)
   WHERE s.arah = 'naik'
   UNION ALL
   SELECT * FROM (VALUES
     (0, NULL::numeric, s.e1, 5::numeric, 5::numeric),
     (1, s.e1, s.e2, 5, 4), (2, s.e2, s.e3, 4, 3),
     (3, s.e3, s.e4, 3, 2), (4, s.e4, s.e5, 2, 1),
     (5, s.e5, NULL, 1, 1)) v(urutan, mn, mx, p0, p1)
   WHERE s.arah = 'turun'
 ) b(urutan, mn, mx, p0, p1);

-- ---------------------------------------------------------------------
-- 3. Pengakuan SR (berlaku untuk semua periode saat dihitung ulang)
-- ---------------------------------------------------------------------
-- SR 1-30: sukses = success_pd_r2 (BTC/Tarik/Lunas/Lunas Pokok ATAU
-- Bayar 1,5x angsuran; ekspresinya tanpa syarat PD).
UPDATE indikator_syarat s SET kolom = 'success_pd_r2', operator = 'sama', nilai = '{1}'
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 WHERE s.komponen_id = k.id AND d.nama = 'SR 1-30' AND k.urutan = 0
   AND s.kolom = 'od_movement';

-- SR 31-60: + Out 30+
UPDATE indikator_syarat s SET nilai = '{BTC,Lunas,"Lunas Pokok",Tarik,"Out 30+"}'
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 WHERE s.komponen_id = k.id AND d.nama = 'SR 31-60' AND k.urutan = 0 AND s.kolom = 'od_movement';

-- SR 61-90: + Rollback, Out 30+
UPDATE indikator_syarat s SET nilai = '{BTC,Lunas,"Lunas Pokok",Tarik,Rollback,"Out 30+"}'
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 WHERE s.komponen_id = k.id AND d.nama = 'SR 61-90' AND k.urutan = 0 AND s.kolom = 'od_movement';

-- SR 61-210: + Rollback, Out 30+, Out NPF
UPDATE indikator_syarat s SET nilai = '{BTC,Lunas,"Lunas Pokok",Tarik,Rollback,"Out 30+","Out NPF"}'
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 WHERE s.komponen_id = k.id AND d.nama = 'SR 61-210' AND k.urutan = 0 AND s.kolom = 'od_movement';

-- SR 91-210: + Out NPF, Out 30+ (100%) di syarat dan tabel pengakuan
UPDATE indikator_syarat s SET nilai = '{BTC,Lunas,"Lunas Pokok",Tarik,Rollback,"Out NPF","Out 30+"}'
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 WHERE s.komponen_id = k.id AND d.nama = 'SR 91-210' AND k.urutan = 0 AND s.kolom = 'od_movement';

INSERT INTO indikator_pengakuan (komponen_id, urutan, nilai, persen)
SELECT k.id, x.u, x.n, 100
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 CROSS JOIN (VALUES (10, 'Out NPF'), (11, 'Out 30+')) x(u, n)
 WHERE d.nama = 'SR 91-210' AND k.urutan = 0
ON CONFLICT (komponen_id, nilai) DO NOTHING;

-- SR TT 1: penyebut hanya Current yang pernah menyentuh overdue 1
INSERT INTO indikator_syarat (komponen_id, urutan, kolom, operator, nilai)
SELECT k.id, 9, 'ovd_max', 'lebih', '{0}'
  FROM indikator_komponen k JOIN indikator_def d ON d.id = k.indikator_id
 WHERE d.nama = 'SR TT 1' AND k.urutan = 1
   AND NOT EXISTS (SELECT 1 FROM indikator_syarat s WHERE s.komponen_id = k.id AND s.kolom = 'ovd_max');
