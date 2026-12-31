"use client";

import { useState, type ReactNode } from "react";

const BUSUR = ["#33408A", "#4650B4", "#5F63DA", "#8286F2", "#B4B9FF"];
const TUMPUK: [string, number, string][] = [["Awal bulan", 2, "#4650B4"], ["Tengah bulan", 4, "#5F63DA"], ["Akhir bulan", 6, "#8286F2"]];
const JANJI = new Set([2, 4, 8, 11, 12, 16, 20, 23, 25]);
const HARI_INI = 14;

/** Titik tengah tiap ruas busur, dibulatkan supaya sama di server dan browser. */
const titik = (i: number) => {
  const t = Math.PI * (1 - (9.5 + 20.25 * i) / 100);
  return { x: Math.round(280 + 230 * Math.cos(t)), y: Math.round(286 - 230 * Math.sin(t)) };
};

const GambarKpi = (
  <svg viewBox="0 0 560 300" fill="none" aria-hidden>
    {BUSUR.map((w, i) => <path key={w} d="M50 280 A230 230 0 0 1 510 280" pathLength={100} stroke={w} strokeWidth={74} strokeDasharray="19 100" strokeDashoffset={-20.25 * i} />)}
    {BUSUR.map((w, i) => <text key={w} {...titik(i)} textAnchor="middle" fill={i < 3 ? "#fff" : "#0B1330"} fontSize={17} fontWeight={600}>KPI {i + 1}</text>)}
  </svg>
);
const GambarInsentif = (
  <svg viewBox="0 0 560 300" fill="none" aria-hidden>
    {TUMPUK.map(([label, n, w], k) => (
      <g key={label}>
        {Array.from({ length: n }, (_, i) => <rect key={i} x={10 + k * 190} y={222 - i * 40} width={160} height={32} rx={16} fill={i === n - 1 ? "#FDBA74" : w} />)}
        <text x={90 + k * 190} y={288} textAnchor="middle" fill="#D5DBF0" fontSize={16} fontWeight={500}>{label}</text>
      </g>
    ))}
  </svg>
);
const GambarRencana = (
  <div className="msk-kalender" aria-hidden>
    <div>{Array.from({ length: 28 }, (_, i) => i + 1).map((n) => <span key={n} className={JANJI.has(n) ? "janji" : n === HARI_INI ? "kini" : undefined}>{n}</span>)}</div>
    <p><span><i className="janji" />Ada janji bayar</span><span><i className="kini" />Hari ini</span></p>
  </div>
);

const ISI: { nama: string; judul: string; teks: string; gambar: ReactNode; rinci: [string, string][] }[] = [
  { nama: "KPI", judul: "Tahu posisi skor Anda setiap hari.", teks: "Skor berjalan, dari KPI 1 sampai KPI 5.", gambar: GambarKpi,
    rinci: [["Skor KPI", "Nilai bulanan dari semua indikator."], ["Per indikator", "Capaian dibanding targetnya."], ["Progres harian", "Posisi skor di bulan berjalan."]] },
  { nama: "Insentif", judul: "Lihat insentif sebelum bulan berakhir.", teks: "Proyeksi mengikuti pencapaian Anda di bulan berjalan.", gambar: GambarInsentif,
    rinci: [["Proyeksi", "Perkiraan nominal bulan berjalan."], ["Rincian", "Reguler, reward, dan penalty."], ["Penyelesaian", "Status pengajuan Tarik dan Lunas."]] },
  { nama: "Rencana kontrak", judul: "Setiap kontrak punya rencana.", teks: "Diisi cabang, dipantau sampai tingkat nasional.", gambar: GambarRencana,
    rinci: [["Janji bayar", "Tanggal bayar tiap kontrak."], ["Plan penyelesaian", "BTC, Flow, atau Share Matel."], ["Kuadran", "Kuadran 1 sampai 4 dan kronologis."]] },
];

/** Panel kiri halaman login. Semua gambarnya ilustrasi, bukan data. */
export default function Sorotan() {
  const [kini, setKini] = useState(0);
  return (
    <>
      <div className="msk-tab" role="group" aria-label="Pilih yang ditampilkan">
        {ISI.map((x, i) => <button key={x.nama} type="button" aria-pressed={i === kini} onClick={() => setKini(i)}>{x.nama}</button>)}
      </div>
      {/* Ketiganya bertumpuk di satu tempat supaya tinggi panel tidak berubah saat berpindah. */}
      <div className="msk-layar">
        {ISI.map((x, i) => (
          <section key={x.nama} className={i === kini ? "kini" : undefined}>
            <div><h2>{x.judul}</h2><p>{x.teks}</p></div>
            <div className="msk-gambar">{x.gambar}</div>
            <dl>{x.rinci.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </>
  );
}
