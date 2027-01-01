-- v62: warna header kolom rumus RPK dan batas penanda Plan Penanganan.
-- NULL = memakai bawaan. Aman dijalankan ulang.
ALTER TABLE rpk_setting ADD COLUMN IF NOT EXISTS tampilan jsonb;
