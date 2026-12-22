"use client";

import { useEffect, useRef, useState } from "react";
import Ikon from "@/components/Ikon";

type Kode = "estimasi" | "diajukan" | "disetujui" | "dibayar";
type Jml = { n: number; total: number };
export type StatusHasil = {
  status: Kode; berjalan: boolean; rinci: any;
  jumlah: { menunggu: Jml; cek_ulang: Jml; valid: Jml; ditolak: Jml };
  log: { dari: string; ke: string; alasan: string | null; total: string | null; pada: string; nama: string | null }[];
};

const TAHAP: { kode: Kode; label: string }[] = [
  { kode: "estimasi", label: "Estimasi" }, { kode: "diajukan", label: "Diajukan" }, { kode: "disetujui", label: "Disetujui" }, { kode: "dibayar", label: "Dibayar" },
];
const LABEL = Object.fromEntries(TAHAP.map((t) => [t.kode, t.label])) as Record<string, string>;
const rp = (v: any) => "Rp" + Math.round(Number(v) || 0).toLocaleString("id-ID");
const waktu = (s: string) => new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

/** Dialog alasan — dipakai menolak kontrak dan mengembalikan periode. */
export function DialogAlasan({ judul, tombol, sibuk, onKirim, onTutup }: { judul: string; tombol: string; sibuk: boolean; onKirim: (alasan: string) => void; onTutup: () => void }) {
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

/** Tahap periode, sisa pekerjaan validasi, dan satu tindakan berikutnya. */
export default function ValidasiBar({ status, sayaNik, sibuk, onPindah, onLihat }: {
  status: StatusHasil; sayaNik: string; sibuk: boolean;
  onPindah: (ke: Kode, alasan?: string) => Promise<boolean>; onLihat: (v: "menunggu" | "cek_ulang" | "valid" | "ditolak") => void;
}) {
  const [kembali, setKembali] = useState(false);
  const kini = TAHAP.findIndex((t) => t.kode === status.status);
  const { menunggu, cek_ulang, valid, ditolak } = status.jumlah;
  const sisa = menunggu.n + cek_ulang.n;
  const r = status.rinci;
  const oleh: Partial<Record<Kode, [string | null, string | null]>> = {
    diajukan: [r?.diajukan_nama, r?.diajukan_pada], disetujui: [r?.disetujui_nama, r?.disetujui_pada], dibayar: [r?.dibayar_nama, r?.dibayar_pada],
  };
  const halangan = status.status === "estimasi"
    ? status.berjalan ? "Bisa diajukan setelah tutup bulan" : sisa ? `${sisa} kontrak belum divalidasi` : !valid.n ? "Belum ada kontrak valid" : null
    : status.status === "diajukan" && r?.diajukan_oleh === sayaNik ? "Menunggu persetujuan orang lain" : null;
  const lanjut: Record<Kode, { ke: Kode; label: string; tanya: string } | null> = {
    estimasi: { ke: "diajukan", label: "Ajukan persetujuan", tanya: `Ajukan ${valid.n} kontrak senilai ${rp(valid.total)}? Angka akan terkunci.` },
    diajukan: { ke: "disetujui", label: "Setujui", tanya: `Setujui ${valid.n} kontrak senilai ${rp(valid.total)}?` },
    disetujui: { ke: "dibayar", label: "Tandai dibayar", tanya: `Tandai ${rp(valid.total)} sudah dibayar? Status ini tidak bisa dikembalikan.` },
    dibayar: null,
  };
  const l = lanjut[status.status];
  return (
    <div className="pv-bar">
      <ol className="pv-tahap" aria-label="Status periode">
        {TAHAP.map((t, i) => (
          <li key={t.kode} className={i < kini ? "lewat" : i === kini ? "kini" : ""} aria-current={i === kini ? "step" : undefined}>
            <span className="pv-bulat" aria-hidden>{i < kini || status.status === "dibayar" ? <Ikon nama="check" ukuran={13} /> : i + 1}</span>
            <span><b>{t.label}</b>{i <= kini && oleh[t.kode]?.[1] && <small>{oleh[t.kode]![0]} · {waktu(oleh[t.kode]![1]!)}</small>}</span>
          </li>
        ))}
      </ol>
      <div className="pv-bawah">
        <div className="pv-hitung">
          {([["menunggu", "Menunggu", menunggu], ["cek_ulang", "Cek ulang", cek_ulang], ["valid", "Valid", valid], ["ditolak", "Ditolak", ditolak]] as const).map(([k, label, j]) => (
            <button key={k} type="button" disabled={!j.n} onClick={() => onLihat(k)}>
              <span>{label}</span><b className="num">{j.n}</b>{k !== "ditolak" && <small className="num">{rp(j.total)}</small>}
            </button>
          ))}
        </div>
        <div className="pv-tindak">
          {halangan && <span className="pv-halangan">{halangan}</span>}
          {(status.status === "diajukan" || status.status === "disetujui") && <button type="button" className="btn ghost" disabled={sibuk} onClick={() => setKembali(true)}>Kembalikan</button>}
          {l && <button type="button" className="btn primary" disabled={sibuk || !!halangan} onClick={() => { if (confirm(l.tanya)) void onPindah(l.ke); }}>{l.label}</button>}
        </div>
      </div>
      {status.log.length > 0 && (
        <details className="pn-tolak pv-log"><summary>Riwayat status</summary>
          <ul>{status.log.map((x, i) => <li key={i}><span>{LABEL[x.dari]} → <b>{LABEL[x.ke]}</b>{x.alasan ? ` · ${x.alasan}` : ""}</span><span>{x.nama} · {waktu(x.pada)}</span></li>)}</ul>
        </details>
      )}
      {kembali && <DialogAlasan judul="Kembalikan ke Estimasi" tombol="Kembalikan" sibuk={sibuk} onTutup={() => setKembali(false)}
        onKirim={async (a) => { if (await onPindah("estimasi", a)) setKembali(false); }} />}
    </div>
  );
}
