-- v47: LOC khusus WO (API getsaldoawalloc dengan show_wo_only=true).
-- Struktur disalin dari data_mentah (termasuk kolom turunan GENERATED) supaya
-- mapping kolom API sama persis; kolom kustom baru disinkronkan otomatis
-- sebelum tiap tarikan WO (lihat sinkronKolomWo di lib/tarik-api.ts).
CREATE TABLE IF NOT EXISTS data_mentah_wo (LIKE data_mentah INCLUDING ALL);
CREATE TABLE IF NOT EXISTS data_mentah_wo_staging (LIKE data_mentah_staging INCLUDING ALL);
CREATE TABLE IF NOT EXISTS tarik_status_wo (LIKE tarik_status INCLUDING ALL);
