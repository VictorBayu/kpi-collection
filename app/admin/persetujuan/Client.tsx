"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import KotakCari from "@/components/KotakCari";
import { BarisKontrak, type KontrakAjuan } from "@/components/TabelPengajuan";
import DialogAlasan from "@/components/DialogAlasan";
import DialogKeluar, { type Keluar } from "@/components/DialogKeluar";
import PenyelesaianPic from "@/components/PenyelesaianPic";
import { STATUS_PERIODE } from "@/components/PenyelesaianRincian";
import { namaTahap, perluSpPercepatan, rentangTgl, rp } from "@/lib/format";
import type { PenyelesaianPic as DataPic } from "@/lib/penyelesaian-pic";

type Status = "estimasi" | "diajukan" | "disetujui" | "dibayar";
type Baris = { nik: string; tahap: number; dari: string | null; sampai: string | null; lebih: string; nama: string; jabatan: string | null; cabang: string | null; area: string | null; kontrak: number; total: string;
  status: Status; disetujui_oleh: string | null; disetujui_pada: string | null; dibayar_oleh: string | null; total_diajukan: string | null; diajukan_pada: string | null; alasan_kembali: string | null };
type Riwayat = { aksi: string; alasan: string | null; total: string | null; pada: string; nama: string };
const TAB: [Status, string][] = [["diajukan", "Perlu disetujui"], ["disetujui", "Siap dibayar"], ["dibayar", "Dibayar"], ["estimasi", "Belum diajukan"]];
const UKURAN = [10, 25, 50];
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
  const [tipe, setTipe] = useState<"" | "tarik" | "lunas">("");
  const [isi, setIsi] = useState<KontrakAjuan[] | null>(null);
  const [hal, setHal] = useState(0);
  const [per, setPer] = useState(10);
  const gulir = useRef<HTMLDivElement>(null);
  const [pilih, setPilih] = useState<Set<string>>(new Set());
  // Kontrak yang dicentang HO untuk disetujui, sebagai "nik|tahap|kontrak". Centang PIC mengikuti ini.
  const [centang, setCentang] = useState<Set<string>>(new Set());
  const [ovd, setOvd] = useState("");
  const [tanya, setTanya] = useState<Baris[] | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [rinci, setRinci] = useState<{ pic: DataPic | null; riwayat: Riwayat[] } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ t: string; nada: string } | null>(null);
  const [alasan, setAlasan] = useState<{ aksi: "kembalikan" | "tolak"; agreement_no?: string } | null>(null);
  const minta = useRef(0);

  useEffect(() => {
    let usang = false;
    setDaftar(null); setBuka(null); setPilih(new Set()); setTahap(""); setHal(0);
    fetch(`/api/admin/persetujuan?periode=${periode}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (usang) return;
      if (!r.ok) { setPesan({ t: j.error ?? "Gagal memuat.", nada: "bad" }); setDaftar([]); return; }
      setDaftar(j.daftar); setSaya({ nik: j.sayaNik, boleh: j.bolehPutus });
    }).catch(() => { if (!usang) { setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); setDaftar([]); } });
    return () => { usang = true; };
  }, [periode]);

  // Kontrak dimuat per status, dan dimuat ulang tiap daftar berubah setelah keputusan.
  useEffect(() => {
    if (!daftar) return;
    let usang = false;
    setIsi(null); setCentang(new Set());
    fetch(`/api/admin/persetujuan?periode=${periode}&kontrak=${tab}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (usang) return;
      if (r.ok) setIsi(j.kontrak); else { setIsi([]); setPesan({ t: j.error ?? "Gagal memuat kontrak.", nada: "bad" }); }
    }).catch(() => { if (!usang) { setIsi([]); setPesan({ t: "Gagal terhubung ke server.", nada: "bad" }); } });
    return () => { usang = true; };
  }, [daftar, tab]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const perAjuan = useMemo(() => { const m = new Map<string, KontrakAjuan[]>(); for (const x of isi ?? []) { const y = kunci(x); if (!m.has(y)) m.set(y, []); m.get(y)!.push(x); } return m; }, [isi]);
  // Pengajuan disetujui utuh, jadi saringan tipe dan pencarian kontrak menyaring pengajuannya, bukan menyembunyikan kontrak di dalamnya.
  const tampil = useMemo(() => (daftar ?? []).filter((r) => r.status === tab && (!tahap || r.tahap === Number(tahap)) 
    && ((!tipe && !ovd) || (perAjuan.get(kunci(r)) ?? []).some((x) => (!tipe || x.kategori === tipe) && (!ovd || perluSpPercepatan(x))))
    && (!k || `${r.nik} ${r.nama} ${r.jabatan ?? ""} ${r.cabang ?? ""} ${r.area ?? ""}`.toLowerCase().includes(k) || (perAjuan.get(kunci(r)) ?? []).some((x) => x.agreement_no.includes(k)))), [daftar, tab, k, tahap, tipe, ovd, perAjuan]);
  const totalHal = Math.max(1, Math.ceil(tampil.length / per)), halIni = Math.min(hal, totalHal - 1);
  const halaman = tampil.slice(halIni * per, halIni * per + per);
  const jumlahKontrak = tampil.reduce((a, r) => a + Number(r.kontrak), 0);
  // Ganti halaman mulai dari baris teratas lagi.
  useEffect(() => { gulir.current?.scrollTo({ top: 0 }); }, [halIni, per]);
  const kosong = !tampil.length;
  const tahapAda = [...new Map((daftar ?? []).map((r) => [r.tahap, r])).values()].sort((a, b) => (a.dari ?? "9").localeCompare(b.dari ?? "9"));
  const berTahap = tahapAda.some((r) => r.tahap > 0);
  const jumlah = (s: Status) => (daftar ?? []).filter((r) => r.status === s && (!tahap || r.tahap === Number(tahap)));
  // Akhir bulan yang belum diajukan masih memuat kontrak tahap sebelumnya, jadi tidak dijumlahkan dua kali.
  const nominal = (s: Status) => jumlah(s).filter((r) => s !== "estimasi" || tahap || r.tahap === 0).reduce((a, r) => a + Number(r.total), 0);
  const bisaPilih = saya.boleh && (tab === "diajukan" || tab === "disetujui");
  const layak = tampil.filter((r) => r.nik !== saya.nik && Number(r.total) > 0);
  const perKontrak = tab === "diajukan";
  const idKontrak = (x: KontrakAjuan) => `${kunci(x)}|${x.agreement_no}`;
  const bisaDisetujui = (r: Baris) => (r.nik === saya.nik ? [] : (perAjuan.get(kunci(r)) ?? []).filter((x) => !x.ditolak && Number(x.bayar) > 0));
  const dicentang = (r: Baris) => (perKontrak ? bisaDisetujui(r).filter((x) => centang.has(idKontrak(x))) : []);
  /** Kontrak yang ditinggalkan pada pengajuan yang sebagian kontraknya sudah dicentang. */
  const dilepas = (r: Baris) => (dicentang(r).length ? bisaDisetujui(r).filter((x) => !centang.has(idKontrak(x))) : []);
  const disetujui = (r: Baris) => Number(r.total) - dilepas(r).reduce((a, x) => a + Number(x.bayar), 0);
  const penuh = (r: Baris) => (perKontrak ? dicentang(r).length > 0 && !dilepas(r).length : pilih.has(kunci(r)));
  const terpilih = tampil.filter((r) => (perKontrak ? dicentang(r).length > 0 : pilih.has(kunci(r))));
  const totalPilih = terpilih.reduce((a, r) => a + disetujui(r), 0);
  const kontrakPilih = terpilih.reduce((a, r) => a + dicentang(r).length, 0);
  function aturPilihan(rows: Baris[], ambil: boolean) {
    const ubah = (daftarKunci: string[]) => (p: Set<string>) => { const b = new Set(p); for (const x of daftarKunci) { if (ambil) b.add(x); else b.delete(x); } return b; };
    if (perKontrak) setCentang(ubah(rows.flatMap((r) => bisaDisetujui(r).map(idKontrak)))); else setPilih(ubah(rows.map(kunci)));
  }
  const aktif = (daftar ?? []).find((r) => kunci(r) === buka);
  const bisaPutus = !!aktif && saya.boleh && aktif.nik !== saya.nik;

  async function setujuiSebagian(rows: Baris[], keluar: Keluar[]) {
    const isian = rows.map((r) => ({ nik: r.nik, tahap: r.tahap, total: Number(r.total), keluar: keluar.filter((x) => x.nik === r.nik && x.tahap === r.tahap) }));
    await kirim({ aksi: "setujui", pic: isian }, `${rows.length} pengajuan disetujui; ${keluar.length} kontrak tidak ikut.`);
    setTanya(null); setBuka(null);
  }

  async function proses(aksi: "setujui" | "bayar", rows: Baris[]) {
    if (aksi === "setujui" && rows.some((r) => dilepas(r).length)) { setTanya(rows); return; }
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
                  {sibuk ? "Memproses…" : aktif.status === "diajukan" ? `Setujui ${rp(disetujui(aktif))}` : "Tandai dibayar"}</button>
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
              <button key={s} type="button" role="tab" aria-selected={tab === s} className={tab === s ? "on" : ""} onClick={() => { if (s === tab) return; setTab(s); setPilih(new Set()); setHal(0); setIsi(null); }}>
                <span>{l}</span><b className="num">{jumlah(s).length}</b><small className="num">{rp(nominal(s))}</small>
              </button>))}
          </div>
          <div className="ti-alat pn-alat">
            <KotakCari nilai={cari} onUbah={(v) => { setCari(v); setPilih(new Set()); setHal(0); }} placeholder="Cari kontrak, NIK, nama, cabang" lebar={280} />
            {berTahap && <select value={tahap} aria-label="Saring tahap" onChange={(e) => { setTahap(e.target.value); setPilih(new Set()); setHal(0); }}>
              <option value="">Semua tahap</option>{tahapAda.map((r) => <option key={r.tahap} value={r.tahap}>{labelTahap(r)}</option>)}</select>}
            <div className="wz-segmen" role="group" aria-label="Saring tipe">
              {([["", "Semua"], ["tarik", "Tarik"], ["lunas", "Lunas"]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={tipe === v} className={tipe === v ? "on" : ""} onClick={() => { setTipe(v); setPilih(new Set()); setHal(0); }}>{l}</button>)}
            </div>
            <select value={ovd} aria-label="Saring overdue" onChange={(e) => { setOvd(e.target.value); setPilih(new Set()); setHal(0); }}>
              <option value="">Semua OVD</option><option value="sp">OVD di bawah 15 hari</option></select>
            {bisaPilih && !kosong && (
              <button type="button" className="btn primary pj-massal" disabled={sibuk || !terpilih.length} onClick={() => proses(perKontrak ? "setujui" : "bayar", terpilih)}>
                {sibuk ? "Memproses…" : (perKontrak ? "Setujui" : "Tandai dibayar") + (terpilih.length ? ` ${perKontrak ? `${kontrakPilih} kontrak` : `${terpilih.length} pengajuan`} · ${rp(totalPilih)}` : "")}</button>)}
          </div>
          {kosong ? <p className="ps-kosong muted">{daftar === null ? "Memuat…" : "Tidak ada pengajuan yang cocok."}</p> : (
            <div className="ps-scroll pj-scroll" ref={gulir} tabIndex={0} role="region" aria-label="Kontrak per pengajuan">
              <table className="ps-tabel pj-tabel">
                <colgroup>{[48, 240, 76, 118, 120, 150, 112, 190, 260, 216].map((w, i) => <col key={i} className={i === 1 ? "pj-col-kontrak" : undefined} style={{ width: w }} />)}</colgroup>
                <thead><tr>
                  <th className="pj-cek">{bisaPilih && <input type="checkbox" aria-label="Pilih semua pengajuan" disabled={sibuk || isi === null} checked={layak.length > 0 && layak.every(penuh)}
                    ref={(el) => { if (el) el.indeterminate = terpilih.length > 0 && !layak.every(penuh); }} onChange={(e) => aturPilihan(layak, e.target.checked)} />}</th>
                  <th className="pj-kontrak-kol">Kontrak</th><th>Tipe</th><th>Tanggal</th><th className="r">Cash In</th><th className="r">Outstanding Principal</th><th className="r">OVD awal</th><th>RAL</th><th>Perhitungan</th><th className="r pj-akhir">Insentif</th></tr></thead>
                {halaman.map((r) => (
                  <tbody key={kunci(r)}>
                    <tr className="pj-grup">
                      <td className="pj-cek">{bisaPilih && <input type="checkbox" aria-label={`Pilih pengajuan ${r.nama}`} disabled={sibuk || isi === null || r.nik === saya.nik || Number(r.total) <= 0} checked={penuh(r)}
                        ref={(el) => { if (el) el.indeterminate = dilepas(r).length > 0; }} onChange={(e) => aturPilihan([r], e.target.checked)} />}</td>
                      <th scope="rowgroup" className="pj-nama">
                        <b>{r.nama}</b><small>{[r.nik, r.jabatan, r.cabang].filter(Boolean).join(" · ")}</small>
                      </th>
                      <td colSpan={7} className="pj-ket">
                        <span>
                          {berTahap && <span className="pj-chip">{labelTahap(r)}</span>}
                          {r.status === "estimasi" && r.alasan_kembali && <span className="pa-status warn">Dikembalikan</span>}
                          {r.status === "diajukan" && <small>Diajukan {waktu(r.diajukan_pada)}</small>}
                          {(r.status === "disetujui" || r.status === "dibayar") && <small>Disetujui {r.disetujui_oleh ?? "—"}, {waktu(r.disetujui_pada)}{r.status === "dibayar" && <> · Dibayar {r.dibayar_oleh ?? "—"}</>}</small>}
                        </span>
                      </td>
                      <td className="r num pj-akhir">
                        <div className="pj-total">
                          <button type="button" className="btn ghost sm" aria-label={`Periksa pengajuan ${r.nama}`} onClick={() => muatRinci(kunci(r))}>Periksa</button>
                          <span><b>{rp(disetujui(r))}</b><small className="pn-sub">{dilepas(r).length ? `${r.kontrak - dilepas(r).length} dari ${r.kontrak} kontrak` : `${r.kontrak} kontrak`}</small></span>
                        </div>
                      </td>
                    </tr>
                    {isi === null ? <tr><td className="pj-cek" /><td colSpan={9} className="muted">Memuat kontrak…</td></tr> : (perAjuan.get(kunci(r)) ?? []).map((x) => {
                      const id = idKontrak(x);
                      return <BarisKontrak key={x.agreement_no} k={x} centang={perKontrak && saya.boleh && r.nik !== saya.nik && !x.ditolak && Number(x.bayar) > 0
                        ? <input type="checkbox" aria-label={`Setujui kontrak ${x.agreement_no}`} disabled={sibuk} checked={centang.has(id)} onChange={(e) => {
                            const ambil = e.target.checked;
                            setCentang((p) => { const b = new Set(p); if (ambil) b.add(id); else b.delete(id); return b; });
                          }} />
                        : undefined} />;
                    })}
                  </tbody>))}
              </table>
            </div>)}
          {!kosong && (
            <nav className="pj-hal" aria-label="Halaman tabel">
              <span className="muted" aria-live="polite">{(halIni * per + 1).toLocaleString("id-ID")}–{(halIni * per + halaman.length).toLocaleString("id-ID")} dari {tampil.length.toLocaleString("id-ID")} pengajuan · {jumlahKontrak.toLocaleString("id-ID")} kontrak</span>
              <label className="muted">Per halaman
                <select value={per} onChange={(e) => { setPer(Number(e.target.value)); setHal(0); }}>{UKURAN.map((u) => <option key={u} value={u}>{u}</option>)}</select>
              </label>
              <div>
                <button type="button" className="btn ghost sm" disabled={halIni === 0} onClick={() => setHal(halIni - 1)}>Sebelumnya</button>
                <span className="num">{halIni + 1} / {totalHal}</span>
                <button type="button" className="btn ghost sm" disabled={halIni + 1 >= totalHal} onClick={() => setHal(halIni + 1)}>Berikutnya</button>
              </div>
            </nav>)}
        </section>
      )}
      {tanya && <DialogKeluar sibuk={sibuk} onTutup={() => setTanya(null)} total={tanya.reduce((a, r) => a + disetujui(r), 0)}
        jumlah={tanya.reduce((a, r) => a + r.kontrak - dilepas(r).length, 0)}
        daftar={tanya.flatMap((r) => dilepas(r).map((x) => ({ nik: r.nik, tahap: r.tahap, nama: r.nama, agreement_no: x.agreement_no, nominal: Number(x.bayar) })))}
        onKirim={(keluar) => void setujuiSebagian(tanya, keluar)} />}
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
