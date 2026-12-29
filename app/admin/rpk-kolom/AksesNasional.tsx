"use client";

import { useEffect, useState } from "react";
import Ikon from "@/components/Ikon";
import KotakCari from "@/components/KotakCari";

export type PenggunaNasional = { nik: string; nama: string; jabatan: string | null; cabang: string | null; login: boolean };

/** NIK yang boleh melihat RPK semua cabang. */
export default function AksesNasional({ daftar, onUbah }: { daftar: PenggunaNasional[]; onUbah: (nik: string, hapus: boolean) => Promise<string | null> }) {
  const [cari, setCari] = useState("");
  const [hasil, setHasil] = useState<Omit<PenggunaNasional, "login">[] | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);

  useEffect(() => {
    setHasil(null);
    if (cari.trim().length < 2) return;
    const c = new AbortController();
    const t = setTimeout(() => fetch(`/api/admin/rpk-kolom?pengguna=${encodeURIComponent(cari.trim())}`, { signal: c.signal })
      .then((r) => r.json()).then((j) => setHasil(j.pengguna ?? [])).catch(() => {}), 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [cari]);

  async function ubah(nik: string, hapus: boolean) {
    setSibuk(nik); setGalat(null);
    setGalat(await onUbah(nik, hapus));
    setSibuk(null);
  }
  const ada = new Set(daftar.map((d) => d.nik));
  const orang = (p: Omit<PenggunaNasional, "login">) => <div><b>{p.nama}</b><small><span className="num">{p.nik}</span>{p.jabatan && ` · ${p.jabatan}`}{p.cabang && ` · ${p.cabang}`}</small></div>;

  return (
    <section className="card rpk-akses">
      <div className="rpk-tambah">
        <KotakCari nilai={cari} onUbah={setCari} lebar={360} placeholder="Tambah: cari NIK atau nama" />
        {hasil && (
          <ul className="rpk-orang hasil">
            {hasil.map((p) => <li key={p.nik}>{orang(p)}{ada.has(p.nik) ? <span className="muted">Sudah ada</span> : <button className="btn sm" disabled={sibuk === p.nik} onClick={() => ubah(p.nik, false)}>Tambah</button>}</li>)}
            {!hasil.length && <li className="muted">Tidak ada pengguna aktif yang cocok</li>}
          </ul>
        )}
      </div>
      {galat && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span></div>}
      <ul className="rpk-orang">
        {daftar.map((p) => (
          <li key={p.nik}>{orang(p)}{!p.login && <span className="rpk-wajib">Tidak bisa login</span>}
            <button className="icobtn-t" aria-label={`Hapus akses ${p.nama}`} title="Hapus akses" disabled={sibuk === p.nik} onClick={() => ubah(p.nik, true)}><Ikon nama="trash" ukuran={16} /></button></li>
        ))}
        {!daftar.length && <li className="muted">Belum ada NIK. Admin selalu bisa melihat RPK Nasional.</li>}
      </ul>
    </section>
  );
}
