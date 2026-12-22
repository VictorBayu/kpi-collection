"use client";

import { useEffect, useRef, useState } from "react";

/** Dialog alasan — dipakai menolak kontrak dan mengembalikan periode. */
export default function DialogAlasan({ judul, tombol, sibuk, onKirim, onTutup }: { judul: string; tombol: string; sibuk: boolean; onKirim: (alasan: string) => void; onTutup: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [alasan, setAlasan] = useState("");
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="pv-dialog" onClose={onTutup} aria-labelledby="pv-judul">
      <form onSubmit={(e) => { e.preventDefault(); if (alasan.trim()) onKirim(alasan.trim()); }}>
        <h3 id="pv-judul">{judul}</h3>
        <label>Alasan (wajib)
          <textarea autoFocus rows={3} maxLength={300} value={alasan} onChange={(e) => setAlasan(e.target.value)} />
        </label>
        <div className="pv-dialog-aksi">
          <button type="button" className="btn ghost" onClick={onTutup}>Batal</button>
          <button type="submit" className="btn danger" disabled={sibuk || !alasan.trim()}>{sibuk ? "Memproses…" : tombol}</button>
        </div>
      </form>
    </dialog>
  );
}
