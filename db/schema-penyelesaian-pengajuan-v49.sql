-- v49: pengajuan insentif penyelesaian per PIC, disetujui role Approval HO.
-- estimasi → diajukan (oleh PIC) → disetujui (HO) → dibayar (HO).
-- Menggantikan penyelesaian_status dan penyelesaian_status_log dari v48,
-- yang tidak dipakai lagi (kosong).
CREATE TABLE IF NOT EXISTS penyelesaian_pengajuan (
  periode date NOT NULL,
  nik text NOT NULL,
  status text NOT NULL DEFAULT 'estimasi' CHECK (status IN ('estimasi','diajukan','disetujui','dibayar')),
  total_diajukan numeric, diajukan_pada timestamptz,
  total_disetujui numeric, disetujui_oleh text, disetujui_pada timestamptz,
  dibayar_oleh text, dibayar_pada timestamptz,
  alasan_kembali text,
  PRIMARY KEY (periode, nik)
);
CREATE TABLE IF NOT EXISTS penyelesaian_pengajuan_log (
  id bigserial PRIMARY KEY,
  periode date NOT NULL, nik text NOT NULL,
  aksi text NOT NULL, alasan text, total numeric, oleh text NOT NULL,
  pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS penyelesaian_pengajuan_log_idx ON penyelesaian_pengajuan_log (periode, nik, pada DESC);

-- Role khusus approval. Orangnya ditugaskan lewat Pengguna & Akses.
INSERT INTO peran (kode, nama, keterangan, bawaan, urutan, aktif)
VALUES ('approval_ho', 'Approval HO', 'Menyetujui insentif penyelesaian yang diajukan PIC.', false, 45, true)
ON CONFLICT (kode) DO NOTHING;
INSERT INTO peran_menu (peran_kode, menu_kode) VALUES ('approval_ho', 'admin_persetujuan') ON CONFLICT DO NOTHING;
-- Admin ikut melihat menu ini (tanpa hak memutuskan).
INSERT INTO peran_menu (peran_kode, menu_kode) VALUES ('admin', 'admin_persetujuan') ON CONFLICT DO NOTHING;
