"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Ikon from "@/components/Ikon";

type Setting = {
  porsi_internal_eksternal: number; pd_ambang: number; pd_tambahan: number;
  reason_tidak_dihitung: string[]; reason_gugur: string[]; litigasi_sebagai_biaya: string;
  ovd_biaya_min: number; status_lunas: string[]; tipe_lunas_khusus: string[];
};
type Tarif = { id: number; skema: string; kategori: string; angke: string | null; kendaraan: string; batas_min: number | null; batas_max: number | null; rasio: string | null; persen: number | null; maks: number | null; nominal: number | null };
type Faktor = { id: number; kendaraan: string; biaya_min: number | null; biaya_max: number | null; faktor: number };

const SKEMA: Record<string, string> = { B: "B · Kontrak aktif overdue 0–30", C: "C · Kontrak aktif overdue ≥ 31", D: "D · Kontrak WO" };
const RASIO: Record<string, string> = { gt_osp: "> OSP", ge50: "≥ 50% OSP", lt50: "< 50% OSP" };
const jt = (v: number | null) => (v === null ? null : v >= 1e6 ? `${(v / 1e6).toLocaleString("id-ID")} jt` : v.toLocaleString("id-ID"));
const batas = (t: Tarif) => {
  if (t.skema === "D") return t.batas_min === null ? `< ${jt(t.batas_max)}` : `≥ ${jt(t.batas_min)}`;
  return t.batas_max === null ? `> ${(t.batas_min ?? 1) - 1}` : t.batas_min === t.batas_max ? `${t.batas_min}` : `${t.batas_min}–${t.batas_max}`;
};
const Angka = ({ v, onUbah, label, akhiran }: { v: number | null; onUbah: (n: number | null) => void; label: string; akhiran?: string }) => (
  <span className="pn-sel"><input inputMode="decimal" aria-label={label} value={v ?? ""} placeholder="—"
    onChange={(e) => onUbah(e.target.value === "" ? null : Number(e.target.value.replace(/\./g, "").replace(",", ".")))} />{akhiran && <em>{akhiran}</em>}</span>
);

export default function PengaturanPanel() {
  const [asli, setAsli] = useState<{ setting: Setting; tarif: Tarif[]; faktor: Faktor[] } | null>(null);
  const [st, setSt] = useState<Setting | null>(null);
  const [tarif, setTarif] = useState<Tarif[]>([]);
  const [faktor, setFaktor] = useState<Faktor[]>([]);
  const [skema, setSkema] = useState("B");
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);

  const terap = (j: any) => { setAsli(j); setSt(j.setting); setTarif(j.tarif.map((x: Tarif) => ({ ...x }))); setFaktor(j.faktor.map((x: Faktor) => ({ ...x }))); };
  useEffect(() => { fetch("/api/admin/penyelesaian/pengaturan", { cache: "no-store" }).then((r) => r.json()).then(terap); }, []);

  const tarifUbah = useMemo(() => tarif.filter((t) => { const a = asli?.tarif.find((x) => x.id === t.id); return a && (a.persen !== t.persen || a.maks !== t.maks || a.nominal !== t.nominal); }), [tarif, asli]);
  const faktorUbah = useMemo(() => faktor.filter((f) => { const a = asli?.faktor.find((x) => x.id === f.id); return a && (a.biaya_min !== f.biaya_min || a.biaya_max !== f.biaya_max || a.faktor !== f.faktor); }), [faktor, asli]);
  const stUbah = !!st && !!asli && JSON.stringify(st) !== JSON.stringify(asli.setting);
  const adaUbah = stUbah || tarifUbah.length > 0 || faktorUbah.length > 0;

  async function simpan() {
    setSibuk(true); setPesan(null);
    const r = await fetch("/api/admin/penyelesaian/pengaturan", { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(stUbah ? { setting: st } : {}), tarif: tarifUbah, faktor: faktorUbah }) });
    const j = await r.json().catch(() => ({}));
    setSibuk(false);
    if (!r.ok) { setPesan({ t: j.error ?? "Gagal menyimpan", nada: "bad" }); return; }
    terap(j); setPesan({ t: "Tersimpan. Hitung ulang di tab Hasil insentif agar angka memakai pengaturan baru.", nada: "good" });
  }

  if (!st) return <section className="card pn-hasil"><p className="muted">Memuat pengaturan…</p></section>;
  const daftar = (k: keyof Setting) => (st[k] as string[]).join("\n");
  const ubahDaftar = (k: keyof Setting, v: string) => setSt({ ...st, [k]: v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) });
  const baris = tarif.filter((t) => t.skema === skema);
  const kelompok = ["mobil", "motor"].map((kd) => ({ kd, xs: baris.filter((t) => t.kendaraan === kd) }));

  return (
    <>
      <section className="card pn-hasil">
        <header className="pn-nama-kepala"><div><h3>Ketentuan</h3><p className="muted">Berlaku untuk semua periode saat dihitung ulang. Setiap perubahan tercatat di audit.</p></div></header>
        <div className="pn-form">
          <label className="pn-isian"><span>Porsi karyawan di RAL internal bila RAL terakhir eksternal</span>
            <Angka v={st.porsi_internal_eksternal} label="Porsi RAL internal" akhiran="%" onUbah={(n) => setSt({ ...st, porsi_internal_eksternal: n ?? 0 })} />
            <small>Sementara 50% — menunggu konfirmasi management.</small></label>
          <label className="pn-isian"><span>Tambahan Probability of Default (Collection Score)</span>
            <div className="pn-sejajar">≥ <Angka v={st.pd_ambang} label="Ambang PD" akhiran="%" onUbah={(n) => setSt({ ...st, pd_ambang: n ?? 0 })} />
              → + <Angka v={st.pd_tambahan} label="Tambahan PD" onUbah={(n) => setSt({ ...st, pd_tambahan: n ?? 0 })} /></div>
            <small>Skema B dan C, per kontrak.</small></label>
          <label className="pn-isian"><span>Faktor biaya berlaku mulai OVD awal bulan</span>
            <Angka v={st.ovd_biaya_min} label="OVD minimal" akhiran="hari" onUbah={(n) => setSt({ ...st, ovd_biaya_min: n ?? 0 })} />
            <small>121 UP sesuai SE; kontrak WO selalu kena faktor.</small></label>
          <label className="pn-isian"><span>Biaya litigasi yang dihitung sebagai nominal biaya</span>
            <select value={st.litigasi_sebagai_biaya} onChange={(e) => setSt({ ...st, litigasi_sebagai_biaya: e.target.value })}>
              <option value="biaya">Tipe Biaya saja</option><option value="budget">Tipe Budget saja</option><option value="keduanya">Biaya + Budget</option><option value="tidak">Tidak dihitung</option>
            </select></label>
          <label className="pn-isian"><span>Reason biaya yang tetap dibayar (tidak dihitung sebagai biaya)</span>
            <textarea rows={2} value={daftar("reason_tidak_dihitung")} onChange={(e) => ubahDaftar("reason_tidak_dihitung", e.target.value)} />
            <small>Satu per baris. Mis. Mobilisasi.</small></label>
          <label className="pn-isian"><span>Reason biaya pihak ketiga — insentif tidak dibayar (E.2k)</span>
            <textarea rows={3} value={daftar("reason_gugur")} onChange={(e) => ubahDaftar("reason_gugur", e.target.value)} />
            <small>Reason lain (mis. Cashback, Profcoll) dihitung sebagai nominal biaya.</small></label>
          <label className="pn-isian"><span>Status kontrak untuk insentif pelunasan (E.2e)</span>
            <textarea rows={2} value={daftar("status_lunas")} onChange={(e) => ubahDaftar("status_lunas", e.target.value)} /></label>
          <label className="pn-isian"><span>Tipe pelunasan khusus — dipotong rasio Cash In ÷ OSP (E.2j)</span>
            <textarea rows={2} value={daftar("tipe_lunas_khusus")} onChange={(e) => ubahDaftar("tipe_lunas_khusus", e.target.value)} /></label>
        </div>
      </section>

      <section className="card mt pn-hasil">
        <header className="pn-nama-kepala">
          <div><h3>Tarif insentif</h3><p className="muted">Angka dari SE KPI Rev 26. Lunas = persen × nilai pelunasan dengan batas maksimal; Tarik = nominal per unit.</p></div>
          <div className="wz-segmen" role="tablist" aria-label="Skema">
            {Object.keys(SKEMA).map((k) => <button key={k} type="button" role="tab" aria-selected={skema === k} className={skema === k ? "on" : ""} onClick={() => setSkema(k)}>Skema {k}</button>)}
          </div>
        </header>
        <p className="pn-skema">{SKEMA[skema]}</p>
        <div className="pr-scroll">
          <table className="pa-tabel pr-tbl pn-tarif">
            <thead><tr><th>{skema === "D" ? "Amount recovery" : "Jml kontrak"}</th><th>Kategori</th>{skema !== "D" && <th>Angsuran ke</th>}{skema === "D" && <th>Pelunasan</th>}<th className="r">Persen</th><th className="r">Maksimal</th><th className="r">Nominal</th></tr></thead>
            <tbody>
              {kelompok.map(({ kd, xs }) => (
                <Fragment key={kd}>
                  <tr className="pr-grup"><td colSpan={6}>{kd === "mobil" ? "Mobil" : "Motor"}</td></tr>
                  {xs.map((t) => (
                    <tr key={t.id} className={tarifUbah.some((x) => x.id === t.id) ? "pn-ubah" : undefined}>
                      <td className="num">{batas(t)}</td>
                      <td><span className={"pn-kat " + t.kategori}>{t.kategori === "tarik" ? "Tarik" : t.kategori === "lunas" ? "Lunas" : "Partial"}</span></td>
                      {skema !== "D" ? <td>{t.angke === "ge7" ? "≥ 7" : "1–6"}</td> : <td>{t.rasio ? RASIO[t.rasio] : "—"}</td>}
                      <td className="r">{t.kategori !== "tarik" ? <Angka v={t.persen} label="Persen" akhiran="%" onUbah={(n) => setTarif(tarif.map((x) => x.id === t.id ? { ...x, persen: n } : x))} /> : <span className="muted">—</span>}</td>
                      <td className="r">{t.kategori !== "tarik" ? <Angka v={t.maks} label="Maksimal" onUbah={(n) => setTarif(tarif.map((x) => x.id === t.id ? { ...x, maks: n } : x))} /> : <span className="muted">—</span>}</td>
                      <td className="r">{t.kategori === "tarik" ? <Angka v={t.nominal} label="Nominal" onUbah={(n) => setTarif(tarif.map((x) => x.id === t.id ? { ...x, nominal: n } : x))} /> : <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card mt pn-hasil">
        <header className="pn-nama-kepala"><div><h3>Faktor biaya (E.2d)</h3><p className="muted">Kontrak 121 UP & WO yang mengeluarkan biaya selain mobilisasi: insentif dikali faktor ini menurut total biaya.</p></div></header>
        <table className="pa-tabel pr-tbl pn-tarif">
          <thead><tr><th>Kendaraan</th><th className="r">Biaya lebih dari</th><th className="r">s.d.</th><th className="r">Insentif dibayar</th></tr></thead>
          <tbody>
            {faktor.map((f) => (
              <tr key={f.id} className={faktorUbah.some((x) => x.id === f.id) ? "pn-ubah" : undefined}>
                <td>{f.kendaraan === "mobil" ? "Mobil/HET" : "Motor"}</td>
                <td className="r"><Angka v={f.biaya_min} label="Biaya dari" onUbah={(n) => setFaktor(faktor.map((x) => x.id === f.id ? { ...x, biaya_min: n } : x))} /></td>
                <td className="r"><Angka v={f.biaya_max} label="Biaya sampai" onUbah={(n) => setFaktor(faktor.map((x) => x.id === f.id ? { ...x, biaya_max: n } : x))} /></td>
                <td className="r"><Angka v={f.faktor} label="Faktor" akhiran="%" onUbah={(n) => setFaktor(faktor.map((x) => x.id === f.id ? { ...x, faktor: n ?? 0 } : x))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="pn-simpan" aria-live="polite">
        {pesan && <span className={"pn-simpan-pesan " + pesan.nada}>{pesan.t}</span>}
        {adaUbah && <span className="muted">{[stUbah && "ketentuan", tarifUbah.length && `${tarifUbah.length} tarif`, faktorUbah.length && `${faktorUbah.length} faktor`].filter(Boolean).join(", ")} diubah</span>}
        {adaUbah && <button type="button" className="btn ghost" disabled={sibuk} onClick={() => terap(asli)}>Batalkan</button>}
        <button type="button" className="btn" disabled={!adaUbah || sibuk} onClick={simpan}><Ikon nama="check" ukuran={14} /> {sibuk ? "Menyimpan…" : "Simpan perubahan"}</button>
      </div>
    </>
  );
}
