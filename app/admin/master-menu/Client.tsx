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
    <span className="mm-geser" role="group" aria-label={`Urutan ${nama}`}>
      <button type="button" disabled={awal} aria-label={`Naikkan ${nama}`} onClick={() => onGeser(-1)}><Ikon nama="chevronRight" ukuran={13} className="mm-naik" /></button>
      <button type="button" disabled={akhir} aria-label={`Turunkan ${nama}`} onClick={() => onGeser(1)}><Ikon nama="chevronRight" ukuran={13} className="mm-turun" /></button>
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
  const [pilih, setPilih] = useState(() => awal.susunan.find((e) => e.jenis === "grup")?.kode ?? awal.susunan[0].kode);
  const fokus = useRef<string | null>(null);
  const panel = useRef<HTMLElement>(null);

  const berubah = useMemo(() => JSON.stringify(susunan) !== JSON.stringify(data.susunan), [susunan, data]);
  const salah = berubah ? periksaSusunan(susunan) : null;
  const grup = susunan.filter((e) => e.jenis === "grup");
  // Pilihan bisa hilang (dibatalkan, dihapus): jatuh ke entri pertama.
  const letakPilih = Math.max(0, susunan.findIndex((e) => e.kode === pilih));
  const kini = susunan[letakPilih];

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
    // Entri yang sedang dibuka ikut ke tujuannya, supaya tidak hilang dari pandangan.
    if (item.kode === kini.kode) setPilih(tujuan === ATAS ? item.kode : tujuan);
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
    fokus.current = kode; setPilih(kode);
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

  function buka(kode: string) {
    setPilih(kode);
    // Di layar sempit panel rincian ada di bawah daftar.
    if (window.matchMedia("(max-width:860px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  const letak = (x: ItemSusunan, nilai: string) => (
    <select value={nilai} aria-label={`Letak ${x.label}`} onChange={(e) => pindah(x, e.target.value)}>
      <option value={ATAS}>Bilah atas</option>
      {grup.map((g) => <option key={g.kode} value={g.kode}>{g.label || "(tanpa nama)"}</option>)}
    </select>
  );
  const pulihkan = (x: ItemSusunan, asli: string, onUbah: (p: Partial<ItemSusunan>) => void) => x.label !== asli && (
    <button type="button" className="mm-asli" title={`Kembalikan ke nama asli: ${asli}`} onClick={() => onUbah({ label: asli })}><Ikon nama="refresh" ukuran={12} /> {asli}</button>
  );

  return (
    <>
      <JudulHalaman judul="Master Menu"
        meta={data.diubahPada ? <span className="muted">Diubah {data.oleh} · {new Date(data.diubahPada).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</span> : undefined}
        aksi={<button type="button" className="btn ghost" disabled={sibuk || data.versi === 0} onClick={() => { if (confirm("Kembalikan semua nama, letak, dan status menu ke bawaan? Menu buatan sendiri akan dihapus.")) void simpan(null); }}>Kembali ke bawaan</button>} />
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}

      <div className="card mm">
        <section className="mm-kiri" aria-label="Menu di bilah atas">
          <header className="mm-kepala"><h2>Bilah atas</h2>
            <Geser nama={kini.label} awal={letakPilih === 0} akhir={letakPilih === susunan.length - 1} onGeser={(d) => ubah((s) => tukar(s, letakPilih, letakPilih + d))} />
            <button type="button" className="mm-tambah" onClick={tambah}><Ikon nama="plus" ukuran={14} /> Menu</button>
          </header>
          <ul>
            {susunan.map((e) => (
              <li key={e.kode} className={(e.kode === kini.kode ? "pilih" : "") + (e.aktif ? "" : " mati")}>
                <button type="button" className="mm-entri" aria-current={e.kode === kini.kode || undefined} onClick={() => buka(e.kode)}>
                  <Ikon nama={e.jenis === "grup" ? "layers" : PETA_MENU.get(e.kode)!.ikon ?? "file"} ukuran={16} />
                  <span>{e.label || "(tanpa nama)"}</span>
                  {e.jenis === "grup" && <small className="num" aria-label={`${e.isi.length} submenu`}>{e.isi.length}</small>}
                </button>
                <Sakelar on={e.aktif} kunci={e.kode === MENU_WAJIB || (e.jenis === "grup" && e.isi.some((x) => x.kode === MENU_WAJIB))} label={`Aktifkan ${e.label}`} onUbah={(v) => ubahEntri(e.kode, { aktif: v })} />
              </li>
            ))}
          </ul>
        </section>

        <section className="mm-kanan" ref={panel} aria-label={`Rincian ${kini.label}`}>
          <header className="mm-kepala">
            <input id={"mm-" + kini.kode} className="mm-judul" value={kini.label} maxLength={40} aria-label="Nama menu" onChange={(e) => ubahEntri(kini.kode, { label: e.target.value })} />
            {(kini.jenis === "menu" || grupBawaan(kini.kode)) && pulihkan(kini, kini.jenis === "menu" ? PETA_MENU.get(kini.kode)!.label : kini.kode, (p) => ubahEntri(kini.kode, p))}
            {kini.jenis === "menu" && letak(kini, ATAS)}
            {kini.jenis === "grup" && !grupBawaan(kini.kode) && (
              <button type="button" className="btn ghost sm" disabled={kini.isi.length > 0} title={kini.isi.length ? "Pindahkan submenunya dulu" : undefined}
                onClick={() => ubah((s) => s.filter((y) => y.kode !== kini.kode))}><Ikon nama="trash" ukuran={14} /> Hapus</button>)}
          </header>
          {kini.jenis === "menu" ? <p className="mm-kosong muted">Alamat <code>{PETA_MENU.get(kini.kode)!.href}</code></p>
            : kini.isi.length ? (
              <ul className={kini.aktif ? "" : "mati"}>
                {kini.isi.map((x, k) => {
                  const m = PETA_MENU.get(x.kode)!;
                  const set = (p: Partial<ItemSusunan>) => ubahItem(kini.kode, x.kode, p);
                  return (
                    <li key={x.kode} className={x.aktif ? "" : "mati"} title={m.href}>
                      <Geser nama={x.label} awal={k === 0} akhir={k === kini.isi.length - 1} onGeser={(d) => ubah((s) => s.map((y) => (y.jenis === "grup" && y.kode === kini.kode ? { ...y, isi: tukar(y.isi, k, k + d) } : y)))} />
                      <Ikon nama={m.ikon ?? "file"} ukuran={16} />
                      <input value={x.label} maxLength={40} aria-label={`Nama menu ${m.label}`} onChange={(e) => set({ label: e.target.value })} />
                      {pulihkan(x, m.label, set)}
                      {letak(x, kini.kode)}
                      <Sakelar on={x.aktif} kunci={x.kode === MENU_WAJIB} label={`Aktifkan ${x.label}`} onUbah={(v) => set({ aktif: v })} />
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mm-kosong muted">Belum ada submenu. Menu kosong tidak tampil di navigasi.</p>}
        </section>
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
