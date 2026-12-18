"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import { DIAGRAM, UKURAN, TAHAP_CORONG, ukuranDari, type Konfig } from "@/lib/diagram-katalog";

const JENIS_LABEL: Record<string, string> = {
  tetap: "Sumbu tetap", heat: "Heatmap", corong: "Corong", kotak: "Box plot", kuadran: "Kuadran",
};

/** Master tampilan diagram Dashboard: memilih sumbu & ukuran dari katalog, tanpa mengubah kode. */
export default function Client({ awal }: { awal: Record<string, Konfig> }) {
  const [konfig, setKonfig] = useState(awal);
  const [pilih, setPilih] = useState(DIAGRAM.find((d) => d.jenis !== "tetap")?.kode ?? DIAGRAM[0].kode);
  const [draf, setDraf] = useState<Konfig>(() => structuredClone(awal[pilih]));
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: "good" | "bad" } | null>(null);

  const def = DIAGRAM.find((d) => d.kode === pilih)!;
  const grup = useMemo(() => {
    const m = new Map<string, typeof DIAGRAM>();
    for (const d of DIAGRAM) { if (!m.has(d.grup)) m.set(d.grup, []); m.get(d.grup)!.push(d); }
    return [...m.entries()];
  }, []);
  const berubah = JSON.stringify(draf) !== JSON.stringify(konfig[pilih]);

  function buka(kode: string) {
    if (berubah && !confirm("Perubahan belum disimpan. Tinggalkan?")) return;
    setPilih(kode); setDraf(structuredClone(konfig[kode])); setPesan(null);
  }
  const ubah = (p: Partial<Konfig>) => setDraf((d) => ({ ...d, ...p }));
  const ubahK = (p: any) => setDraf((d) => ({ ...d, konfigurasi: { ...d.konfigurasi, ...p } }));

  async function simpan() {
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch("/api/admin/diagram", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ kode: pilih, judul: draf.judul, deskripsi: draf.deskripsi, tampil: draf.tampil, urutan: draf.urutan, konfigurasi: draf.konfigurasi }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" }); return; }
      setKonfig(j.konfig); setDraf(structuredClone(j.konfig[pilih]));
      setPesan({ t: "Tersimpan. Dashboard memakai pengaturan ini saat dimuat ulang.", nada: "good" });
    } finally { setSibuk(false); }
  }
  async function reset() {
    if (!confirm("Kembalikan diagram ini ke pengaturan bawaan?")) return;
    setSibuk(true);
    try {
      const r = await fetch(`/api/admin/diagram?kode=${pilih}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? "Gagal", nada: "bad" }); return; }
      setKonfig(j.konfig); setDraf(structuredClone(j.konfig[pilih]));
      setPesan({ t: "Dikembalikan ke bawaan.", nada: "good" });
    } finally { setSibuk(false); }
  }

  const k = draf.konfigurasi ?? {};
  const PilihUkuran = ({ nilai, onUbah, tambah }: { nilai: string; onUbah: (v: string) => void; tambah?: React.ReactNode }) => (
    <select value={nilai} onChange={(e) => onUbah(e.target.value)}>
      {tambah}
      {UKURAN.map((u) => <option key={u.kode} value={u.kode}>{u.label}</option>)}
    </select>
  );
  const Ket = ({ kode }: { kode: string }) => {
    const u = ukuranDari(kode);
    return u ? <small className="dg-rumus"><Ikon nama="formula" ukuran={12} /> {u.ket}</small> : null;
  };

  return (
    <>
      <JudulHalaman judul="Pengaturan Diagram"
        meta={<span className="muted">Atur sumbu, ukuran, judul dan tampilan diagram Dashboard tanpa mengubah kode. Rumus tiap ukuran tetap dikunci di katalog.</span>}
        aksi={<Link className="btn ghost" href="/admin/analitik"><Ikon nama="dashboard" ukuran={15} /> Lihat Dashboard</Link>} />

      <div className="dg">
        <nav className="card dg-daftar" aria-label="Daftar diagram">
          {grup.map(([g, xs]) => (
            <div key={g} className="dg-grup">
              <span className="dg-grup-label">{g}</span>
              {xs.map((d) => {
                const c = konfig[d.kode];
                return (
                  <button key={d.kode} type="button" className={"dg-item" + (pilih === d.kode ? " on" : "")} onClick={() => buka(d.kode)}>
                    <span className="dg-item-judul">{c.judul}</span>
                    <span className="dg-item-meta">
                      <span className={"dg-chip " + d.jenis}>{JENIS_LABEL[d.jenis]}</span>
                      {!c.tampil && <span className="dg-chip mati">Disembunyikan</span>}
                      {c.diubah && <span className="dg-chip ubah">Diubah</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <section className="card dg-editor">
          <div className="dg-editor-kepala">
            <div>
              <span className="ic-eyebrow">{def.grup} · {JENIS_LABEL[def.jenis]}</span>
              <h2>{draf.judul}</h2>
            </div>
            <label className="dg-sakelar">
              <input type="checkbox" checked={draf.tampil} onChange={(e) => ubah({ tampil: e.target.checked })} />
              <span>{draf.tampil ? "Ditampilkan" : "Disembunyikan"}</span>
            </label>
          </div>

          {pesan && <div className={`alert ${pesan.nada} dg-pesan`}>{pesan.t}</div>}

          <fieldset className="dg-bagian">
            <legend>Teks</legend>
            <label className="dg-isian"><span>Judul</span>
              <input value={draf.judul} maxLength={120} onChange={(e) => ubah({ judul: e.target.value })} placeholder={def.judul} /></label>
            <label className="dg-isian"><span>Deskripsi</span>
              <textarea rows={2} value={draf.deskripsi} maxLength={400} onChange={(e) => ubah({ deskripsi: e.target.value })}
                        placeholder={def.jenis === "tetap" ? "Kosongkan untuk memakai deskripsi bawaan" : def.deskripsi} /></label>
            {def.grup === "Evaluasi collector" && (
              <label className="dg-isian kecil"><span>Urutan</span>
                <input type="number" value={draf.urutan} onChange={(e) => ubah({ urutan: Number(e.target.value) })} /></label>
            )}
          </fieldset>

          {def.jenis === "tetap" && (
            <p className="dg-catatan"><Ikon nama="lock" ukuran={14} /> Sumbu diagram ini ditetapkan oleh rumusnya sendiri. Yang bisa diatur: judul, deskripsi, dan tampil/sembunyi.</p>
          )}

          {def.jenis === "heat" && (
            <fieldset className="dg-bagian">
              <legend>Kolom heatmap</legend>
              <div className="dg-baris">
                <span className="dg-lbl">Baris</span><span className="dg-tetap">Area (nasional) / cabang (bila area dipilih)</span>
              </div>
              <div className="dg-baris">
                <span className="dg-lbl">Kolom</span>
                <div className="wz-segmen" role="radiogroup">
                  {([["indikator", "Indikator KPI"], ["ukuran", "Ukuran dari katalog"]] as const).map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={k.mode === v} className={k.mode === v ? "on" : ""}
                            onClick={() => ubahK({ mode: v })}>{l}</button>
                  ))}
                </div>
              </div>
              {k.mode === "ukuran" ? (
                <div className="dg-centang">
                  {UKURAN.map((u) => {
                    const i = (k.ukuran ?? []).indexOf(u.kode);
                    return (
                      <label key={u.kode} className={i >= 0 ? "on" : ""}>
                        <input type="checkbox" checked={i >= 0} onChange={() => ubahK({
                          ukuran: i >= 0 ? k.ukuran.filter((x: string) => x !== u.kode) : [...(k.ukuran ?? []), u.kode],
                        })} />
                        {i >= 0 && <b className="dg-no">{i + 1}</b>}
                        <span>{u.label}<small>{u.ket}</small></span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="dg-catatan">Kolom = indikator KPI jabatan terpilih, diurutkan dari yang paling banyak dinilai. Warna dibanding ambang KPI 3.</p>
              )}
              <label className="dg-isian kecil"><span>Maksimal kolom</span>
                <input type="number" min={3} max={20} value={k.maksKolom ?? 10} onChange={(e) => ubahK({ maksKolom: Number(e.target.value) })} /></label>
            </fieldset>
          )}

          {def.jenis === "corong" && (
            <fieldset className="dg-bagian">
              <legend>Tahap corong</legend>
              <p className="dg-catatan">Urutan tahap tetap (dari luas ke sempit) agar corong selalu menyempit. Pilih tahap yang ditampilkan.</p>
              <div className="dg-centang">
                {TAHAP_CORONG.map((t, i) => {
                  const on = (k.tahap ?? []).includes(t.kode);
                  return (
                    <label key={t.kode} className={on ? "on" : ""}>
                      <input type="checkbox" checked={on} onChange={() => ubahK({
                        tahap: on ? k.tahap.filter((x: string) => x !== t.kode) : [...(k.tahap ?? []), t.kode],
                      })} />
                      <b className="dg-no">{i + 1}</b><span>{t.label}</span>
                    </label>
                  );
                })}
              </div>
              <p className="dg-catatan">Ubin angka di bawah corong mengikuti kolom diagram <b>Konversi tiap tahap</b>.</p>
            </fieldset>
          )}

          {def.jenis === "kotak" && (
            <fieldset className="dg-bagian">
              <legend>Sumbu</legend>
              <div className="dg-baris"><span className="dg-lbl">Sumbu X</span><span className="dg-tetap">Area / cabang</span></div>
              <div className="dg-baris"><span className="dg-lbl">Sumbu Y</span>
                <div><PilihUkuran nilai={k.ukuran} onUbah={(v) => ubahK({ ukuran: v, ambang: ukuranDari(v)?.ambang ?? null })} /><Ket kode={k.ukuran} /></div></div>
              <div className="dg-baris"><span className="dg-lbl">Garis acuan</span>
                <div className="dg-sejajar">
                  <input type="number" step="any" value={k.ambang ?? ""} placeholder="kosong = tanpa garis"
                         onChange={(e) => ubahK({ ambang: e.target.value === "" ? null : Number(e.target.value) })} />
                  {ukuranDari(k.ukuran)?.satuan === "persen" && <span className="muted">dalam persen, mis. 70</span>}
                </div></div>
            </fieldset>
          )}

          {def.jenis === "kuadran" && (
            <fieldset className="dg-bagian">
              <legend>Sumbu & pembagi</legend>
              {(["x", "y"] as const).map((ax) => {
                const g = ax === "x" ? "garisX" : "garisY";
                const u = ukuranDari(k[ax]);
                return (
                  <div key={ax} className="dg-sumbu">
                    <div className="dg-baris"><span className="dg-lbl">Sumbu {ax.toUpperCase()}</span>
                      <div><PilihUkuran nilai={k[ax]} onUbah={(v) => ubahK({ [ax]: v })} /><Ket kode={k[ax]} /></div></div>
                    <div className="dg-baris"><span className="dg-lbl">Garis pembagi</span>
                      <div className="dg-sejajar">
                        <select value={k[g]?.jenis ?? "median"} onChange={(e) => ubahK({ [g]: { ...k[g], jenis: e.target.value } })}>
                          <option value="median">Median data</option><option value="angka">Angka tetap</option>
                        </select>
                        {k[g]?.jenis === "angka" && (
                          <input type="number" step="any" value={k[g]?.nilai ?? 0} onChange={(e) => ubahK({ [g]: { ...k[g], nilai: Number(e.target.value) } })} />
                        )}
                        {k[g]?.jenis === "angka" && u?.satuan === "persen" && <span className="muted">dalam persen</span>}
                      </div></div>
                  </div>
                );
              })}
              <div className="dg-baris"><span className="dg-lbl">Ukuran gelembung</span>
                <PilihUkuran nilai={k.gelembung} onUbah={(v) => ubahK({ gelembung: v })} tambah={<option value="orang">Jumlah collector</option>} /></div>
              <div className="dg-nama-kuadran">
                {["Kanan atas", "Kanan bawah", "Kiri atas", "Kiri bawah"].map((l, i) => (
                  <label key={l} className="dg-isian"><span>{l}</span>
                    <input value={k.nama?.[i] ?? ""} maxLength={40}
                           onChange={(e) => { const n = [...(k.nama ?? ["", "", "", ""])]; n[i] = e.target.value; ubahK({ nama: n }); }} /></label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="dg-aksi">
            {konfig[pilih].diubah && <button type="button" className="btn ghost" disabled={sibuk} onClick={reset}><Ikon nama="refresh" ukuran={14} /> Kembalikan bawaan</button>}
            <button type="button" className="btn" disabled={sibuk || !berubah} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
          </div>
        </section>
      </div>
    </>
  );
}
