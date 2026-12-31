"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Pilih from "@/components/Pilih";
import Ikon from "@/components/Ikon";
import {
  daftarTanggal, hariIniJakarta, KUNCI_RPK, NAMA_TIPE, penghitung, periksaRumus, tampilSel, tampilTanggal, TIPE_UNTUK,
  type KolomLoc, type KolomRpk, type Sel, type TipeRpk,
} from "@/lib/rpk";
import IsiPilihan, { dariGrup, keGrup } from "./IsiPilihan";
import { FUNGSI, kolomDipakai, urai } from "@/lib/rpk-rumus";

export type LetakRpk = { id: number; nama: string; tampil: boolean; wajib: boolean };
export type Draf = Omit<KolomRpk, "urutan" | "tampil" | "wajib"> & { baru: boolean; rpk: LetakRpk[] };
export type Contoh = Record<string, Sel>;

const JUDUL = { loc: "Kolom dari LOC", isian: "Kolom isian cabang", rumus: "Kolom rumus" } as const;

/** Formulir satu kolom: dari LOC, isian cabang, atau rumus. */
export default function FormKolom({ awal, kolom, loc, contoh, terisi, onSimpan, onHapus, onTutup }: {
  awal: Draf; kolom: KolomRpk[]; loc: KolomLoc[]; contoh: Contoh[]; terisi: number;
  onSimpan: (d: Draf) => Promise<string | null>; onHapus: (d: Draf) => Promise<string | null>; onTutup: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState<Draf>(awal);
  const [pilihan, setPilihan] = useState({ grup: keGrup(awal.opsi), berlabel: !!awal.opsi.label });
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [yakin, setYakin] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  const ubah = (x: Partial<Draf>) => { setD((s) => ({ ...s, ...x })); setGalat(null); };

  async function jalankan(f: () => Promise<string | null>) {
    setSibuk(true);
    const g = await f();
    setSibuk(false);
    if (g) { setGalat(g); setYakin(false); }
  }
  const simpan = () => jalankan(() => onSimpan({ ...d, opsi: d.tipe === "pilihan" ? dariGrup(pilihan.grup, pilihan.berlabel) : d.opsi }));
  const hariIni = hariIniJakarta();
  const tanggal = d.tipe === "daftar_tanggal" ? daftarTanggal(d.opsi, hariIni) : [];
  const belum = loc.filter((k) => !kolom.some((x) => x.kode === k.kolom));

  return (
    <dialog ref={ref} className={"rpk-dialog" + (d.asal === "rumus" ? " lebar" : d.tipe === "pilihan" ? " gulir" : "")} onClose={onTutup} aria-labelledby="rpk-dj">
      <form onSubmit={(e) => { e.preventDefault(); simpan(); }}>
        <header><h2 id="rpk-dj">{d.baru ? JUDUL[d.asal] : awal.label}</h2><button type="button" className="pa-tutup" onClick={onTutup} aria-label="Tutup">×</button></header>
        <div className="rpk-form">
          {d.asal === "loc" && d.baru && (
            <div className="field"><span>Kolom LOC</span>
              <Pilih opsi={belum.map((k) => ({ nilai: k.kolom, label: k.label, ket: k.kolom }))} nilai={d.kode} placeholder="Pilih kolom" cari
                     onPilih={(v) => { const k = loc.find((x) => x.kolom === v)!; ubah({ kode: v, label: k.label, tipe: k.jenis }); }} />
            </div>
          )}
          <label className="field"><span>Nama kolom</span><input value={d.label} maxLength={60} required autoFocus={d.asal !== "loc"} onChange={(e) => ubah({ label: e.target.value })} /></label>
          <div className="rpk-dua">
            <div className="field"><span>{d.asal === "isian" ? "Tipe isian" : "Tampil sebagai"}</span>
              <Pilih opsi={TIPE_UNTUK[d.asal].map((t) => ({ nilai: t, label: NAMA_TIPE[t] }))} nilai={d.tipe} onPilih={(v) => ubah({ tipe: v as TipeRpk })} cari={false} />
            </div>
            <label className="field"><span>Lebar (px)</span><input type="number" min={70} max={480} value={d.lebar} onChange={(e) => ubah({ lebar: Number(e.target.value) })} /></label>
          </div>

          {d.tipe === "pilihan" && (
            <IsiPilihan {...pilihan} onUbah={(grup, berlabel) => { setPilihan({ grup, berlabel }); setGalat(null); }} />
          )}
          {d.tipe === "daftar_tanggal" && (
            <>
              <div className="rpk-dua sama">
                <div className="field"><span>Mulai</span><Pilih cari={false} nilai={d.opsi.mulai ?? "awal"} onPilih={(v) => ubah({ opsi: { ...d.opsi, mulai: v as any } })}
                  opsi={[{ nilai: "awal", label: "Tanggal 1 bulan berjalan" }, { nilai: "hari_ini", label: "Hari ini" }]} /></div>
                <div className="field"><span>Sampai</span><Pilih cari={false} nilai={d.opsi.sampai ?? "akhir"} onPilih={(v) => ubah({ opsi: { ...d.opsi, sampai: v as any } })}
                  opsi={[{ nilai: "akhir", label: "Akhir bulan berjalan" }, { nilai: "akhir_depan", label: "Akhir bulan depan" }]} /></div>
              </div>
              <p className="rpk-hasil">{tampilTanggal(tanggal[0])} s.d. {tampilTanggal(tanggal[tanggal.length - 1])} · {tanggal.length} tanggal</p>
            </>
          )}
          {d.asal === "rumus" && <IsianRumus d={d} ubah={(rumus) => ubah({ rumus })} kolom={kolom} loc={loc} contoh={contoh} hariIni={hariIni} />}

          {d.kode !== KUNCI_RPK && (
            <div className="rpk-letak">
              {d.rpk.map((g) => {
                const ganti = (x: Partial<LetakRpk>) => ubah({ rpk: d.rpk.map((y) => y.id === g.id ? { ...y, ...x } : y) });
                return (
                  <div className="rpk-centang" role="group" aria-label={`RPK ${g.nama}`} key={g.id}><b>RPK {g.nama}</b>
                    <label><input type="checkbox" checked={g.tampil} onChange={(e) => ganti({ tampil: e.target.checked })} /> Tampil</label>
                    {d.asal === "isian" && <label><input type="checkbox" checked={g.tampil && g.wajib} disabled={!g.tampil} onChange={(e) => ganti({ wajib: e.target.checked })} /> Wajib diisi</label>}
                  </div>
                );
              })}
            </div>
          )}
          {galat && <div className="alert-box bad" role="alert"><span className="alert-ikon">!</span><span>{galat}</span></div>}
          {yakin && <div className="alert-box warn" role="alert"><span className="alert-ikon">!</span><span>
            {terisi ? `Kolom ini sudah terisi di ${terisi.toLocaleString("id-ID")} kontrak bulan ini dan akan hilang dari lembar cabang.` : `Hapus kolom ${awal.label}?`}</span></div>}
        </div>
        <footer>
          {!d.baru && d.kode !== KUNCI_RPK && (
            <button type="button" className="btn danger kiri" disabled={sibuk} onClick={() => yakin ? jalankan(() => onHapus(awal)) : setYakin(true)}>
              <Ikon nama="trash" ukuran={15} /> {yakin ? "Ya, hapus" : "Hapus"}</button>
          )}
          <button type="button" className="btn ghost" onClick={yakin ? () => setYakin(false) : onTutup}>Batal</button>
          <button type="submit" className="btn" disabled={sibuk || yakin || (d.asal === "loc" && !d.kode)}>{sibuk ? "Memproses…" : "Simpan"}</button>
        </footer>
      </form>
    </dialog>
  );
}

/** Penulis rumus: kolom dan fungsi tinggal diklik, hasilnya langsung dicoba di kontrak nyata. */
function IsianRumus({ d, ubah, kolom, loc, contoh, hariIni }: {
  d: Draf; ubah: (r: string) => void; kolom: KolomRpk[]; loc: KolomLoc[]; contoh: Contoh[]; hariIni: string;
}) {
  const kotak = useRef<HTMLTextAreaElement>(null);
  const [cari, setCari] = useState("");
  const rumus = d.rumus ?? "";
  const pilihan = useMemo(() => {
    const ada = new Set(kolom.map((k) => k.kode));
    return [...kolom.filter((k) => k.kode !== d.kode).map((k) => ({ kode: k.kode, label: k.label })), ...loc.filter((k) => !ada.has(k.kolom)).map((k) => ({ kode: k.kolom, label: k.label }))];
  }, [kolom, loc, d.kode]);
  const kata = cari.trim().toLowerCase();
  const cocok = pilihan.filter((p) => !kata || p.label.toLowerCase().includes(kata) || p.kode.includes(kata));

  const galat = rumus.trim() ? periksaRumus(d.kode || "r_baru", rumus, kolom.filter((k) => k.kode !== d.kode), new Set(loc.map((k) => k.kolom))) : null;
  const hasil = useMemo(() => {
    if (!rumus.trim() || galat) return null;
    const kode = d.kode || "r_baru";
    const hitung = penghitung([...kolom.filter((k) => k.kode !== kode), { ...d, kode, wajib: false, tampil: true, urutan: 0 }], Object.fromEntries(loc.map((k) => [k.kolom, k.jenis])), hariIni);
    const isian = kolom.filter((k) => k.asal === "isian" && kolomDipakai(urai(rumus)).has(k.kode)).map((k) => k.label);
    return { isian, baris: contoh.map((c) => ({ no: String(c[KUNCI_RPK] ?? ""), teks: tampilSel(hitung(kode, (x) => c[x] ?? null), d.tipe) })) };
  }, [rumus, galat, kolom, loc, contoh, d, hariIni]);

  function sisip(teks: string, mundur = 0) {
    const el = kotak.current!;
    const { selectionStart: a, selectionEnd: b } = el;
    ubah(rumus.slice(0, a) + teks + rumus.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + teks.length - mundur, a + teks.length - mundur); });
  }

  return (
    <div className="rpk-rumus">
      <label className="field"><span>Rumus</span>
        <textarea ref={kotak} rows={3} className="num" spellCheck={false} value={rumus} onChange={(e) => ubah(e.target.value)} placeholder={'IF([ovd_days] > 30; "Prioritas"; "Pantau")'} aria-invalid={!!galat} /></label>
      {galat && <p className="rpk-galat" role="status">{galat}</p>}
      <div className="rpk-op">{["+", "-", "*", "/", "&", "=", "<>", ">", ">=", "<", "<=", "( )"].map((o) => <button type="button" key={o} onClick={() => o === "( )" ? sisip("()", 1) : sisip(` ${o} `)}>{o}</button>)}</div>
      <div className="rpk-sumber">
        <div>
          <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari kolom" aria-label="Cari kolom" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
          <div className="rpk-pilihan">{cocok.map((p) => <button type="button" key={p.kode} onClick={() => sisip(`[${p.kode}]`)}><span>{p.label}</span><small className="num">{p.kode}</small></button>)}{!cocok.length && <p>Tidak ada kolom yang cocok</p>}</div>
        </div>
        <div>
          <b>Fungsi</b>
          <div className="rpk-pilihan">{Object.entries(FUNGSI).map(([f, [min, , c]]) => <button type="button" key={f} title={c} onClick={() => sisip(`${f}()`, min ? 1 : 0)}><span className="num">{f}</span><small className="num">{c}</small></button>)}</div>
        </div>
      </div>
      {hasil && (
        <div className="rpk-coba"><b>Hasil di kontrak contoh{hasil.isian.length > 0 && ` (${hasil.isian.join(", ")} masih kosong)`}</b>
          <ul>{hasil.baris.map((b, i) => <li key={i}><span className="num">{b.no}</span><span className={b.teks.startsWith("#") ? "galat" : ""}>{b.teks || "(kosong)"}</span></li>)}</ul></div>
      )}
    </div>
  );
}
