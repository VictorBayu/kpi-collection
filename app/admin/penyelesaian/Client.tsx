"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulHalaman from "@/components/JudulHalaman";
import HasilPanel from "./HasilPanel";
import PengaturanPanel from "./PengaturanPanel";

type Unggah = { nama_berkas: string; jumlah_baris: number; diunggah_pada: string; oleh: string | null } | null;
type Ringkas = {
  jendela: { dari: string; sampai: string };
  ral: { unggah: Unggah; baris: number; dalam_jendela: number; kontrak: number; tanpa_tanggal: number; min_tgl: string | null; max_tgl: string | null };
  biaya: { unggah: Unggah; baris: number; terpakai: number; kontrak: number; nominal: string | number; per_status: Record<string, number> };
  litigasi: { unggah: Unggah; baris: number; terpakai: number; kontrak: number; nominal_biaya: string | number; nominal_budget: string | number };
};
type Calon = { nik: string; nama: string; jabatan: string | null; cabang: string | null };
type Nama = {
  namaNorm: string; nama: string; kontrak: number; adaEksternal: boolean; adaInternal: boolean;
  status: "dipetakan" | "cocok" | "eksternal" | "ganda" | "tidak_dikenal" | "eksternal_baru";
  nik: string | null; namaPeta: string | null; calon: Calon[];
};
type DataNama = { nama: Nama[]; ringkas: { total: number; beres: number; perlu: number } };

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tgl = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s.length <= 10 ? s + "T00:00:00" : s);
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
};
const waktu = (s: string) => { const d = new Date(s); return `${tgl(s)}, ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`; };
const rp = (v: string | number) => {
  const x = Number(v) || 0;
  if (Math.abs(x) >= 1e9) return `Rp${(x / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`;
  if (Math.abs(x) >= 1e6) return `Rp${(x / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
  return "Rp" + Math.round(x).toLocaleString("id-ID");
};
const tglPendek = (s: string | null | undefined) => { if (!s) return "—"; const d = new Date(s + "T00:00:00"); return `${d.getDate()} ${BULAN[d.getMonth()]}`; };
const n = (v: number | undefined) => (v ?? 0).toLocaleString("id-ID");

const STATUS: Record<Nama["status"], { label: string; nada: string }> = {
  cocok: { label: "Cocok otomatis", nada: "good" },
  dipetakan: { label: "Dipetakan", nada: "good" },
  eksternal: { label: "Collector eksternal", nada: "netral" },
  ganda: { label: "Nama ganda", nada: "warn" },
  tidak_dikenal: { label: "Tidak dikenal", nada: "bad" },
  eksternal_baru: { label: "Eksternal belum terdaftar", nada: "warn" },
};

/* ------------------------------------------------------------------ */
function KartuData({ jenis, judul, aturan, ikon, unggah, angka, sibuk, onUnggah }: {
  jenis: string; judul: string; aturan: React.ReactNode; ikon: string; unggah: Unggah;
  angka: { label: string; nilai: string; utama?: boolean }[]; sibuk: boolean; onUnggah: (f: File) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <article className={"card pn-kartu" + (unggah ? "" : " kosong")}>
      <header className="pn-kartu-kepala">
        <span className="pn-ikon"><Ikon nama={ikon} ukuran={18} /></span>
        <div>
          <h3>{judul}</h3>
          <p className="pn-aturan">{aturan}</p>
        </div>
      </header>
      {unggah ? (
        <>
          <dl className="pn-angka">
            {angka.map((a) => (<div key={a.label} className={a.utama ? "utama" : undefined}><dt>{a.label}</dt><dd className="num">{a.nilai}</dd></div>))}
          </dl>
          <p className="pn-berkas"><Ikon nama="file" ukuran={13} /> <span title={unggah.nama_berkas}>{unggah.nama_berkas}</span>
            <small>{waktu(unggah.diunggah_pada)}{unggah.oleh ? ` · ${unggah.oleh}` : ""}</small></p>
        </>
      ) : (
        <div className="pn-kosong"><Ikon nama="upload" ukuran={22} /><span>Belum ada data untuk periode ini</span></div>
      )}
      <input ref={ref} type="file" accept=".xlsx,.xls" hidden aria-label={`Pilih berkas ${judul}`}
             onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onUnggah(f); }} />
      <button type="button" className={"btn " + (unggah ? "ghost" : "")} disabled={sibuk} onClick={() => ref.current?.click()} data-jenis={jenis}>
        <Ikon nama="upload" ukuran={14} /> {sibuk ? "Mengunggah…" : unggah ? "Ganti berkas" : "Unggah Excel"}
      </button>
    </article>
  );
}

/* Pilih karyawan: kandidat (nama ganda) atau cari NIK/nama. */
function PilihKaryawan({ calon, onPilih, sibuk }: { calon: Calon[]; onPilih: (nik: string) => void; sibuk: boolean }) {
  const [cari, setCari] = useState("");
  const [hasil, setHasil] = useState<Calon[]>([]);
  useEffect(() => {
    if (cari.trim().length < 2) { setHasil([]); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/admin/penyelesaian/peta?cari=${encodeURIComponent(cari.trim())}`);
      if (r.ok) setHasil((await r.json()).pengguna);
    }, 300);
    return () => clearTimeout(t);
  }, [cari]);
  const daftar = cari.trim().length >= 2 ? hasil : calon;
  return (
    <div className="pn-pilih">
      <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder={calon.length ? "Pilih di bawah atau cari NIK/nama" : "Cari NIK atau nama karyawan"} aria-label="Cari karyawan" />
      {daftar.length > 0 && (
        <ul>
          {daftar.map((c) => (
            <li key={c.nik}><button type="button" disabled={sibuk} onClick={() => onPilih(c.nik)}>
              <b>{c.nama}</b><span>{c.nik}{c.jabatan ? ` · ${c.jabatan}` : ""}{c.cabang ? ` · ${c.cabang}` : ""}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Client({ periodeAwal, periodeOpsi }: { periodeAwal: string; periodeOpsi: { nilai: string; label: string }[] }) {
  const [periode, setPeriode] = useState(periodeAwal);
  const [tab, setTab] = useState<"data" | "hasil" | "atur">("data");
  const [ringkas, setRingkas] = useState<Ringkas | null>(null);
  const [nama, setNama] = useState<DataNama | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<{ t: string; nada: "good" | "bad" | "warn" } | null>(null);
  const [saring, setSaring] = useState<"perlu" | "semua">("perlu");
  const [buka, setBuka] = useState<string | null>(null);
  const [eksternal, setEksternal] = useState<{ nama: string }[]>([]);
  const [tempel, setTempel] = useState("");
  const refEks = useRef<HTMLInputElement>(null);

  const muat = useCallback(async (p = periode) => {
    const [a, b] = await Promise.all([
      fetch(`/api/admin/penyelesaian?periode=${p}`, { cache: "no-store" }),
      fetch(`/api/admin/penyelesaian/eksternal`, { cache: "no-store" }),
    ]);
    const ja = await a.json(); const jb = await b.json();
    if (a.ok) { setRingkas(ja.ringkas); setNama(ja.nama); } else setPesan({ t: ja.error ?? "Gagal memuat", nada: "bad" });
    if (b.ok) setEksternal(jb.eksternal);
  }, [periode]);
  useEffect(() => { muat(periode); }, [periode]); // eslint-disable-line react-hooks/exhaustive-deps

  const periodeLabel = periodeOpsi.find((x) => x.nilai === periode)?.label.replace(" · berjalan", "") ?? periode;

  async function unggah(jenis: string, f: File) {
    const sudah = (ringkas as any)?.[jenis]?.unggah;
    if (sudah && !confirm(`Ganti data ${jenis.toUpperCase()} ${periodeLabel} (${sudah.nama_berkas}) dengan berkas ${f.name}?`)) return;
    setSibuk(jenis); setPesan(null);
    try {
      const fd = new FormData(); fd.set("jenis", jenis); fd.set("periode", periode); fd.set("file", f);
      const r = await fetch("/api/admin/penyelesaian", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPesan({ t: j.error ?? `Gagal (HTTP ${r.status})`, nada: "bad" }); return; }
      setRingkas(j.ringkas); setNama(j.nama);
      const perlu = jenis === "ral" ? j.nama?.ringkas?.perlu ?? 0 : 0;
      setPesan({
        t: `${n(j.baris)} baris ${jenis.toUpperCase()} tersimpan untuk ${periodeLabel}.` +
           (j.dilewati ? ` ${n(j.dilewati)} baris dilewati karena Agreement No kosong.` : "") +
           (perlu ? ` ${perlu} nama collector perlu dipetakan — lihat di bawah.` : ""),
        nada: perlu || j.dilewati ? "warn" : "good",
      });
      if (perlu) setSaring("perlu");
    } finally { setSibuk(null); }
  }

  async function petakan(namaAsli: string, nik: string) {
    setSibuk("peta:" + namaAsli);
    const r = await fetch("/api/admin/penyelesaian/peta", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nama: namaAsli, nik }) });
    const j = await r.json().catch(() => ({}));
    setSibuk(null);
    if (!r.ok) { setPesan({ t: j.error ?? "Gagal memetakan", nada: "bad" }); return; }
    setBuka(null); await muat();
  }
  async function hapusPeta(namaAsli: string) {
    setSibuk("peta:" + namaAsli);
    await fetch(`/api/admin/penyelesaian/peta?nama=${encodeURIComponent(namaAsli)}`, { method: "DELETE" });
    setSibuk(null); await muat();
  }
  async function tambahEksternal(daftar: string[] | File) {
    setSibuk("eks");
    const r = daftar instanceof File
      ? await fetch("/api/admin/penyelesaian/eksternal", { method: "POST", body: (() => { const fd = new FormData(); fd.set("file", daftar); return fd; })() })
      : await fetch("/api/admin/penyelesaian/eksternal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nama: daftar }) });
    const j = await r.json().catch(() => ({}));
    setSibuk(null);
    if (!r.ok) { setPesan({ t: j.error ?? "Gagal menambah", nada: "bad" }); return; }
    setTempel(""); setPesan({ t: `${j.ditambah} nama collector eksternal ditambahkan.`, nada: "good" }); await muat();
  }
  async function hapusEksternal(nm: string) {
    if (!confirm(`Hapus “${nm}” dari daftar collector eksternal?`)) return;
    await fetch(`/api/admin/penyelesaian/eksternal?nama=${encodeURIComponent(nm)}`, { method: "DELETE" });
    await muat();
  }

  const daftarNama = useMemo(() => (nama?.nama ?? []).filter((x) =>
    saring === "semua" || ["ganda", "tidak_dikenal", "eksternal_baru"].includes(x.status)), [nama, saring]);
  const kontrakPerlu = useMemo(() => (nama?.nama ?? []).filter((x) => ["ganda", "tidak_dikenal", "eksternal_baru"].includes(x.status))
    .reduce((a, x) => a + x.kontrak, 0), [nama]);
  const r = ringkas;

  return (
    <>
      <JudulHalaman
        judul="Data Penyelesaian"
        meta={<span className="muted">Bahan insentif penyelesaian Tarik & Lunas. Unggah tiga data per periode — sistem menyaring sesuai ketentuan dan menggabungkannya lewat Agreement No.</span>}
        aksi={
          <label className="ti-periode"><span className="sr-only">Periode</span>
            <select value={periode} onChange={(e) => { setRingkas(null); setNama(null); setPeriode(e.target.value); }}>
              {periodeOpsi.map((p) => <option key={p.nilai} value={p.nilai}>{p.label}</option>)}
            </select>
          </label>
        }
      />

      <div className="wz-segmen pn-tab" role="tablist" aria-label="Bagian">
        {([["data", "Data & nama collector"], ["hasil", "Hasil insentif"], ["atur", "Tarif & pengaturan"]] as const).map(([v, l]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} className={tab === v ? "on" : ""} onClick={() => setTab(v)}>{l}</button>
        ))}
      </div>

      {tab === "hasil" && <HasilPanel periode={periode} periodeLabel={periodeLabel} />}
      {tab === "atur" && <PengaturanPanel />}

      {tab === "data" && <>
      {pesan && <div className={`alert ${pesan.nada === "warn" ? "warn" : pesan.nada} mb`} role="status">{pesan.t}</div>}

      <div className="pn-grid">
        <KartuData jenis="ral" judul="RAL" ikon="file" sibuk={sibuk === "ral"} unggah={r?.ral.unggah ?? null}
          aturan={<>Start Date <b>{tgl(r?.jendela.dari)}</b> – <b>{tgl(r?.jendela.sampai)}</b><br /><span className="muted">17 hari sebelum awal bulan s.d. akhir bulan · RAL terbaru per kontrak</span></>}
          angka={[
            { label: "Masuk jendela", nilai: `${n(r?.ral.dalam_jendela)} / ${n(r?.ral.baris)}`, utama: true },
            { label: "Kontrak", nilai: n(r?.ral.kontrak) },
            { label: "Rentang di berkas", nilai: r?.ral.min_tgl ? `${tglPendek(r.ral.min_tgl)} – ${tglPendek(r.ral.max_tgl)}` : "—" },
          ]}
          onUnggah={(f) => unggah("ral", f)} />
        <KartuData jenis="biaya" judul="Biaya" ikon="wallet" sibuk={sibuk === "biaya"} unggah={r?.biaya.unggah ?? null}
          aturan={<>Status <b>Finish</b> dan <b>Submit</b><br /><span className="muted">Status lain disimpan, tidak dihitung</span></>}
          angka={[
            { label: "Terpakai", nilai: `${n(r?.biaya.terpakai)} / ${n(r?.biaya.baris)}`, utama: true },
            { label: "Kontrak", nilai: n(r?.biaya.kontrak) },
            { label: "Nominal", nilai: rp(r?.biaya.nominal ?? 0) },
          ]}
          onUnggah={(f) => unggah("biaya", f)} />
        <KartuData jenis="litigasi" judul="Litigasi" ikon="shield" sibuk={sibuk === "litigasi"} unggah={r?.litigasi.unggah ?? null}
          aturan={<>Tipe <b>Biaya</b> dan <b>Budget</b><br /><span className="muted">Dua angka terpisah per kontrak</span></>}
          angka={[
            { label: "Terpakai", nilai: `${n(r?.litigasi.terpakai)} / ${n(r?.litigasi.baris)}`, utama: true },
            { label: "Biaya", nilai: rp(r?.litigasi.nominal_biaya ?? 0) },
            { label: "Budget", nilai: rp(r?.litigasi.nominal_budget ?? 0) },
          ]}
          onUnggah={(f) => unggah("litigasi", f)} />
      </div>

      {r?.biaya.unggah && Object.keys(r.biaya.per_status ?? {}).length > 0 && (
        <p className="pn-catatan">Status di berkas Biaya: {Object.entries(r.biaya.per_status).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
      )}

      {/* ---------- Pencocokan nama collector ---------- */}
      <section className="card mt pn-nama">
        <header className="pn-nama-kepala">
          <div>
            <h3>Nama collector di RAL</h3>
            <p className="muted">Penerima insentif ditentukan dari collector di RAL. Nama dicocokkan ke Pengguna & Akses; pemetaan manual diingat untuk periode berikutnya.</p>
          </div>
          <div className="wz-segmen" role="radiogroup" aria-label="Saring nama">
            <button type="button" role="radio" aria-checked={saring === "perlu"} className={saring === "perlu" ? "on" : ""} onClick={() => setSaring("perlu")}>Perlu tindakan{nama ? ` (${nama.ringkas.perlu})` : ""}</button>
            <button type="button" role="radio" aria-checked={saring === "semua"} className={saring === "semua" ? "on" : ""} onClick={() => setSaring("semua")}>Semua{nama ? ` (${nama.ringkas.total})` : ""}</button>
          </div>
        </header>

        {!r?.ral.unggah ? (
          <p className="pn-kosong-teks">Unggah data RAL periode ini untuk memeriksa nama collector.</p>
        ) : nama && nama.ringkas.perlu > 0 ? (
          <div className="pn-notif warn" role="alert"><Ikon nama="alert" ukuran={16} />
            <span><b>{nama.ringkas.perlu} nama collector</b> ({n(kontrakPerlu)} kontrak) belum bisa dipastikan siapa karyawannya. Kontrak mereka tidak akan dibayarkan sampai nama dipetakan atau ditandai eksternal.</span></div>
        ) : nama ? (
          <div className="pn-notif good"><Ikon nama="check" ukuran={16} /><span>Semua {nama.ringkas.total} nama collector sudah dikenali.</span></div>
        ) : null}

        {r?.ral.unggah && (
          <div className="pr-scroll pn-scroll">
            <table className="pa-tabel pr-tbl">
              <thead><tr><th>Nama di RAL</th><th className="r">Kontrak</th><th>Tipe RAL</th><th>Status</th><th className="pr-lebar">Karyawan</th><th aria-label="Aksi" /></tr></thead>
              <tbody>
                {daftarNama.map((x) => {
                  const st = STATUS[x.status];
                  const sedang = sibuk === "peta:" + x.nama;
                  return (
                    <tr key={x.namaNorm}>
                      <td><b>{x.nama}</b></td>
                      <td className="r num">{n(x.kontrak)}</td>
                      <td>{x.adaInternal && x.adaEksternal ? "Internal & Eksternal" : x.adaEksternal ? "Eksternal" : "Internal"}</td>
                      <td><span className={`pa-status ${st.nada}`}>{st.label}</span></td>
                      <td className="pr-lebar">
                        {x.status === "cocok" || x.status === "dipetakan" ? (
                          <span>{x.status === "dipetakan" ? x.namaPeta : x.calon[0]?.nama} <span className="muted">· {x.nik}{x.status === "cocok" && x.calon[0]?.jabatan ? ` · ${x.calon[0].jabatan}` : ""}</span></span>
                        ) : x.status === "eksternal" ? <span className="muted">Tidak menerima insentif</span>
                          : buka === x.namaNorm ? <PilihKaryawan calon={x.calon} sibuk={sedang} onPilih={(nik) => petakan(x.nama, nik)} />
                          : x.status === "ganda" ? <span className="muted">{x.calon.length} karyawan bernama sama</span>
                          : <span className="muted">—</span>}
                      </td>
                      <td className="r pn-aksi">
                        {x.status === "dipetakan" && <button type="button" className="btn ghost sm" disabled={sedang} onClick={() => hapusPeta(x.nama)}>Hapus pemetaan</button>}
                        {["ganda", "tidak_dikenal", "eksternal_baru", "cocok"].includes(x.status) && (
                          <button type="button" className="btn ghost sm" onClick={() => setBuka(buka === x.namaNorm ? null : x.namaNorm)}>
                            {buka === x.namaNorm ? "Tutup" : x.status === "cocok" ? "Ganti" : "Petakan"}
                          </button>
                        )}
                        {["tidak_dikenal", "eksternal_baru"].includes(x.status) && (
                          <button type="button" className="btn ghost sm" disabled={sibuk === "eks"} onClick={() => tambahEksternal([x.nama])}>Tandai eksternal</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!daftarNama.length && <tr><td colSpan={6} className="empty">{saring === "perlu" ? "Tidak ada nama yang perlu ditindaklanjuti." : "Belum ada nama collector."}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ---------- Collector eksternal ---------- */}
      <section className="card mt pn-eks">
        <header className="pn-nama-kepala">
          <div>
            <h3>Daftar collector eksternal <span className="muted">· {eksternal.length} nama</span></h3>
            <p className="muted">Nama PT/profcoll. Bila satu kontrak punya RAL internal lalu RAL eksternal, karyawan di RAL internal yang diperhitungkan.</p>
          </div>
          <div className="pn-eks-aksi">
            <input ref={refEks} type="file" accept=".xlsx,.xls" hidden aria-label="Pilih berkas daftar collector eksternal"
                   onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) tambahEksternal(f); }} />
            <button type="button" className="btn ghost" disabled={sibuk === "eks"} onClick={() => refEks.current?.click()}><Ikon nama="upload" ukuran={14} /> Unggah daftar</button>
          </div>
        </header>
        <div className="pn-tempel">
          <textarea rows={2} value={tempel} onChange={(e) => setTempel(e.target.value)} placeholder="Tempel nama PT, satu per baris" aria-label="Tambah nama collector eksternal" />
          <button type="button" className="btn" disabled={!tempel.trim() || sibuk === "eks"} onClick={() => tambahEksternal(tempel.split(/\r?\n/))}>Tambahkan</button>
        </div>
        {eksternal.length > 0 && (
          <ul className="pn-chip">
            {eksternal.map((e) => (
              <li key={e.nama}>{e.nama}<button type="button" aria-label={`Hapus ${e.nama}`} onClick={() => hapusEksternal(e.nama)}><Ikon nama="trash" ukuran={12} /></button></li>
            ))}
          </ul>
        )}
      </section>
      </>}
    </>
  );
}
