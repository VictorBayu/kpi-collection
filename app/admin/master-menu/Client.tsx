"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import { PETA_MENU } from "@/lib/menu";
import { MENU_WAJIB, grupBawaan, periksaSusunan, type EntriSusunan, type ItemSusunan } from "@/lib/menu-susunan";

type Data = { susunan: EntriSusunan[]; versi: number; diubahPada: string | null; oleh: string | null };
const ATAS = "__atas";
const tukar = <T,>(a: T[], i: number, j: number) => { const b = [...a]; [b[i], b[j]] = [b[j], b[i]]; return b; };

function Sakelar({ on, label, kunci, onUbah }: { on: boolean; label: string; kunci?: boolean; onUbah: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={kunci} className={"mm-sakelar" + (on ? " on" : "")} onClick={() => onUbah(!on)}>
      <i aria-hidden />
    </button>
  );
}

function Geser({ nama, awal, akhir, onGeser }: { nama: string; awal: boolean; akhir: boolean; onGeser: (d: -1 | 1) => void }) {
  return (
    <span className="mm-geser">
      <button type="button" disabled={awal} aria-label={`Naikkan ${nama}`} onClick={() => onGeser(-1)}><Ikon nama="chevronRight" ukuran={14} className="mm-naik" /></button>
      <button type="button" disabled={akhir} aria-label={`Turunkan ${nama}`} onClick={() => onGeser(1)}><Ikon nama="chevronRight" ukuran={14} className="mm-turun" /></button>
    </span>
  );
}

/** Master Menu: nama, letak, urutan, dan status aktif menu navigasi. */
export default function Client({ awal }: { awal: Data }) {
  const router = useRouter();
  const [data, setData] = useState(awal);
  const [susunan, setSusunan] = useState(awal.susunan);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const fokus = useRef<string | null>(null);

  const berubah = useMemo(() => JSON.stringify(susunan) !== JSON.stringify(data.susunan), [susunan, data]);
  const salah = berubah ? periksaSusunan(susunan) : null;
  const grup = susunan.filter((e) => e.jenis === "grup");

  useEffect(() => {
    if (!berubah) return;
    const tahan = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", tahan);
    return () => window.removeEventListener("beforeunload", tahan);
  }, [berubah]);
  useEffect(() => {
    if (!fokus.current) return;
    const el = document.getElementById("mm-" + fokus.current) as HTMLInputElement | null;
    el?.focus(); el?.select(); fokus.current = null;
  }, [susunan]);

  const ubah = (f: (s: EntriSusunan[]) => EntriSusunan[]) => { setPesan(null); setSusunan(f); };
  const ubahEntri = (kode: string, p: Partial<ItemSusunan>) => ubah((s) => s.map((e) => (e.kode === kode ? { ...e, ...p } : e)));
  const ubahItem = (g: string, kode: string, p: Partial<ItemSusunan>) =>
    ubah((s) => s.map((e) => (e.jenis === "grup" && e.kode === g ? { ...e, isi: e.isi.map((x) => (x.kode === kode ? { ...x, ...p } : x)) } : e)));

  function pindah(item: ItemSusunan, tujuan: string) {
    const x: ItemSusunan = { kode: item.kode, label: item.label, aktif: item.aktif };
    ubah((s) => {
      const tanpa = s.filter((e) => !(e.jenis === "menu" && e.kode === x.kode)).map((e) => (e.jenis === "grup" ? { ...e, isi: e.isi.filter((y) => y.kode !== x.kode) } : e));
      return tujuan === ATAS ? [...tanpa, { jenis: "menu", ...x }]
        : tanpa.map((e) => (e.jenis === "grup" && e.kode === tujuan ? { ...e, aktif: e.aktif || x.kode === MENU_WAJIB, isi: [...e.isi, x] } : e));
    });
  }
  function tambah() {
    const kode = "g_" + Math.random().toString(36).slice(2, 10).padEnd(8, "0");
    let n = 1; while (grup.some((g) => g.label === (n === 1 ? "Menu baru" : `Menu baru ${n}`))) n++;
    fokus.current = kode;
    ubah((s) => [...s, { jenis: "grup", kode, label: n === 1 ? "Menu baru" : `Menu baru ${n}`, aktif: true, isi: [] }]);
  }
  async function simpan(isi: EntriSusunan[] | null) {
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch("/api/admin/master-menu", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ susunan: isi, versi: data.versi }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? "Gagal menyimpan.", nada: "bad" }); return; }
      setData(j); setSusunan(j.susunan);
      setPesan({ t: isi ? "Susunan menu tersimpan." : "Susunan menu kembali ke bawaan.", nada: "good" });
      router.refresh();
    } catch { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); } finally { setSibuk(false); }
  }

  const baris = (x: ItemSusunan, letak: string, geser: React.ReactNode, onUbah: (p: Partial<ItemSusunan>) => void, matiGrup = false) => {
    const m = PETA_MENU.get(x.kode)!;
    return (
      <div className={"mm-baris" + (x.aktif && !matiGrup ? "" : " mati")} key={x.kode}>
        {geser}
        <span className="mm-ikon"><Ikon nama={m.ikon ?? "file"} ukuran={16} /></span>
        <span className="mm-nama">
          <input value={x.label} maxLength={40} aria-label={`Nama menu ${m.label}`} onChange={(e) => onUbah({ label: e.target.value })} />
          {x.label !== m.label
            ? <small>Nama asli: {m.label} <button type="button" onClick={() => onUbah({ label: m.label })}>Kembalikan</button></small>
            : <small className="num">{m.href}</small>}
        </span>
        <select value={letak} aria-label={`Letak ${x.label}`} onChange={(e) => pindah(x, e.target.value)}>
          <option value={ATAS}>Bilah atas</option>
          {grup.map((g) => <option key={g.kode} value={g.kode}>{g.label || "(tanpa nama)"}</option>)}
        </select>
        <Sakelar on={x.aktif} kunci={x.kode === MENU_WAJIB} label={`Aktifkan ${x.label}`} onUbah={(v) => onUbah({ aktif: v })} />
      </div>
    );
  };

  return (
    <>
      <JudulHalaman judul="Master Menu"
        meta={data.diubahPada ? <span className="muted">Diubah {data.oleh} · {new Date(data.diubahPada).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</span> : undefined}
        aksi={<>
          <button type="button" className="btn ghost" disabled={sibuk || data.versi === 0} onClick={() => { if (confirm("Kembalikan semua nama, letak, dan status menu ke bawaan? Menu buatan sendiri akan dihapus.")) void simpan(null); }}>Kembali ke bawaan</button>
          <button type="button" className="btn" disabled={sibuk} onClick={tambah}><Ikon nama="plus" ukuran={15} /> Tambah menu</button>
        </>} />
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}

      <div className="mm-daftar">
        {susunan.map((e, i) => {
          const geser = <Geser nama={e.label} awal={i === 0} akhir={i === susunan.length - 1} onGeser={(d) => ubah((s) => tukar(s, i, i + d))} />;
          if (e.jenis === "menu") return <section className="card mm-kartu" key={e.kode}>{baris(e, ATAS, geser, (p) => ubahEntri(e.kode, p))}</section>;
          const wajib = e.isi.some((x) => x.kode === MENU_WAJIB);
          return (
            <section className="card mm-kartu" key={e.kode} aria-label={`Menu ${e.label}`}>
              <header className={"mm-baris mm-kepala" + (e.aktif ? "" : " mati")}>
                {geser}
                <span className="mm-ikon grup"><Ikon nama="layers" ukuran={16} /></span>
                <span className="mm-nama">
                  <input id={"mm-" + e.kode} value={e.label} maxLength={40} aria-label="Nama menu" onChange={(ev) => ubahEntri(e.kode, { label: ev.target.value })} />
                  {grupBawaan(e.kode) && e.label !== e.kode
                    ? <small>Nama asli: {e.kode} <button type="button" onClick={() => ubahEntri(e.kode, { label: e.kode })}>Kembalikan</button></small>
                    : <small>{e.isi.length} submenu</small>}
                </span>
                {!grupBawaan(e.kode) && (
                  <button type="button" className="btn ghost sm" disabled={e.isi.length > 0} title={e.isi.length ? "Pindahkan submenunya dulu" : undefined}
                    onClick={() => ubah((s) => s.filter((y) => y.kode !== e.kode))}><Ikon nama="trash" ukuran={14} /> Hapus</button>)}
                <Sakelar on={e.aktif} kunci={wajib} label={`Aktifkan ${e.label}`} onUbah={(v) => ubahEntri(e.kode, { aktif: v })} />
              </header>
              {e.isi.map((x, k) => baris(x, e.kode,
                <Geser nama={x.label} awal={k === 0} akhir={k === e.isi.length - 1} onGeser={(d) => ubah((s) => s.map((y) => (y.jenis === "grup" && y.kode === e.kode ? { ...y, isi: tukar(y.isi, k, k + d) } : y)))} />,
                (p) => ubahItem(e.kode, x.kode, p), !e.aktif))}
              {!e.isi.length && <p className="mm-kosong muted">Belum ada submenu. Menu kosong tidak tampil di navigasi.</p>}
            </section>
          );
        })}
      </div>

      {berubah && (
        <div className="ts-simpan">
          <span className={"ts-pesan" + (salah ? " bad" : "")} role="status">{salah ?? "Ada perubahan yang belum disimpan"}</span>
          <button type="button" className="btn ghost" disabled={sibuk} onClick={() => { setSusunan(data.susunan); setPesan(null); }}>Batalkan</button>
          <button type="button" className="btn primary" disabled={sibuk || !!salah} onClick={() => simpan(susunan)}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
        </div>
      )}
    </>
  );
}
