"use client";

import { useState } from "react";

export default function LoginForm() {
  const [nik, setNik] = useState("");
  const [password, setPassword] = useState("");
  const [lihat, setLihat] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  async function masuk(e: React.FormEvent) {
    e.preventDefault();
    setGalat(null);
    setSibuk(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nik, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      // Muat ulang penuh, bukan router.replace(). Router Cache milik Next
      // masih menyimpan halaman milik akun sebelumnya; kalau tidak dibuang,
      // pengguna baru bisa melihat sisa data akun lama sampai refresh paksa.
      window.location.replace(data.tujuan);
    } catch (e: any) {
      setGalat(e.message);
      setSibuk(false);
    }
  }

  return (
    <form onSubmit={masuk} className="msk-form">
      <div className="msk-kolom">
        <label htmlFor="nik">Nomor Induk Karyawan (NIK)</label>
        <div className="msk-input">
          <input id="nik" className="num" inputMode="numeric" autoComplete="username" placeholder="8 digit"
                 value={nik} required onChange={(e) => setNik(e.target.value)} />
        </div>
      </div>
      <div className="msk-kolom">
        <label htmlFor="password">Password</label>
        <div className="msk-input">
          <input id="password" type={lihat ? "text" : "password"} autoComplete="current-password" placeholder="Password Anda"
                 value={password} required onChange={(e) => setPassword(e.target.value)} />
          <button type="button" onClick={() => setLihat(!lihat)} aria-label={lihat ? "Sembunyikan password" : "Lihat password"}>{lihat ? "Sembunyikan" : "Lihat"}</button>
        </div>
      </div>
      {galat && <p className="inline-error" role="alert">{galat}</p>}
      <button className="msk-kirim" disabled={sibuk}>{sibuk ? "Memeriksa…" : "Masuk"}</button>
    </form>
  );
}
