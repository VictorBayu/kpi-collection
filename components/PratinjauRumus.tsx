"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
// Paket @types/react-dom belum terpasang; createPortal sendiri tersedia di react-dom.
// @ts-expect-error -- tanpa deklarasi tipe
import { createPortal } from "react-dom";
import type { RumusTampil, MekanismeTarget } from "@/lib/laporan-indikator";

const OP_SYARAT: Record<string, string> = {
  sama: "=", tidak_sama: "≠", termasuk: "salah satu", tidak_termasuk: "bukan salah satu",
  mengandung: "mengandung", lebih: ">", lebih_sama: "≥", kurang: "<", kurang_sama: "≤",
  antara: "antara", kosong: "kosong", terisi: "terisi",
};
const OP_HUBUNG: Record<string, string> = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const HURUF = "ABCDEFGH";

function judulKomponen(k: RumusTampil["komponen"][number]) {
  if (k.label) return k.label;
  const kol = k.kolomLabel ?? "baris";
  return k.agregat === "COUNT" ? `Jumlah ${k.kolom ? kol : "kontrak"}`
    : k.agregat === "COUNT_DISTINCT" ? `Jumlah unik ${kol}`
    : k.agregat === "SUM" ? `Total ${kol}`
    : k.agregat === "AVG" ? `Rata-rata ${kol}`
    : `${k.agregat} ${kol}`;
}

/**
 * Pratinjau rumus indikator yang muncul saat nama indikator disorot.
 *
 * Mengikuti pola popover: muncul dekat pemicunya setelah jeda singkat,
 * tetap terbuka selama kursor berada di pemicu atau di panelnya, tertutup
 * dengan Esc, dan bisa dibuka dengan papan ketik (fokus). Panel dipasang di
 * body lewat portal: di dalam sel tabel yang menempel (sticky) panel akan
 * tertimpa sel-sel lain karena sel itu membentuk lapisan tumpuk sendiri.
 */
export default function PratinjauRumus({ rumus, mekanisme, semuaRumus, children }: {
  rumus: RumusTampil | undefined; mekanisme?: MekanismeTarget; semuaRumus?: Record<string, RumusTampil>; children: ReactNode;
}) {
  const [buka, setBuka] = useState(false);
  const [posisi, setPosisi] = useState<{ top: number; left: number; atas: boolean } | null>(null);
  const pemicu = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();

  const jadwal = useCallback((nilai: boolean, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setBuka(nilai), ms);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useLayoutEffect(() => {
    if (!buka || !pemicu.current) return;
    const atur = () => {
      const r = pemicu.current!.getBoundingClientRect();
      const lebar = Math.min(440, window.innerWidth - 24);
      const tinggi = panel.current?.offsetHeight ?? 320;
      const atas = r.bottom + 10 + tinggi > window.innerHeight && r.top - 10 - tinggi > 0;
      setPosisi({
        top: atas ? r.top - 10 - tinggi : r.bottom + 10,
        left: Math.max(12, Math.min(r.left, window.innerWidth - lebar - 12)),
        atas,
      });
    };
    atur();
    // Menggulir isi panel sendiri tidak boleh menutupnya; hanya gulir halaman/tabel.
    const tutup = (e?: Event) => {
      if (e && panel.current && e.target instanceof Node && panel.current.contains(e.target)) return;
      setBuka(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setBuka(false); };
    window.addEventListener("scroll", tutup, true);
    const ukur = () => setBuka(false);
    window.addEventListener("resize", ukur);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("scroll", tutup, true);
      window.removeEventListener("resize", ukur);
      window.removeEventListener("keydown", esc);
    };
  }, [buka]);

  if (!rumus) return <>{children}</>;

  return (
    <>
      <span ref={pemicu} className="rp-pemicu" tabIndex={0} aria-describedby={buka ? id : undefined}
            onMouseEnter={() => jadwal(true, 280)} onMouseLeave={() => jadwal(false, 160)}
            onFocus={() => jadwal(true, 0)} onBlur={() => jadwal(false, 0)}>
        {children}
      </span>
      {buka && typeof document !== "undefined" && createPortal(
        <div ref={panel} id={id} role="tooltip" className={"rp-panel" + (posisi?.atas ? " atas" : "")}
             style={{ top: posisi?.top ?? -9999, left: posisi?.left ?? -9999 }}
             onMouseEnter={() => jadwal(true, 0)} onMouseLeave={() => jadwal(false, 160)}>
          <Isi r={rumus} />
          {mekanisme && <Rupiah m={mekanisme} semua={semuaRumus ?? {}} nama={rumus.nama} />}
        </div>,
        document.body)}
    </>
  );
}

function Isi({ r }: { r: RumusTampil }) {
  const ks = r.komponen;
  return (
    <>
      <div className="rp-kepala">
        <span className="rp-ikon" aria-hidden>ƒ</span>
        <div className="rp-judul">
          <b>{r.nama}</b>
          {r.deskripsi && <span>{r.deskripsi}</span>}
        </div>
      </div>

      <div className="rp-persamaan" aria-label="Rumus">
        {ks.length ? ks.map((k, i) => (
          <span key={i} className="rp-tok-grup">
            {i > 0 && <span className="rp-op">{OP_HUBUNG[k.operatorSebelum ?? ""] ?? k.operatorSebelum}</span>}
            <span className={`rp-tok t${i % 4}`}>{HURUF[i]}</span>
          </span>
        )) : <span className="muted">Belum ada komponen</span>}
        {r.kaliSeratus && <><span className="rp-op">×</span><span className="rp-angka">100</span></>}
        {r.satuan && <span className="rp-satuan">{r.satuan}</span>}
      </div>

      <ol className="rp-daftar">
        {ks.map((k, i) => (
          <li key={i}>
            <span className={`rp-tok kecil t${i % 4}`}>{HURUF[i]}</span>
            <div className="rp-komp">
              <div className="rp-komp-judul">{judulKomponen(k)}</div>
              <div className="rp-komp-meta">
                {k.agregat === "COUNT" ? "Hitung baris" : k.agregat === "SUM" ? "Jumlahkan" : k.agregat}
                {k.kolomLabel && <> · <code>{k.kolomLabel}</code></>}
              </div>
              {k.syarat.length > 0 && (
                <div className="rp-syarat">
                  <span className="rp-lbl">bila</span>
                  {k.syarat.map((s, j) => (
                    <span key={j} className="rp-syarat-baris">
                      {j > 0 && <span className="rp-gabung">{k.gabung}</span>}
                      <code>{s.kolomLabel}</code> <span className="rp-opsy">{OP_SYARAT[s.operator] ?? s.operator}</span>{" "}
                      {s.operator === "antara" ? <><i>{s.nilai[0]}</i> – <i>{s.nilai[1]}</i></>
                        : s.operator === "kosong" || s.operator === "terisi" ? null
                        : s.nilai.map((v) => <i key={v}>{v}</i>)}
                    </span>
                  ))}
                </div>
              )}
              {k.pengakuanKolom && k.pengakuan.length > 0 && (
                <div className="rp-pengakuan">
                  <span className="rp-lbl">diakui menurut <code>{k.pengakuanLabel}</code></span>
                  <span className="rp-pengakuan-isi">
                    {k.pengakuan.map((p) => <span key={p.nilai}>{p.nilai} <b>{p.persen.toLocaleString("id-ID")}%</b></span>)}
                  </span>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>

      <div className="rp-kaki">
        <span>Dihitung per {r.cakupan === "cabang" ? "cabang" : "PIC"}</span>
      </div>
    </>
  );
}

const OP_GERBANG: Record<string, string> = { lebih: ">", lebih_sama: "≥", kurang: "<", kurang_sama: "≤", sama: "=" };
const fmtAngka = (v: number) => v.toLocaleString("id-ID", { maximumFractionDigits: 2 });
/** Angka batas pita: 120000000.01 ditulis "120 jt" — pecahan .01 hanya penanda batas. */
function singkat(v: number) {
  const b = Math.round(v * 100) / 100;
  const bulat = Math.abs(b - Math.round(b)) < 0.02 ? Math.round(b) : b;
  if (Math.abs(bulat) >= 1e9) return `${fmtAngka(bulat / 1e9)} M`;
  if (Math.abs(bulat) >= 1e6) return `${fmtAngka(bulat / 1e6)} jt`;
  return fmtAngka(bulat);
}
const pecahan = (v: number | null) => v !== null && Math.abs(v - Math.round(v)) > 0.001;

/** Rumus mini indikator pendukung: "A ÷ B × 100" dengan judul komponennya. */
function RumusMini({ r }: { r: RumusTampil | undefined }) {
  if (!r || !r.komponen.length) return null;
  return (
    <span className="rp-mini">
      {r.komponen.map((k, i) => (
        <span key={i}>
          {i > 0 && <span className="rp-op kecil"> {OP_HUBUNG[k.operatorSebelum ?? ""] ?? k.operatorSebelum} </span>}
          {judulKomponen(k)}
        </span>
      ))}
      {r.kaliSeratus && <span className="rp-op kecil"> × 100</span>}
    </span>
  );
}

/** Bagian "jadi rupiah": syarat kelayakan dari data pendukung, lalu besaran (pita atau tarif). */
function Rupiah({ m, semua, nama }: { m: MekanismeTarget; semua: Record<string, RumusTampil>; nama: string }) {
  const judul = m.peran === "penalty" ? "Cara jadi potongan" : "Cara jadi rupiah";
  return (
    <div className="rp-rupiah">
      <div className="rp-sub-judul"><span className="rp-rp" aria-hidden>Rp</span>{judul}</div>

      {m.gerbang.length > 0 && (
        <div className="rp-blok">
          <span className="rp-lbl">1 · Syarat kelayakan — semua harus terpenuhi</span>
          <ul className="rp-gerbang">
            {m.gerbang.map((g, i) => {
              const r = g.sumberId ? semua[g.sumberId] : undefined;
              return (
                <li key={i}>
                  <span className="rp-cek" aria-hidden>✓</span>
                  <div>
                    <div className="rp-gerbang-baris">
                      <b>{g.label || g.sumberNama || `${nama} (indikator ini)`}</b>
                      <span className="rp-ambang">{OP_GERBANG[g.operator] ?? g.operator} {fmtAngka(g.nilai)}{r?.satuan === "%" || r?.kaliSeratus ? "%" : ""}</span>
                    </div>
                    {g.sumberId ? <RumusMini r={r} /> : <span className="rp-mini">nilai indikator ini sendiri</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="rp-blok">
        <span className="rp-lbl">{m.gerbang.length ? "2 · " : ""}Besaran</span>
        {m.pita.length > 0 ? (
          <>
            <div className="rp-mini">
              Ditentukan oleh <b>{m.pemilihNama ?? "nilai indikator ini"}</b>
              {m.pemilihId && semua[m.pemilihId] && <> — <RumusMini r={semua[m.pemilihId]} /></>}
            </div>
            <table className="rp-pita">
              <tbody>
                {m.pita.map((p, i) => (
                  <tr key={i}>
                    <td>
                      {p.kelas && <span className="rp-kelas">{p.kelas[0].toUpperCase() + p.kelas.slice(1)}</span>}
                      {p.min === null && p.max === null ? "Semua nilai"
                        : p.min === null ? `${pecahan(p.max) ? "≤" : "<"} ${singkat(p.max!)}`
                        : p.max === null ? `${pecahan(p.min) ? ">" : "≥"} ${singkat(p.min)}`
                        : `${pecahan(p.min) ? ">" : "≥"} ${singkat(p.min)} s.d. ${pecahan(p.max) ? "≤" : "<"} ${singkat(p.max)}`}
                    </td>
                    <td className="r"><b>Rp {p.nominal.toLocaleString("id-ID")}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : m.nilaiEfek !== null ? (
          <div className="rp-tarif">
            {m.jenisNilai === "persen" ? `${fmtAngka(m.nilaiEfek)}%` : `Rp ${m.nilaiEfek.toLocaleString("id-ID")}`}
            <span> × nilai pencapaian</span>
          </div>
        ) : <span className="muted">Besaran belum diatur di pendaftaran ini.</span>}
      </div>

      {m.gerbang.length > 0 && (
        <p className="rp-catatan">Bila salah satu syarat tidak terpenuhi, atau datanya belum ada, nominal ditahan (Rp 0) dan alasannya dicatat di rincian PIC.</p>
      )}
    </div>
  );
}
