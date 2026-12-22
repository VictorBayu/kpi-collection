"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import KotakCari from "@/components/KotakCari";
import DialogAlasan from "@/components/DialogAlasan";
import PenyelesaianPic from "@/components/PenyelesaianPic";
import { STATUS_PERIODE } from "@/components/PenyelesaianRincian";
import { namaTahap, rentangTgl, rp } from "@/lib/format";
import type { PenyelesaianPic as DataPic } from "@/lib/penyelesaian-pic";

type Status = "estimasi" | "diajukan" | "disetujui" | "dibayar";
type Baris = { nik: string; tahap: number; dari: string | null; sampai: string | null; lebih: string; nama: string; jabatan: string | null; cabang: string | null; area: string | null; kontrak: number; total: string;
  status: Status; disetujui_oleh: string | null; disetujui_pada: string | null; dibayar_oleh: string | null; total_diajukan: string | null; diajukan_pada: string | null; alasan_kembali: string | null };
type Riwayat = { aksi: string; alasan: string | null; total: string | null; pada: string; nama: string };
const TAB: [Status, string][] = [["diajukan", "Perlu disetujui"], ["disetujui", "Siap dibayar"], ["dibayar", "Dibayar"], ["estimasi", "Belum diajukan"]];
const kunci = (r: { nik: string; tahap: number }) => `${r.nik}|${r.tahap}`;
const labelTahap = (r: Pick<Baris, "tahap" | "dari" | "sampai">) => namaTahap(r.tahap) + (r.dari && r.sampai ? ` · ${rentangTgl(r.dari, r.sampai)}` : "");
const waktu = (s: string | null) => (s ? new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—");

export default function Client({ periodeAwal, periodeOpsi }: { periodeAwal: string; periodeOpsi: { nilai: string; label: string }[] }) {
  const [periode, setPeriode] = useState(periodeAwal);
  const [daftar, setDaftar] = useState<Baris[] | null>(null);
  const [saya, setSaya] = useState({ nik: "", boleh: false });
  const [tab, setTab] = useState<Status>("diajukan");
  const [cari, setCari] = useState("");
  const [tahap, setTahap] = useState("");
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  const [buka, setBuka] = useState<string | null>(null);
  const [rinci, setRinci] = useState<{ pic: DataPic | null; riwayat: Riwayat[] } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const [alasan, setAlasan] = useState<{ aksi: "kembalikan" | "tolak"; agreement_no?: string } | null>(null);
  const minta = useRef(0);

  useEffect(() => {
    let usang = false;
    setDaftar(null); setBuka(null); setPilih(new Set()); setTahap("");
    fetch(`/api/admin/persetujuan?periode=${periode}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (usang) return;
      if (!r.ok) { setPesan({ t: j.error ?? "Gagal memuat.", nada: "bad" }); setDaftar([]); return; }
      setDaftar(j.daftar); setSaya({ nik: j.sayaNik, boleh: j.bolehPutus });
    }).catch(() => { if (!usang) { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); setDaftar([]); } });
    return () => { usang = true; };
  }, [periode]);

  async function muatRinci(k: string) {
    const [nik, t] = k.split("|");
    const ini = ++minta.current;
    setBuka(k); setRinci(null);
    const r = await fetch(`/api/admin/persetujuan?periode=${periode}&nik=${encodeURIComponent(nik)}&tahap=${t}`, { cache: "no-store" }).catch(() => null);
    if (ini !== minta.current) return;
    if (!r?.ok) { setPesan({ t: "Gagal memuat rincian.", nada: "bad" }); setBuka(null); return; }
    setRinci(await r.json());
  }

  async function kirim(isi: Record<string, unknown>, sukses: string) {
    setSibuk(true); setPesan(null);
    try {
      const r = await fetch("/api/admin/persetujuan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periode, ...isi }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? "Gagal menyimpan.", nada: "bad" }); return false; }
      setDaftar(j.daftar); setPilih(new Set());
      setPesan(j.gagal?.length ? { t: `${j.berhasil} berhasil, ${j.gagal.length} gagal. ${j.gagal[0].pesan}`, nada: "warn" } : { t: sukses, nada: "good" });
      return true;
    } catch { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); return false; } finally { setSibuk(false); }
  }

  const k = cari.trim().toLowerCase();
  const tampil = useMemo(() => (daftar ?? []).filter((r) => r.status === tab && (!tahap || r.tahap === Number(tahap)) && (!k || `${r.nik} ${r.nama} ${r.jabatan ?? ""} ${r.cabang ?? ""} ${r.area ?? ""}`.toLowerCase().includes(k))), [daftar, tab, k, tahap]);
  const tahapAda = [...new Map((daftar ?? []).map((r) => [r.tahap, r])).values()].sort((a, b) => (a.dari ?? "9").localeCompare(b.dari ?? "9"));
  const berTahap = tahapAda.some((r) => r.tahap > 0);
  const jumlah = (s: Status) => (daftar ?? []).filter((r) => r.status === s && (!tahap || r.tahap === Number(tahap)));
  // Akhir bulan yang belum diajukan masih memuat kontrak tahap sebelumnya, jadi tidak dijumlahkan dua kali.
  const nominal = (s: Status) => jumlah(s).filter((r) => s !== "estimasi" || tahap || r.tahap === 0).reduce((a, r) => a + Number(r.total), 0);
  const bisaPilih = saya.boleh && (tab === "diajukan" || tab === "disetujui");
  const layak = tampil.filter((r) => r.nik !== saya.nik && Number(r.total) > 0);
  const terpilih = tampil.filter((r) => pilih.has(kunci(r)));
  const totalPilih = terpilih.reduce((a, r) => a + Number(r.total), 0);
  const aktif = (daftar ?? []).find((r) => kunci(r) === buka);
  const bisaPutus = !!aktif && saya.boleh && aktif.nik !== saya.nik;

  async function proses(aksi: "setujui" | "bayar", rows: Baris[]) {
    const total = rows.reduce((a, r) => a + Number(r.total), 0);
    const siapa = rows.length === 1 ? `${rows[0].nama}${berTahap ? ` ${labelTahap(rows[0])}` : ""}` : `${rows.length} pengajuan`;
    if (!confirm(aksi === "setujui" ? `Setujui insentif ${siapa} sebesar ${rp(total)}?` : `Tandai insentif ${siapa} sebesar ${rp(total)} sudah dibayar? Status ini tidak bisa dikembalikan.`)) return;
    if (await kirim({ aksi, pic: rows.map((r) => ({ nik: r.nik, tahap: r.tahap, total: Number(r.total) })) }, aksi === "setujui" ? `Insentif ${siapa} disetujui.` : `Insentif ${siapa} ditandai dibayar.`)) setBuka(null);
  }

  return (
    <>
      <JudulHalaman judul="Persetujuan Insentif" aksi={
        <label className="ti-periode"><span className="sr-only">Periode</span>
          <select value={periode} onChange={(e) => { setPesan(null); setPeriode(e.target.value); }}>{periodeOpsi.map((p) => <option key={p.nilai} value={p.nilai}>{p.label}</option>)}</select>
        </label>} />
      {pesan && <div className={`alert ${pesan.nada} mb`} role="status">{pesan.t}</div>}

      {buka ? (
        <div className="ps-tumpuk">
          <div className="pj-atas">
            <button type="button" className="rk-balik" onClick={() => { minta.current++; setBuka(null); }}><Ikon nama="chevronRight" ukuran={15} className="rk-balik-ikon" /> Daftar pengajuan</button>
            <div className="pj-siapa"><h2>{aktif?.nama}</h2><p className="muted small">{[aktif?.nik, aktif?.jabatan, aktif?.cabang, aktif && berTahap ? labelTahap(aktif) : null].filter(Boolean).join(" · ")}</p></div>
            {bisaPutus && aktif && (aktif.status === "diajukan" || aktif.status === "disetujui") && (
              <div className="pj-tombol">
                <button type="button" className="btn ghost" disabled={sibuk} onClick={() => setAlasan({ aksi: "kembalikan" })}>Kembalikan</button>
                <button type="button" className="btn primary" disabled={sibuk || !rinci || Number(aktif.total) <= 0} onClick={() => proses(aktif.status === "diajukan" ? "setujui" : "bayar", [aktif])}>
                  {sibuk ? "Memproses…" : aktif.status === "diajukan" ? `Setujui ${rp(Number(aktif.total))}` : "Tandai dibayar"}</button>
              </div>
            )}
          </div>
          {aktif?.total_diajukan && aktif.status !== "estimasi" && Number(aktif.total_diajukan) !== Number(aktif.total) &&
            <div className="alert-box warn"><span className="alert-ikon">!</span><span>PIC mengajukan <b>{rp(Number(aktif.total_diajukan))}</b>, nominal sekarang <b>{rp(Number(aktif.total))}</b>.</span></div>}
          {Number(aktif?.lebih) > 0 && <div className="alert-box warn"><span className="alert-ikon">!</span><span>Ada kelebihan bayar <b>{rp(Number(aktif?.lebih))}</b> dari tahap sebelumnya. Nominal ini tidak dipotong otomatis.</span></div>}
          {!rinci ? <p className="muted" role="status">Memuat rincian…</p> : (
            <>
              <PenyelesaianPic data={rinci.pic} aksiKontrak={bisaPutus && aktif?.status === "diajukan" ? (x) => (
                x.validasi === "ditolak"
                  ? <div className="pj-kontrak"><button type="button" className="btn ghost sm" disabled={sibuk} onClick={async () => { if (await kirim({ aksi: "batal_tolak", nik: aktif!.nik, tahap: aktif!.tahap, agreement_no: x.agreement_no }, "Penolakan dibatalkan.")) void muatRinci(buka); }}>Batalkan penolakan</button></div>
                  : x.berhak && Number(x.bayar) > 0
                    ? <div className="pj-kontrak"><button type="button" className="btn danger sm" disabled={sibuk} onClick={() => setAlasan({ aksi: "tolak", agreement_no: x.agreement_no })}>Tolak kontrak ini</button></div> : null
              ) : undefined} />
              {rinci.riwayat.length > 0 && (
                <details className="pn-tolak"><summary>Riwayat</summary>
                  <ul>{rinci.riwayat.map((x, i) => <li key={i}><span><b>{x.aksi.charAt(0).toUpperCase() + x.aksi.slice(1)}</b>{x.total ? ` ${rp(Number(x.total))}` : ""}{x.alasan ? ` · ${x.alasan}` : ""}</span><span>{x.nama} · {waktu(x.pada)}</span></li>)}</ul>
                </details>)}
            </>
          )}
        </div>
      ) : (
        <section className="card pn-hasil">
          <div className="pj-tab" role="tablist" aria-label="Status pengajuan">
            {TAB.map(([s, l]) => (
              <button key={s} type="button" role="tab" aria-selected={tab === s} className={tab === s ? "on" : ""} onClick={() => { setTab(s); setPilih(new Set()); }}>
                <span>{l}</span><b className="num">{jumlah(s).length}</b><small className="num">{rp(nominal(s))}</small>
              </button>))}
          </div>
          <div className="ti-alat pn-alat">
            <KotakCari nilai={cari} onUbah={(v) => { setCari(v); setPilih(new Set()); }} placeholder="Cari NIK, nama, cabang" lebar={260} />
            {berTahap && <select value={tahap} aria-label="Saring tahap" onChange={(e) => { setTahap(e.target.value); setPilih(new Set()); }}>
              <option value="">Semua tahap</option>{tahapAda.map((r) => <option key={r.tahap} value={r.tahap}>{labelTahap(r)}</option>)}</select>}
            {bisaPilih && terpilih.length > 0 && (
              <button type="button" className="btn primary pj-massal" disabled={sibuk} onClick={() => proses(tab === "diajukan" ? "setujui" : "bayar", terpilih)}>
                {sibuk ? "Memproses…" : `${tab === "diajukan" ? "Setujui" : "Tandai dibayar"} ${terpilih.length} pengajuan · ${rp(totalPilih)}`}</button>)}
          </div>
          <div className="ps-scroll pj-scroll">
            <table className="ps-tabel">
              <thead><tr>
                {bisaPilih && <th><input type="checkbox" aria-label="Pilih semua pengajuan" checked={layak.length > 0 && terpilih.length === layak.length} onChange={(e) => setPilih(new Set(e.target.checked ? layak.map(kunci) : []))} /></th>}
                <th>PIC</th><th>Jabatan · cabang</th>{berTahap && <th>Tahap</th>}<th className="r">Kontrak</th><th className="r">Insentif</th><th>Status</th><th>Diajukan</th>{tab !== "diajukan" && tab !== "estimasi" && <th>{tab === "dibayar" ? "Disetujui · dibayar oleh" : "Disetujui oleh"}</th>}<th aria-label="Rincian" /></tr></thead>
              <tbody>
                {tampil.map((r) => (
                  <tr key={kunci(r)}>
                    {bisaPilih && <td><input type="checkbox" aria-label={`Pilih ${r.nama}`} disabled={r.nik === saya.nik || Number(r.total) <= 0} checked={pilih.has(kunci(r))}
                      onChange={(e) => setPilih((p) => { const b = new Set(p); if (e.target.checked) b.add(kunci(r)); else b.delete(kunci(r)); return b; })} /></td>}
                    <td><b>{r.nama}</b><small className="pn-sub">{r.nik}</small></td>
                    <td>{r.jabatan ?? "—"}<small className="pn-sub">{r.cabang ?? ""}</small></td>
                    {berTahap && <td>{namaTahap(r.tahap)}<small className="pn-sub">{r.dari && r.sampai ? rentangTgl(r.dari, r.sampai) : ""}</small></td>}
                    <td className="r num">{r.kontrak}</td><td className="r num"><b>{rp(Number(r.total))}</b></td>
                    <td><span className={"pa-status " + STATUS_PERIODE[r.status].nada}>{r.status === "estimasi" && r.alasan_kembali ? "Dikembalikan" : STATUS_PERIODE[r.status].label}</span></td>
                    <td className="num">{r.status === "estimasi" ? "—" : waktu(r.diajukan_pada)}</td>
                    {tab !== "diajukan" && tab !== "estimasi" && <td><span className="num">{r.disetujui_oleh ?? "—"}</span><small className="pn-sub">{tab === "dibayar" ? `dibayar oleh ${r.dibayar_oleh ?? "—"}` : waktu(r.disetujui_pada)}</small></td>}
                    <td className="r"><button type="button" className="btn ghost sm" onClick={() => muatRinci(kunci(r))}>Periksa</button></td>
                  </tr>))}
                {!tampil.length && <tr><td colSpan={10} className="empty">{daftar === null ? "Memuat…" : "Tidak ada pengajuan di status ini."}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {alasan && buka && <DialogAlasan judul={alasan.aksi === "tolak" ? `Tolak kontrak ${alasan.agreement_no}` : `Kembalikan pengajuan ${aktif?.nama ?? ""}`}
        tombol={alasan.aksi === "tolak" ? "Tolak kontrak" : "Kembalikan"} sibuk={sibuk} onTutup={() => setAlasan(null)}
        onKirim={async (a) => {
          if (await kirim({ aksi: alasan.aksi, nik: aktif!.nik, tahap: aktif!.tahap, agreement_no: alasan.agreement_no, alasan: a }, alasan.aksi === "tolak" ? "Kontrak ditolak." : "Pengajuan dikembalikan ke PIC.")) {
            setAlasan(null); if (alasan.aksi === "tolak") void muatRinci(buka); else setBuka(null);
          } else setAlasan(null);
        }} />}
    </>
  );
}
