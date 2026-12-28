"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import KotakCari from "@/components/KotakCari";
import { dibayar, kelompokAlasan } from "@/lib/penyelesaian-aturan";
import { STATUS_PERIODE, STATUS_VALIDASI } from "@/components/PenyelesaianRincian";

const rp = (v: any) => "Rp" + Math.round(Number(v) || 0).toLocaleString("id-ID");
const rpRingkas = (v: any) => { const x = Number(v) || 0; return x >= 1e9 ? `Rp${(x / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M` : x >= 1e6 ? `Rp${(x / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : rp(x); };
const PER = 50;

/** Tab "Hasil insentif": hitung ulang, rekap per PIC, rincian per kontrak, ekspor. */
export default function HasilPanel({ periode, periodeLabel }: { periode: string; periodeLabel: string }) {
  const [data, setData] = useState<{ rekap: any[]; rinci: any[]; dihitungPada: string | null } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const [tampil, setTampil] = useState<"pic" | "kontrak">("pic");
  const [cari, setCari] = useState("");
  const [status, setStatus] = useState<"berhak" | "tidak" | "valid" | "ditolak" | "klaim" | "funding" | "sp" | "">("berhak");
  const [pilihAlasan, setPilihAlasan] = useState<string | null>(null);
  const refTabel = useRef<HTMLDivElement>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [hal, setHal] = useState(0);

  async function muat() {
    const r = await fetch(`/api/admin/penyelesaian/hitung?periode=${periode}`, { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }
  useEffect(() => { setData(null); setPilihAlasan(null); setStatus("berhak"); setHal(0); muat(); }, [periode]); // eslint-disable-line react-hooks/exhaustive-deps

  async function hitung() {
    if (data?.dihitungPada && !confirm(`Hitung ulang insentif penyelesaian ${periodeLabel}? Hasil sebelumnya diganti.`)) return;
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch("/api/admin/penyelesaian/hitung", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" }); return; }
      setData(j);
      const h = j.hasil;
      setPesan({ t: `${h.berhak.toLocaleString("id-ID")} dari ${h.kontrak.toLocaleString("id-ID")} kontrak berhak · ${h.pic} PIC · total ${rp(h.total)}.${h.catatan.length ? " " + h.catatan.join(" ") : ""}`, nada: h.catatan.length ? "warn" : "good" });
    } finally { setSibuk(false); }
  }

  const ringkas = useMemo(() => {
    const r = data?.rinci ?? [];
    const ok = r.filter(dibayar);
    const alasan = new Map<string, number>();
    for (const x of r) for (const a of kelompokAlasan(x)) alasan.set(a, (alasan.get(a) ?? 0) + 1);
    return {
      total: ok.reduce((a, x) => a + Number(x.insentif_akhir), 0), berhak: ok.length, kontrak: r.length,
      tarik: ok.filter((x) => x.kategori === "tarik").length, lunas: ok.filter((x) => x.kategori === "lunas").length,
      alasan: [...alasan.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [data]);

  /** Klik alasan menampilkan kontraknya di tabel; klik lagi untuk melepasnya. */
  function saringAlasan(a: string | null) {
    setPilihAlasan(a); setStatus(a ? "tidak" : "berhak"); setHal(0); setCari("");
    if (a) { setTampil("kontrak"); requestAnimationFrame(() => refTabel.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })); }
  }

  const k = cari.trim().toLowerCase();
  const rekap = (data?.rekap ?? []).filter((r) => !k || `${r.nik} ${r.nama} ${r.cabang ?? ""} ${r.jabatan ?? ""}`.toLowerCase().includes(k));
  const rinci = (data?.rinci ?? []).filter((r) =>
    (!pilihAlasan || kelompokAlasan(r).includes(pilihAlasan)) &&
    (!status || (status === "berhak" ? dibayar(r) : status === "tidak" ? !dibayar(r) : status === "klaim" ? r.tgl_klaim : status === "funding" ? r.funding_kontrak : status === "sp" ? r.batas_sp : r.validasi === status)) &&
    (!k || `${r.agreement_no} ${r.nik ?? ""} ${r.nama_karyawan ?? ""} ${r.nama_collector ?? ""} ${r.funding_kontrak ?? ""} ${r.alasan ?? ""}`.toLowerCase().includes(k)));
  const totalHal = Math.max(1, Math.ceil(rinci.length / PER));
  const perNik = useMemo(() => { const m = new Map<string, any[]>(); for (const r of data?.rinci ?? []) if (r.nik && r.berhak) { if (!m.has(r.nik)) m.set(r.nik, []); m.get(r.nik)!.push(r); } return m; }, [data]);

  const rincian = (r: any) => (
    <>
      <td><b className="num">{r.agreement_no}</b><small className="pn-sub">{r.produk} · {r.kategori === "tarik" ? "tarik" : "bayar"} {r.tanggal ? r.tanggal.split("-").reverse().join("/") : "—"} · OVD {r.ovd_awal ?? "—"} · Angke {r.angke_awal ?? "—"}</small></td>
      <td><span className={"pn-kat " + r.kategori}>{r.kategori === "tarik" ? "Tarik" : "Lunas"}</span><small className="pn-sub">{r.tarif_dipakai ?? `Skema ${r.skema}`}</small></td>
      <td>{r.nama_karyawan ?? r.nama_collector ?? "—"}<small className="pn-sub">{r.nik ?? "tanpa NIK"}{r.peran_penerima === "internal_porsi" ? ` · porsi ${Number(r.porsi)}%` : ""}</small></td>
      <td className="r num">{r.kategori === "lunas" && r.cash_in !== null ? rpRingkas(r.cash_in) : "—"}</td>
      <td className="pr-lebar pn-rumus">
        {r.berhak ? (
          <>
            {r.kategori === "lunas" ? `${Number(r.persen)}% × Cash In${r.maks ? `, maks ${rpRingkas(r.maks)}` : ""}` : "Nominal tetap"} = {rp(r.insentif_awal)}
            {r.rasio_khusus !== null && Number(r.rasio_khusus) < 1 && <> · × rasio pelunasan khusus {(Number(r.rasio_khusus) * 100).toFixed(1)}%</>}
            {r.faktor_biaya !== null && <> · × faktor biaya {Number(r.faktor_biaya)}% ({rpRingkas(r.nominal_biaya)})</>}
            {Number(r.tambahan_pd) > 0 && <> · + PD {rpRingkas(r.tambahan_pd)}</>}
            {Number(r.porsi) !== 100 && <> · × porsi {Number(r.porsi)}%</>}
            <small className="pn-sub">pita {r.band} (progresif {r.jml_progresif} kontrak {r.kendaraan})</small>{r.batas_sp && <small className="pn-sub pn-cek">OVD di bawah {r.batas_sp} hari, cek SP percepatan</small>}{String(r.alasan ?? "").includes("cek potong funding") && <small className="pn-sub pn-cek">{String(r.alasan).split("; ").find((x) => x.includes("cek potong funding"))!.replace(/^catatan: c/, "C")}</small>}
          </>
        ) : <>
            <span className="pn-alasan">{r.alasan}</span>
            {r.tgl_klaim && <small className="pn-sub">Tanggal klaim {r.tgl_klaim}</small>}
            {r.funding_kontrak && <small className="pn-sub">Kontrak baru {r.funding_kontrak}, cair {r.funding_tgl}</small>}
          </>}
      </td>
      <td className="r num"><b>{r.berhak ? rp(r.insentif_akhir) : "—"}</b>{r.tahap_ke && Number(r.tahap_nominal) > 0 && <small className="pn-sub">Tahap {r.tahap_ke}: {rp(r.tahap_nominal)}{r.tahap_status !== "estimasi" ? ` · ${STATUS_PERIODE[r.tahap_status as keyof typeof STATUS_PERIODE].label.toLowerCase()}` : ""}</small>}</td>
      <td className="pv-sel">
        {(r.validasi === "valid" || r.validasi === "ditolak") && <span className={"pa-status " + STATUS_VALIDASI[r.validasi as keyof typeof STATUS_VALIDASI].nada}
          title={r.validasi_oleh ? `${r.validasi_oleh}${r.alasan_validasi ? ` · ${r.alasan_validasi}` : ""}` : undefined}>{STATUS_VALIDASI[r.validasi as keyof typeof STATUS_VALIDASI].label}</span>}
      </td>
    </>
  );

  return (
    <section className="card pn-hasil">
      <header className="pn-nama-kepala">
        <div>
          <h3>Insentif penyelesaian {periodeLabel}</h3>
          <p className="muted">{data?.dihitungPada ? `Terakhir dihitung ${new Date(data.dihitungPada).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}. ` : "Belum pernah dihitung."}</p>
        </div>
        <div className="pn-eks-aksi">
          {data?.dihitungPada && <a className="btn ghost" href={`/api/admin/penyelesaian/export?periode=${periode}`}><Ikon nama="download" ukuran={14} /> Ekspor</a>}
          <button type="button" className="btn" disabled={sibuk} onClick={hitung}><Ikon nama="refresh" ukuran={14} /> {sibuk ? "Menghitung…" : data?.dihitungPada ? "Hitung ulang" : "Hitung sekarang"}</button>
        </div>
      </header>
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}

      {data?.dihitungPada && (
        <>
          <dl className="pn-angka empat">
            <div className="utama"><dt>Total insentif</dt><dd className="num">{rpRingkas(ringkas.total)}</dd></div>
            <div><dt>PIC penerima</dt><dd className="num">{data.rekap.length}</dd></div>
            <div><dt>Kontrak berhak</dt><dd className="num">{ringkas.berhak.toLocaleString("id-ID")} / {ringkas.kontrak.toLocaleString("id-ID")}</dd></div>
            <div><dt>Tarik · Lunas</dt><dd className="num">{ringkas.tarik} · {ringkas.lunas}</dd></div>
          </dl>
          {ringkas.alasan.length > 0 && (
            <details className="pn-tolak"><summary>Kenapa {(ringkas.kontrak - ringkas.berhak).toLocaleString("id-ID")} kontrak tidak berhak</summary>
              <ul>{ringkas.alasan.map(([a, n]) => (
                <li key={a}><button type="button" aria-pressed={pilihAlasan === a} onClick={() => saringAlasan(pilihAlasan === a ? null : a)}>
                  <span>{a}</span><b className="num">{n.toLocaleString("id-ID")}</b><i aria-hidden>{pilihAlasan === a ? "✓" : "›"}</i>
                </button></li>))}</ul>
            </details>
          )}

          <div className="ti-alat pn-alat" ref={refTabel}>
            <div className="wz-segmen" role="tablist" aria-label="Tampilan hasil">
              <button type="button" role="tab" aria-selected={tampil === "pic"} className={tampil === "pic" ? "on" : ""} onClick={() => { setTampil("pic"); if (pilihAlasan) saringAlasan(null); }}>Per PIC</button>
              <button type="button" role="tab" aria-selected={tampil === "kontrak"} className={tampil === "kontrak" ? "on" : ""} onClick={() => { setTampil("kontrak"); setHal(0); }}>Per kontrak</button>
            </div>
            <KotakCari nilai={cari} onUbah={(v) => { setCari(v); setHal(0); }} placeholder={tampil === "pic" ? "Cari NIK, nama, cabang" : "Cari kontrak, NIK, alasan"} lebar={260} />
            {tampil === "kontrak" && (
              <select value={status} onChange={(e) => { setStatus(e.target.value as any); setPilihAlasan(null); setHal(0); }} aria-label="Saring status">
                <option value="berhak">Berhak</option><option value="valid">Disetujui HO</option><option value="ditolak">Ditolak HO</option><option value="tidak">Tidak berhak</option><option value="klaim">Kontrak Klaim Asuransi</option><option value="funding">Kontrak Potong Funding</option><option value="sp">Cek SP percepatan</option><option value="">Semua</option>
              </select>
            )}
            {tampil === "kontrak" && pilihAlasan && (
              <span className="pn-saring" role="status"><span>{pilihAlasan}</span> <b className="num">{rinci.length.toLocaleString("id-ID")}</b>
                <button type="button" aria-label={`Lepas saringan ${pilihAlasan}`} onClick={() => saringAlasan(null)}>×</button></span>
            )}
          </div>

          <div className="pr-scroll pn-scroll">
            {tampil === "pic" ? (
              <table className="pa-tabel pr-tbl">
                <thead><tr><th>PIC</th><th>Jabatan · cabang</th><th className="r">Tarik</th><th className="r">Lunas</th><th className="r">Total insentif</th><th>Status</th><th aria-label="Rincian" /></tr></thead>
                <tbody>
                  {rekap.map((r) => (
                    <Fragment key={r.nik}>
                      <tr>
                        <td><b>{r.nama}</b><small className="pn-sub">{r.nik}</small></td>
                        <td>{r.jabatan ?? "—"}<small className="pn-sub">{r.cabang ?? ""}</small></td>
                        <td className="r num">{r.tarik}</td><td className="r num">{r.lunas}</td>
                        <td className="r num"><b>{rp(r.total)}</b></td>
                        <td><span className={"pa-status " + STATUS_PERIODE[r.status as keyof typeof STATUS_PERIODE].nada}>{STATUS_PERIODE[r.status as keyof typeof STATUS_PERIODE].label}</span></td>
                        <td className="r"><button type="button" className="btn ghost sm" aria-expanded={buka === r.nik} onClick={() => setBuka(buka === r.nik ? null : r.nik)}>{buka === r.nik ? "Tutup" : "Rincian"}</button></td>
                      </tr>
                      {buka === r.nik && (
                        <tr className="pn-dalam"><td colSpan={7}>
                          <table className="pa-tabel pr-tbl"><tbody>{(perNik.get(r.nik) ?? []).map((x) => <tr key={x.agreement_no}>{rincian(x)}</tr>)}</tbody></table>
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                  {!rekap.length && <tr><td colSpan={7} className="empty">Tidak ada PIC penerima.</td></tr>}
                </tbody>
              </table>
            ) : (
              <table className="pa-tabel pr-tbl">
                <thead><tr><th>Kontrak</th><th>Kategori</th><th>Penerima</th><th className="r">Cash In</th><th className="pr-lebar">Perhitungan</th><th className="r">Insentif</th><th>Keputusan HO</th></tr></thead>
                <tbody>
                  {rinci.slice(hal * PER, hal * PER + PER).map((r) => <tr key={r.id}>{rincian(r)}</tr>)}
                  {!rinci.length && <tr><td colSpan={7} className="empty">Tidak ada kontrak.</td></tr>}
                </tbody>
              </table>
            )}
          </div>
          {tampil === "kontrak" && rinci.length > PER && (
            <div className="ti-halaman">
              <button type="button" className="btn ghost sm" disabled={hal === 0} onClick={() => setHal(hal - 1)}>Sebelumnya</button>
              <span className="muted">Halaman {hal + 1} dari {totalHal} · {rinci.length.toLocaleString("id-ID")} kontrak</span>
              <button type="button" className="btn ghost sm" disabled={hal + 1 >= totalHal} onClick={() => setHal(hal + 1)}>Berikutnya</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
