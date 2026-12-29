"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Ikon from "@/components/Ikon";
import { rentangTgl } from "@/lib/format";
import { jendelaRal, lunasMulai } from "@/lib/penyelesaian-aturan";

type Setting = {
  porsi_internal_eksternal: number; pd_ambang: number; pd_tambahan: number;
  reason_tidak_dihitung: string[]; reason_gugur: string[]; litigasi_sebagai_biaya: string;
  ovd_biaya_min: number; status_lunas: string[]; tipe_lunas_khusus: string[]; lunas_otomatis: boolean; lunas_mulai: string; ovd_sp: number;
  ral_hari: number; status_biaya: string[]; tipe_litigasi: string[];
};
type Opsi = { nilai: string; jumlah: number };
type PilihanData = { status: Opsi[]; tipeLunas: Opsi[]; reason: Opsi[]; statusBiaya: Opsi[]; tipeLitigasi: Opsi[] };
type Tarif = { id: number; skema: string; kategori: string; angke: string | null; kendaraan: string; batas_min: number | null; batas_max: number | null; rasio: string | null; persen: number | null; maks: number | null; nominal: number | null; urutan: number };
type Faktor = { id: number; kendaraan: string; biaya_min: number | null; biaya_max: number | null; faktor: number; urutan: number };

const SKEMA: Record<string, { judul: string; ket: string }> = {
  B: { judul: "Overdue 0–30", ket: "Kontrak aktif · tagihan turun 1 dan overdue SA 1–30" },
  C: { judul: "Overdue ≥ 31", ket: "Kontrak aktif · overdue SA 31 ke atas" },
  D: { judul: "WO", ket: "Kontrak write-off · dari data LOC WO" },
};
const RASIO: Record<string, string> = { gt_osp: "> OSP", ge50: "≥ 50% OSP", lt50: "< 50% OSP" };
const fRp = (v: number | null) => (v === null ? "" : Math.round(v).toLocaleString("id-ID"));
const jt = (v: number | null) => (v === null ? "" : `${(v / 1e6).toLocaleString("id-ID")} jt`);
const jmlCtr = (t?: Tarif) => (!t ? "" : t.batas_max === null ? `> ${(t.batas_min ?? 1) - 1}` : t.batas_min === t.batas_max ? `${t.batas_min}` : `${t.batas_min}–${t.batas_max}`);
const recov = (t?: Tarif) => (!t ? "" : t.batas_min === null ? `< ${jt(t.batas_max)}` : `≥ ${jt(t.batas_min)}`);

/** Isian angka: rupiah tampil dengan pemisah ribuan; persen/hari polos. */
function Isian({ v, onUbah, label, jenis = "rp", lebar }: { v: number | null; onUbah: (n: number | null) => void; label: string; jenis?: "rp" | "persen" | "hari" | "angka"; lebar?: number }) {
  const [fokus, setFokus] = useState(false);
  const tampil = v === null ? "" : jenis === "rp" && !fokus ? fRp(v) : String(v).replace(".", ",");
  return (
    <span className={"ts-isian " + jenis} style={lebar ? { width: lebar } : undefined}>
      {jenis === "rp" && <em className="depan">Rp</em>}
      <input inputMode="decimal" aria-label={label} value={tampil} placeholder="—"
        onFocus={() => setFokus(true)} onBlur={() => setFokus(false)}
        onChange={(e) => {
          const t = e.target.value.trim();
          if (t === "") return onUbah(null);
          const x = jenis === "rp" ? Number(t.replace(/[^\d]/g, "")) : Number(t.replace(/\./g, "").replace(",", "."));
          if (Number.isFinite(x)) onUbah(x);
        }} />
      {jenis === "persen" && <em>%</em>}{jenis === "hari" && <em>hari</em>}
    </span>
  );
}

/** Daftar nilai sebagai chip: ditambah dari dropdown berisi nilai yang ada di data, dihapus dengan ×. */
function Chip({ nilai, onUbah, label, nada, opsi, satuan, kecuali = [] }: { nilai: string[]; onUbah: (v: string[]) => void; label: string; nada: "netral" | "good" | "bad"; opsi: Opsi[]; satuan: string; kecuali?: string[] }) {
  const dipakai = new Set([...nilai, ...kecuali].map((x) => x.toUpperCase()));
  const sisa = opsi.filter((o) => !dipakai.has(o.nilai.toUpperCase()));
  return (
    <div className={"ts-chip " + nada}>
      {nilai.map((x) => (
        <span key={x}>{nada !== "netral" && <i aria-hidden>{nada === "good" ? "✓" : <Larangan />}</i>}{x}<button type="button" aria-label={`Hapus ${x} dari ${label}`} onClick={() => onUbah(nilai.filter((y) => y !== x))}>×</button></span>
      ))}
      <select value="" disabled={!sisa.length} aria-label={`Tambah ${label}`} title={sisa.length ? undefined : "Semua nilai di data sudah dipakai"}
        onChange={(e) => { if (e.target.value) onUbah([...nilai, e.target.value]); }}>
        <option value="">Tambah…</option>
        {sisa.map((o) => <option key={o.nilai} value={o.nilai}>{o.nilai} ({o.jumlah.toLocaleString("id-ID")} {satuan})</option>)}
      </select>
    </div>
  );
}

function Baris({ judul, ket, children }: { judul: string; ket?: string; children: React.ReactNode }) {
  return (
    <div className="ts-baris">
      <div className="ts-baris-teks"><b>{judul}</b>{ket && <small>{ket}</small>}</div>
      <div className="ts-baris-kendali">{children}</div>
    </div>
  );
}

/** Satu kelompok = satu akibat bagi kontrak. Tanda, judul, dan warna menyebut akibat yang sama. */
const Larangan = () => <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="8" cy="8" r="6" /><path d="M3.8 3.8l8.4 8.4" /></svg>;
const TANDA = { syarat: "✓", kecuali: <Larangan />, ubah: "±", tanda: "!" } as const;
function Kelompok({ efek, judul, ket, children }: { efek: keyof typeof TANDA; judul: string; ket: string; children: React.ReactNode }) {
  return (
    <section className="card ts-kartu" aria-label={`${judul}: ${ket}`}>
      <header className={"ts-efek " + efek}><i aria-hidden>{TANDA[efek]}</i><div><h3>{judul}</h3><p>{ket}</p></div></header>
      <div className="ts-grup">{children}</div>
    </section>
  );
}

export default function PengaturanPanel({ periode, onTersimpan }: { periode: string; onTersimpan: () => void }) {
  const [asli, setAsli] = useState<{ setting: Setting; tarif: Tarif[]; faktor: Faktor[] } | null>(null);
  const [st, setSt] = useState<Setting | null>(null);
  const [tarif, setTarif] = useState<Tarif[]>([]);
  const [faktor, setFaktor] = useState<Faktor[]>([]);
  const [opsi, setOpsi] = useState<PilihanData>({ status: [], tipeLunas: [], reason: [], statusBiaya: [], tipeLitigasi: [] });
  const [skema, setSkema] = useState("B");
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);

  const terap = (j: any) => { setAsli(j); if (j.opsi) setOpsi(j.opsi); setSt(j.setting); setTarif(j.tarif.map((x: Tarif) => ({ ...x }))); setFaktor(j.faktor.map((x: Faktor) => ({ ...x }))); };
  useEffect(() => { fetch("/api/admin/penyelesaian/pengaturan", { cache: "no-store" }).then((r) => r.json()).then(terap); }, []);

  const tarifUbah = useMemo(() => tarif.filter((t) => { const a = asli?.tarif.find((x) => x.id === t.id); return a && (a.persen !== t.persen || a.maks !== t.maks || a.nominal !== t.nominal); }), [tarif, asli]);
  const faktorUbah = useMemo(() => faktor.filter((f) => { const a = asli?.faktor.find((x) => x.id === f.id); return a && (a.biaya_min !== f.biaya_min || a.biaya_max !== f.biaya_max || a.faktor !== f.faktor); }), [faktor, asli]);
  const stUbah = !!st && !!asli && JSON.stringify(st) !== JSON.stringify(asli.setting);
  const adaUbah = stUbah || tarifUbah.length > 0 || faktorUbah.length > 0;
  const diubah = (id: number) => tarifUbah.some((x) => x.id === id);

  async function simpan() {
    setSibuk(true); setPesan(null);
    const r = await fetch("/api/admin/penyelesaian/pengaturan", { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(stUbah ? { setting: st } : {}), tarif: tarifUbah, faktor: faktorUbah }) });
    const j = await r.json().catch(() => ({}));
    setSibuk(false);
    if (!r.ok) { setPesan({ t: j.error ?? "Gagal menyimpan", nada: "bad" }); return; }
    terap(j); onTersimpan(); setPesan({ t: "Tersimpan. Hitung ulang di tab Hasil insentif agar angka memakai pengaturan baru.", nada: "good" });
  }

  if (!st) return <section className="card ts-kartu"><p className="muted">Memuat pengaturan…</p></section>;
  const set = (p: Partial<Setting>) => setSt({ ...st, ...p });
  const ubahT = (id: number, p: Partial<Tarif>) => setTarif(tarif.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const cari = (kat: string, kend: string, urut: number, angke: string | null = null) =>
    tarif.find((t) => t.skema === skema && t.kategori === kat && t.kendaraan === kend && t.urutan === urut && (angke === null || t.angke === angke));

  // Sel isian satu tarif (kosong bila kombinasinya tidak ada).
  const SelLunas = ({ t }: { t?: Tarif }) => t ? (
    <>
      <td className={"r" + (diubah(t.id) ? " ubah" : "")}><Isian jenis="persen" v={t.persen} label={`Persen ${t.kendaraan}`} lebar={74} onUbah={(n) => ubahT(t.id, { persen: n })} /></td>
      <td className={"r" + (diubah(t.id) ? " ubah" : "")}><Isian v={t.maks} label={`Maksimal ${t.kendaraan}`} lebar={128} onUbah={(n) => ubahT(t.id, { maks: n })} /></td>
    </>
  ) : <><td /><td /></>;
  const SelTarik = ({ t }: { t?: Tarif }) => t ? (
    <td className={"r" + (diubah(t.id) ? " ubah" : "")}><Isian v={t.nominal} label={`Nominal tarik ${t.kendaraan}`} lebar={128} onUbah={(n) => ubahT(t.id, { nominal: n })} /></td>
  ) : <td />;

  const ral = jendelaRal(periode, Math.min(90, Math.max(0, Math.round(st.ral_hari))));
  const mulai = lunasMulai(periode, st);
  const faktorKend = (k: string) => faktor.filter((f) => f.kendaraan === k);

  return (
    <div className="ts">
      {/* ---------- Ketentuan, dikelompokkan menurut akibatnya ---------- */}
      <div className="ts-dua">
        <div className="ts-tumpuk">
          <Kelompok efek="syarat" judul="Syarat" ket="Hanya yang dipilih yang dihitung">
            <Baris judul="Start Date RAL" ket={rentangTgl(ral.dari, ral.sampai)}>
              <span className="ts-sejajar"><Isian jenis="hari" v={st.ral_hari} label="Start Date RAL, hari sebelum tanggal 1" lebar={84} onUbah={(n) => set({ ral_hari: n ?? 0 })} /> sebelum tanggal 1</span>
            </Baris>
            <Baris judul="Tanggal pelunasan mulai" ket={mulai ? rentangTgl(mulai, mulai) : undefined}>
              <span className="ts-tahap kanan">
                <span className="wz-segmen ts-segmen" role="radiogroup" aria-label="Batas awal tanggal pelunasan">
                  {([[true, "Awal bulan"], [false, "Tanggal tetap"]] as const).map(([v, l]) => (
                    <button key={l} type="button" role="radio" aria-checked={st.lunas_otomatis === v} className={st.lunas_otomatis === v ? "on" : ""} onClick={() => set({ lunas_otomatis: v })}>{l}</button>
                  ))}
                </span>
                {!st.lunas_otomatis && <input type="date" aria-label="Tanggal pelunasan mulai" value={st.lunas_mulai} onChange={(e) => set({ lunas_mulai: e.target.value })} />}
              </span>
            </Baris>
            <Baris judul="Status kontrak Lunas">
              <Chip nilai={st.status_lunas} label="status kontrak Lunas" nada="good" opsi={opsi.status} satuan="kontrak" onUbah={(v) => set({ status_lunas: v })} />
            </Baris>
            <Baris judul="Status di berkas Biaya">
              <Chip nilai={st.status_biaya} label="status di berkas Biaya" nada="good" opsi={opsi.statusBiaya} satuan="baris" onUbah={(v) => set({ status_biaya: v })} />
            </Baris>
            <Baris judul="Tipe di berkas Litigasi">
              <Chip nilai={st.tipe_litigasi} label="tipe di berkas Litigasi" nada="good" opsi={opsi.tipeLitigasi} satuan="baris" onUbah={(v) => set({ tipe_litigasi: v })} />
            </Baris>
          </Kelompok>

          <Kelompok efek="kecuali" judul="Pengecualian" ket="Kontraknya tidak dibayar">
            <Baris judul="Ada biaya pihak ketiga">
              <Chip nilai={st.reason_gugur} label="biaya pihak ketiga" nada="bad" opsi={opsi.reason} satuan="biaya" kecuali={st.reason_tidak_dihitung} onUbah={(v) => set({ reason_gugur: v })} />
            </Baris>
            <Baris judul="Klaim asuransi"><span className="ts-tetap">Selalu berlaku</span></Baris>
            <Baris judul="Potong funding"><span className="ts-tetap">Selalu berlaku</span></Baris>
          </Kelompok>
        </div>

        <div className="ts-tumpuk">
          <Kelompok efek="ubah" judul="Penyesuaian nominal" ket="Tetap dibayar, nominalnya berubah">
            <Baris judul="Faktor biaya, mulai OVD" ket="WO selalu kena">
              <Isian jenis="hari" v={st.ovd_biaya_min} label="Faktor biaya mulai OVD" lebar={96} onUbah={(n) => set({ ovd_biaya_min: n ?? 0 })} />
            </Baris>
            <Baris judul="Biaya yang tidak mengurangi">
              <Chip nilai={st.reason_tidak_dihitung} label="biaya yang tidak mengurangi" nada="netral" opsi={opsi.reason} satuan="biaya" kecuali={st.reason_gugur} onUbah={(v) => set({ reason_tidak_dihitung: v })} />
            </Baris>
            <Baris judul="Litigasi yang mengurangi">
              <div className="wz-segmen ts-segmen" role="radiogroup" aria-label="Litigasi yang mengurangi">
                {([["biaya", "Biaya"], ["budget", "Budget"], ["keduanya", "Semua tipe"], ["tidak", "Tidak ada"]] as const).map(([v, l]) => {
                  const mati = (v === "biaya" || v === "budget") && !st.tipe_litigasi.some((t) => t.toLowerCase() === v);
                  return <button key={v} type="button" role="radio" disabled={mati} title={mati ? `Tipe ${l} belum dipilih di Syarat` : undefined} aria-checked={st.litigasi_sebagai_biaya === v} className={st.litigasi_sebagai_biaya === v ? "on" : ""} onClick={() => set({ litigasi_sebagai_biaya: v })}>{l}</button>;
                })}
              </div>
            </Baris>
            <Baris judul="Pelunasan khusus" ket="Dikali Cash In ÷ Outstanding Principal">
              <Chip nilai={st.tipe_lunas_khusus} label="tipe pelunasan khusus" nada="netral" opsi={opsi.tipeLunas} satuan="kontrak" onUbah={(v) => set({ tipe_lunas_khusus: v })} />
            </Baris>
            <Baris judul="Porsi RAL internal" ket="Bila RAL terakhir eksternal">
              <Isian jenis="persen" v={st.porsi_internal_eksternal} label="Porsi RAL internal" lebar={84} onUbah={(n) => set({ porsi_internal_eksternal: n ?? 0 })} />
            </Baris>
            <Baris judul="Tambahan PD">
              <span className="ts-sejajar">≥ <Isian jenis="persen" v={st.pd_ambang} label="Ambang PD" lebar={74} onUbah={(n) => set({ pd_ambang: n ?? 0 })} />
                <Isian v={st.pd_tambahan} label="Tambahan PD" lebar={128} onUbah={(n) => set({ pd_tambahan: n ?? 0 })} /></span>
            </Baris>
          </Kelompok>

          <Kelompok efek="tanda" judul="Penanda" ket="Tetap dibayar, hanya ditandai untuk dicek">
            <Baris judul="SP percepatan, OVD di bawah">
              <Isian jenis="hari" v={st.ovd_sp} label="Batas OVD SP percepatan" lebar={96} onUbah={(n) => set({ ovd_sp: n ?? 0 })} />
            </Baris>
          </Kelompok>
        </div>
      </div>

      {/* ---------- Tarif ---------- */}
      <section className="card ts-kartu mt">
        <header className="ts-kepala">
          <div><h3>Tarif insentif</h3><p>{SKEMA[skema].ket}</p></div>
          <div className="wz-segmen" role="tablist" aria-label="Skema tarif">
            {Object.entries(SKEMA).map(([k, v]) => (
              <button key={k} type="button" role="tab" aria-selected={skema === k} className={skema === k ? "on" : ""} onClick={() => setSkema(k)}>{v.judul}</button>
            ))}
          </div>
        </header>

        <div className="ts-matriks-bungkus">
          {skema !== "D" ? (
            <table className="ts-matriks">
              <thead>
                <tr className="atas"><th rowSpan={2} className="kiri">Jml kontrak</th><th colSpan={3} className="mobil">Mobil</th><th rowSpan={2} className="kiri sela">Jml kontrak</th><th colSpan={3} className="motor">Motor</th></tr>
                <tr><th className="r">Lunas %</th><th className="r">Maksimal</th><th className="r">Tarik</th><th className="r">Lunas %</th><th className="r">Maksimal</th><th className="r">Tarik</th></tr>
              </thead>
              <tbody>
                {(["ge7", "1_6"] as const).map((ak) => (
                  <Fragment key={ak}>
                    <tr className="grup"><td colSpan={8}>Angsuran ke {ak === "ge7" ? "≥ 7" : "1–6"}</td></tr>
                    {[0, 1, 2].map((i) => {
                      const ml = cari("lunas", "mobil", i, ak), mt = cari("tarik", "mobil", i, ak);
                      const ol = cari("lunas", "motor", i, ak), ot = cari("tarik", "motor", i, ak);
                      return (
                        <tr key={i}>
                          <td className="kiri num">{jmlCtr(ml)}</td><SelLunas t={ml} /><SelTarik t={mt} />
                          <td className="kiri num sela">{jmlCtr(ol)}</td><SelLunas t={ol} /><SelTarik t={ot} />
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="ts-matriks">
              <thead>
                <tr className="atas"><th colSpan={3} className="mobil">Mobil</th><th colSpan={3} className="motor sela">Motor</th></tr>
                <tr><th className="kiri">Amount recovery</th><th className="r">Persen</th><th className="r">Maks / nominal</th><th className="kiri sela">Amount recovery</th><th className="r">Persen</th><th className="r">Maks / nominal</th></tr>
              </thead>
              <tbody>
                {([["tarik", "Tarik", 2], ["lunas", "Lunas", 6], ["partial", "Partial payment", 2]] as const).map(([kat, lbl, jml]) => (
                  <Fragment key={kat}>
                    <tr className="grup"><td colSpan={6}>{lbl}{kat === "partial" ? " · batas = OSP sebelum bayar" : ""}</td></tr>
                    {Array.from({ length: jml }, (_, i) => {
                      const m = cari(kat, "mobil", i), o = cari(kat, "motor", i);
                      const sisi = (t?: Tarif, sela = false) => (
                        <>
                          <td className={"kiri num" + (sela ? " sela" : "")}>{recov(t)}{t?.rasio && <small className="ts-rasio">{RASIO[t.rasio]}</small>}</td>
                          {kat === "tarik" ? <><td className="r muted">—</td><SelTarik t={t} /></>
                            : t ? <SelLunas t={t} /> : <><td /><td /></>}
                        </>
                      );
                      return <tr key={i}>{sisi(m)}{sisi(o, true)}</tr>;
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* ---------- Faktor biaya ---------- */}
      <section className="card ts-kartu mt">
        <header className="ts-kepala"><div><h3>Faktor biaya</h3></div></header>
        <div className="ts-dua rapat">
          {(["mobil", "motor"] as const).map((k) => (
            <table key={k} className="ts-matriks kecil">
              <thead><tr className="atas"><th colSpan={3} className={k}>{k === "mobil" ? "Mobil / HET" : "Motor"}</th></tr>
                <tr><th className="r">Biaya lebih dari</th><th className="r">s.d.</th><th className="r">Dibayar</th></tr></thead>
              <tbody>
                {faktorKend(k).map((f) => {
                  const ub = faktorUbah.some((x) => x.id === f.id) ? " ubah" : "";
                  const ubahF = (p: Partial<Faktor>) => setFaktor(faktor.map((x) => (x.id === f.id ? { ...x, ...p } : x)));
                  return (
                    <tr key={f.id}>
                      <td className={"r" + ub}><Isian v={f.biaya_min} label="Biaya dari" lebar={128} onUbah={(n) => ubahF({ biaya_min: n })} /></td>
                      <td className={"r" + ub}><Isian v={f.biaya_max} label="Biaya sampai" lebar={128} onUbah={(n) => ubahF({ biaya_max: n })} /></td>
                      <td className={"r" + ub}><Isian jenis="persen" v={f.faktor} label="Persen dibayar" lebar={74} onUbah={(n) => ubahF({ faktor: n ?? 0 })} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
        </div>
      </section>

      {(adaUbah || pesan) && (
        <div className="ts-simpan" role="region" aria-label="Simpan perubahan" aria-live="polite">
          {pesan && <span className={"ts-pesan " + pesan.nada}><Ikon nama={pesan.nada === "good" ? "check" : "alert"} ukuran={14} /> {pesan.t}</span>}
          {adaUbah && !pesan && <span className="ts-pesan">{[stUbah && "Ketentuan", tarifUbah.length && `${tarifUbah.length} tarif`, faktorUbah.length && `${faktorUbah.length} faktor biaya`].filter(Boolean).join(" · ")} belum disimpan</span>}
          {adaUbah && <button type="button" className="btn ghost" disabled={sibuk} onClick={() => { terap(asli); setPesan(null); }}>Batalkan</button>}
          {adaUbah && <button type="button" className="btn" disabled={sibuk} onClick={simpan}>{sibuk ? "Menyimpan…" : "Simpan perubahan"}</button>}
          {!adaUbah && pesan && <button type="button" className="btn ghost sm" onClick={() => setPesan(null)}>Tutup</button>}
        </div>
      )}
    </div>
  );
}
