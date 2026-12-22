"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Ikon from "@/components/Ikon";
import KotakCari from "@/components/KotakCari";
import ValidasiBar, { DialogAlasan, type StatusHasil } from "./ValidasiBar";
import { STATUS_VALIDASI } from "@/components/PenyelesaianPic";

const rp = (v: any) => "Rp" + Math.round(Number(v) || 0).toLocaleString("id-ID");
const rpRingkas = (v: any) => { const x = Number(v) || 0; return x >= 1e9 ? `Rp${(x / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M` : x >= 1e6 ? `Rp${(x / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : rp(x); };
const PER = 50;

/** Tab "Hasil insentif": hitung ulang, rekap per PIC, rincian per kontrak, ekspor. */
export default function HasilPanel({ periode, periodeLabel }: { periode: string; periodeLabel: string }) {
  const [data, setData] = useState<{ rekap: any[]; rinci: any[]; dihitungPada: string | null; status: StatusHasil; sayaNik: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const [tampil, setTampil] = useState<"pic" | "kontrak">("pic");
  const [cari, setCari] = useState("");
  const [status, setStatus] = useState<"berhak" | "tidak" | "menunggu" | "cek_ulang" | "valid" | "ditolak" | "">("berhak");
  const [buka, setBuka] = useState<string | null>(null);
  const [hal, setHal] = useState(0);
  const [tolak, setTolak] = useState<any | null>(null);

  async function muat() {
    const r = await fetch(`/api/admin/penyelesaian/hitung?periode=${periode}`, { cache: "no-store" });
    if (r.ok) setData(await r.json());
  }
  useEffect(() => { setData(null); muat(); }, [periode]); // eslint-disable-line react-hooks/exhaustive-deps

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

  async function kirim(isi: Record<string, unknown>) {
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch("/api/admin/penyelesaian/validasi", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode, ...isi }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" }); return false; }
      setData(j);
      if (j.hasil) setPesan({
        t: `${j.hasil.diubah} kontrak disimpan.${j.hasil.dihitung ? " Insentif dihitung ulang karena jumlah progresif berubah." : ""}${j.hasil.dilewati ? ` ${j.hasil.dilewati} kontrak dilewati karena nominalnya sudah berubah.` : ""}`,
        nada: j.hasil.dilewati ? "warn" : "good",
      });
      return true;
    } catch { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); return false; }
    finally { setSibuk(false); }
  }
  const putuskan = (keputusan: "valid" | "tolak" | "batal", daftar: any[], alasan?: string) =>
    kirim({ aksi: "putuskan", keputusan, alasan, kontrak: daftar.map((x) => ({ agreement_no: x.agreement_no, nominal: Number(x.insentif_akhir) })) });
  const terbuka = data?.status.status === "estimasi";
  const perlu = (x: any) => x.validasi === "menunggu" || x.validasi === "cek_ulang";

  const ringkas = useMemo(() => {
    const r = data?.rinci ?? [];
    const ok = r.filter((x) => x.berhak && Number(x.insentif_akhir) > 0);
    const alasan = new Map<string, number>();
    for (const x of r.filter((x) => !x.berhak)) for (const a of String(x.alasan ?? "").split("; ")) {
      if (!a || a.startsWith("catatan")) continue;
      const k = a.replace(/"[^"]*"/, "…").replace(/dipakai \d+ karyawan/, "dipakai >1 karyawan");
      alasan.set(k, (alasan.get(k) ?? 0) + 1);
    }
    return {
      total: ok.reduce((a, x) => a + Number(x.insentif_akhir), 0), berhak: ok.length, kontrak: r.length,
      tarik: ok.filter((x) => x.kategori === "tarik").length, lunas: ok.filter((x) => x.kategori === "lunas").length,
      alasan: [...alasan.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [data]);

  const k = cari.trim().toLowerCase();
  const rekap = (data?.rekap ?? []).filter((r) => !k || `${r.nik} ${r.nama} ${r.cabang ?? ""} ${r.jabatan ?? ""}`.toLowerCase().includes(k));
  const rinci = (data?.rinci ?? []).filter((r) =>
    (!status || (status === "berhak" ? r.berhak : status === "tidak" ? !r.berhak : r.validasi === status)) &&
    (!k || `${r.agreement_no} ${r.nik ?? ""} ${r.nama_karyawan ?? ""} ${r.nama_collector ?? ""} ${r.alasan ?? ""}`.toLowerCase().includes(k)));
  const totalHal = Math.max(1, Math.ceil(rinci.length / PER));
  const perNik = useMemo(() => { const m = new Map<string, any[]>(); for (const r of data?.rinci ?? []) if (r.nik && r.berhak) { if (!m.has(r.nik)) m.set(r.nik, []); m.get(r.nik)!.push(r); } return m; }, [data]);

  const rincian = (r: any) => (
    <>
      <td><b className="num">{r.agreement_no}</b><small className="pn-sub">{r.produk} · OVD {r.ovd_awal ?? "—"} · Angke {r.angke_awal ?? "—"}</small></td>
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
            <small className="pn-sub">pita {r.band} (progresif {r.jml_progresif} kontrak {r.kendaraan})</small>
          </>
        ) : <span className="pn-alasan">{r.alasan}</span>}
      </td>
      <td className="r num"><b>{r.berhak ? rp(r.insentif_akhir) : "—"}</b></td>
      <td className="pv-sel">
        {r.validasi !== "tidak_berhak" && <span className={"pa-status " + STATUS_VALIDASI[r.validasi as keyof typeof STATUS_VALIDASI].nada}
          title={r.validasi_oleh ? `${r.validasi_oleh}${r.alasan_validasi ? ` · ${r.alasan_validasi}` : ""}` : undefined}>{STATUS_VALIDASI[r.validasi as keyof typeof STATUS_VALIDASI].label}</span>}
        {r.validasi === "cek_ulang" && <small className="pn-sub">sebelumnya {rp(r.nominal_validasi)}</small>}
        {terbuka && r.validasi !== "tidak_berhak" && (
          <span className="pv-aksi">
            {perlu(r) ? (
              <><button type="button" className="btn ghost sm" disabled={sibuk} onClick={() => putuskan("valid", [r])}>Valid</button>
                <button type="button" className="btn ghost sm" disabled={sibuk} onClick={() => setTolak(r)}>Tolak</button></>
            ) : <button type="button" className="btn ghost sm" disabled={sibuk} onClick={() => putuskan("batal", [r])}>Batalkan</button>}
          </span>
        )}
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
          <button type="button" className="btn" disabled={sibuk || (!!data && !terbuka)} onClick={hitung}><Ikon nama="refresh" ukuran={14} /> {sibuk ? "Memproses…" : data?.dihitungPada ? "Hitung ulang" : "Hitung sekarang"}</button>
        </div>
      </header>
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}

      {data?.dihitungPada && (
        <>
          <ValidasiBar status={data.status} sayaNik={data.sayaNik} sibuk={sibuk}
                       onPindah={(ke, alasan) => kirim({ aksi: "status", ke, alasan })}
                       onLihat={(v) => { setTampil("kontrak"); setStatus(v); setHal(0); }} />
          <dl className="pn-angka empat">
            <div className="utama"><dt>{data.status.status === "disetujui" || data.status.status === "dibayar" ? "Total insentif" : "Estimasi insentif"}</dt><dd className="num">{rpRingkas(ringkas.total)}</dd></div>
            <div><dt>PIC penerima</dt><dd className="num">{data.rekap.length}</dd></div>
            <div><dt>Kontrak berhak</dt><dd className="num">{ringkas.berhak} / {ringkas.kontrak}</dd></div>
            <div><dt>Tarik · Lunas</dt><dd className="num">{ringkas.tarik} · {ringkas.lunas}</dd></div>
          </dl>
          {ringkas.alasan.length > 0 && (
            <details className="pn-tolak"><summary>Kenapa {ringkas.kontrak - ringkas.berhak} kontrak tidak berhak</summary>
              <ul>{ringkas.alasan.map(([a, n]) => <li key={a}><span>{a}</span><b className="num">{n.toLocaleString("id-ID")}</b></li>)}</ul>
            </details>
          )}

          <div className="ti-alat pn-alat">
            <div className="wz-segmen" role="tablist" aria-label="Tampilan hasil">
              <button type="button" role="tab" aria-selected={tampil === "pic"} className={tampil === "pic" ? "on" : ""} onClick={() => setTampil("pic")}>Per PIC</button>
              <button type="button" role="tab" aria-selected={tampil === "kontrak"} className={tampil === "kontrak" ? "on" : ""} onClick={() => { setTampil("kontrak"); setHal(0); }}>Per kontrak</button>
            </div>
            <KotakCari nilai={cari} onUbah={(v) => { setCari(v); setHal(0); }} placeholder={tampil === "pic" ? "Cari NIK, nama, cabang" : "Cari kontrak, NIK, alasan"} lebar={260} />
            {tampil === "kontrak" && (
              <select value={status} onChange={(e) => { setStatus(e.target.value as any); setHal(0); }} aria-label="Saring status">
                <option value="berhak">Berhak</option><option value="menunggu">Menunggu validasi</option><option value="cek_ulang">Cek ulang</option><option value="valid">Valid</option><option value="ditolak">Ditolak</option><option value="tidak">Tidak berhak</option><option value="">Semua</option>
              </select>
            )}
          </div>

          <div className="pr-scroll pn-scroll">
            {tampil === "pic" ? (
              <table className="pa-tabel pr-tbl">
                <thead><tr><th>PIC</th><th>Jabatan · cabang</th><th className="r">Tarik</th><th className="r">Lunas</th><th className="r">Total insentif</th><th>Validasi</th><th aria-label="Rincian" /></tr></thead>
                <tbody>
                  {rekap.map((r) => (
                    <Fragment key={r.nik}>
                      <tr>
                        <td><b>{r.nama}</b><small className="pn-sub">{r.nik}</small></td>
                        <td>{r.jabatan ?? "—"}<small className="pn-sub">{r.cabang ?? ""}</small></td>
                        <td className="r num">{r.tarik}</td><td className="r num">{r.lunas}</td>
                        <td className="r num"><b>{rp(r.total)}</b></td>
                        <td><span className={"pa-status " + (r.valid === r.kontrak ? "good" : "warn")}>{r.valid} / {r.kontrak} valid</span></td>
                        <td className="r"><button type="button" className="btn ghost sm" aria-expanded={buka === r.nik} onClick={() => setBuka(buka === r.nik ? null : r.nik)}>{buka === r.nik ? "Tutup" : "Rincian"}</button></td>
                      </tr>
                      {buka === r.nik && (
                        <tr className="pn-dalam"><td colSpan={7}>
                          {terbuka && (perNik.get(r.nik) ?? []).some(perlu) && (
                            <div className="pv-massal"><button type="button" className="btn sm" disabled={sibuk} onClick={() => putuskan("valid", (perNik.get(r.nik) ?? []).filter(perlu))}>
                              <Ikon nama="check" ukuran={14} /> Tandai {(perNik.get(r.nik) ?? []).filter(perlu).length} kontrak valid</button></div>
                          )}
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
                <thead><tr><th>Kontrak</th><th>Kategori</th><th>Penerima</th><th className="r">Cash In</th><th className="pr-lebar">Perhitungan</th><th className="r">Insentif</th><th>Validasi</th></tr></thead>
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
      {tolak && <DialogAlasan judul={`Tolak kontrak ${tolak.agreement_no}`} tombol="Tolak kontrak" sibuk={sibuk} onTutup={() => setTolak(null)}
        onKirim={async (a) => { if (await putuskan("tolak", [tolak], a)) setTolak(null); }} />}
    </section>
  );
}
