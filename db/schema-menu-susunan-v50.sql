-- v50: susunan navigasi yang diatur admin lewat Master Menu.
-- Satu baris: seluruh susunan disimpan sekaligus supaya selalu utuh.
-- Kosong = memakai susunan bawaan di lib/menu.ts.
CREATE TABLE IF NOT EXISTS menu_susunan (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nilai jsonb NOT NULL,
  versi int NOT NULL DEFAULT 1,
  diubah_oleh text,
  diubah_pada timestamptz NOT NULL DEFAULT now()
);
INSERT INTO peran_menu (peran_kode, menu_kode) VALUES ('admin', 'admin_master_menu') ON CONFLICT DO NOTHING;
