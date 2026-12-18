"use client";

import { Fragment, useEffect, useState } from "react";
import { labelBulan } from "@/lib/laporan-indikator";

type Aturan = {
  id: string; nama: string; jenis: "reward" | "penalty"; persen: number; jabatan_pola: string;
  kondisi: "produk_kurang" | "semua_produk_lolos"; produk: string | null; ambang_kpi: number; min_produk: number;
  berlaku_mulai: string; berlaku_sampai: string | null; aktif: boolean; keterangan: string | null;
  orang: number; total: number;
};
type Baris = { nik: string; nama: string | null; jabatan: string; cabang: string | null; kpi_produk: string | null; nominal_dasar: number; efek: number };
type Form = Partial<Aturan> & { nama: string; jenis: "reward" | "penalty"; persen: number; jabatan_pola: string; kondisi: "produk_kurang" | "semua_produk_lolos" };

const rp = (n: number) => `Rp ${Number(n).toLocaleString("id-ID")}`;
const num = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });

/** Kalimat syarat yang bisa dibaca admin, dibentuk dari kolom aturan. */
export const kalimatSyarat = (a: Pick<Aturan, "kondisi" | "produk" | "ambang_kpi" | "min_produk">) =>
  a.kondisi === "produk_kurang"
    ? `KPI produk ${a.produk} di bawah ${num(a.ambang_kpi)}`
    : `KPI semua produk (minimal ${a.min_produk} produk) ≥ ${num(a.ambang_kpi)}`;

const KOSONG: Form = { nama: "", jenis: "penalty", persen: 10, jabatan_pola: "%MIX", kondisi: "produk_kurang", produk: "R2",
  ambang_kpi: 3, min_produk: 2, berlaku_mulai: "2026-10-01", berlaku_sampai: null, aktif: true, keterangan: "" };

export default function AturanKebijakan() {
  const [aturan, setAturan] = useState<Aturan[]>([]);
  const [periode, setPeriode] = useState("");
  const [pesan, setPesan] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [lihat, setLihat] = useState<Aturan | null>(null);
  const [rinci, setRinci] = useState<Baris[] | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const muat = async () => {
    const r = await fetch("/api/admin/kebijakan/aturan", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { setPesan(j.error ?? "Gagal memuat aturan"); return; }
    setAturan(j.aturan); setPeriode(j.periode);
  };
  useEffect(() => { muat(); }, []);

  useEffect(() => {
    if (!lihat) { setRinci(null); return; }
    setRinci(null);
    fetch(`/api/admin/kebijakan/aturan?detail=${lihat.id}&periode=${periode}`, { cache: "no-store" })
      .then((r) => r.json()).then((j) => setRinci(j.baris ?? []));
  }, [lihat, periode]);

  useEffect(() => {
    if (!form && !lihat) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setForm(null); setLihat(null); } };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [form, lihat]);

  const simpan = async (f: Form) => {
    setSibuk(true); setPesan(null);
    const r = await fetch("/api/admin/kebijakan/aturan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
    const j = await r.json().catch(() => ({}));
    setSibuk(false);
    if (!r.ok) { setPesan(j.error ?? "Gagal menyimpan"); return false; }
    await muat(); return true;
  };
  const hapus = async (a: Aturan) => {
    if (!confirm(`Hapus aturan "${a.nama}"? Perhitungan insentif berikutnya tidak lagi memakainya.`)) return;
    const r = await fetch(`/api/admin/kebijakan/aturan?id=${a.id}`, { method: "DELETE" });
    if (!r.ok) setPesan((await r.json()).error ?? "Gagal menghapus");
    await muat();
  };

  const totalEfek = (jenis: string) => aturan.filter((a) => a.aktif && a.jenis === jenis).reduce((s, a) => s + a.total, 0);

  return (
    <section className="card card-pad mt">
      <div className="ak-kepala">
        <div>
          <h3>Aturan reward &amp; penalty (persen dari nominal dasar)</h3>
          <p className="muted ak-sub">
            Dipakai mesin insentif saat menghitung. Contoh: penalty jabatan MIX. Dampak di bawah dihitung dari hasil hitung terakhir periode {periode ? labelBulan(periode) : "…"}.
          </p>
        </div>
        <button className="btn" onClick={() => setForm({ ...KOSONG })}>+ Aturan</button>
      </div>
      {pesan && <div className="alert bad mt">{pesan}</div>}

      <div className="pr-scroll ak-scroll mt">
        <table className="pa-tabel pr-tbl">
          <thead><tr>
            <th className="pr-pic">Aturan</th><th>Berlaku untuk jabatan</th><th className="pr-lebar">Syarat</th>
            <th className="r">Efek</th><th>Periode berlaku</th><th className="r">Dampak periode ini</th><th>Status</th><th />
          </tr></thead>
          <tbody>
            {aturan.map((a) => (
              <tr key={a.id} className={a.aktif ? undefined : "li-mati"}>
                <td className="pr-pic"><div className="pr-nama">{a.nama}</div>
                  <span className={"li-peran " + a.jenis}>{a.jenis === "reward" ? "Reward" : "Penalty"}</span></td>
                <td><code>{a.jabatan_pola}</code></td>
                <td className="pr-lebar">{kalimatSyarat(a)}</td>
                <td className="r num"><b className={a.jenis === "penalty" ? "pr-bad" : ""}>{a.jenis === "penalty" ? "−" : "+"}{num(a.persen)}%</b>
                  <div className="pr-nik">× nominal dasar</div></td>
                <td className="num">{labelBulan(a.berlaku_mulai)}{a.berlaku_sampai ? ` – ${labelBulan(a.berlaku_sampai)}` : " →"}</td>
                <td className="r num">
                  <button className="pr-angka" onClick={() => setLihat(a)} title="Lihat pembentukannya per PIC">
                    {a.orang} orang · {a.jenis === "penalty" ? "−" : "+"}{rp(a.total)}
                  </button>
                </td>
                <td><span className={"pa-status " + (a.aktif ? "good" : "warn")}>{a.aktif ? "Aktif" : "Nonaktif"}</span></td>
                <td className="r ak-aksi">
                  <button className="btn ghost sm" onClick={() => setLihat(a)}>Rincian</button>
                  <button className="btn ghost sm" onClick={() => setForm({ ...a })}>Ubah</button>
                  <button className="btn ghost sm" onClick={() => hapus(a)}>Hapus</button>
                </td>
              </tr>
            ))}
            {!aturan.length && <tr><td colSpan={8} className="empty">Belum ada aturan</td></tr>}
          </tbody>
        </table>
      </div>
      {aturan.length > 0 && (
        <p className="muted ak-sub mt">
          Total aturan aktif periode ini: reward <b>+{rp(totalEfek("reward"))}</b> · penalty <b>−{rp(totalEfek("penalty"))}</b>.
          Perubahan aturan berlaku pada penghitungan berikutnya (tarikan terjadwal atau Hitung ulang di Data API).
        </p>
      )}

      {lihat && (
        <div className="modal-latar" onMouseDown={(e) => { if (e.target === e.currentTarget) setLihat(null); }}>
          <div className="modal md-detail" role="dialog" aria-modal="true" aria-labelledby="ak-lihat">
            <div className="modal-kepala">
              <div className="modal-judul"><h2 id="ak-lihat">{lihat.nama}</h2>
                <p>Pembentukan periode {labelBulan(periode)}</p></div>
              <button className="pa-tutup" onClick={() => setLihat(null)} aria-label="Tutup">×</button>
            </div>
            <div className="modal-isi">
              <div className="md-ringkas">
                <div><span>Efek</span><b className={lihat.jenis === "penalty" ? "pr-bad" : ""}>{lihat.jenis === "penalty" ? "−" : "+"}{num(lihat.persen)}%</b></div>
                <div><span>Dikenai</span><b>{lihat.orang} orang</b></div>
                <div><span>Total efek</span><b>{lihat.jenis === "penalty" ? "−" : "+"}{rp(lihat.total)}</b></div>
              </div>
              <div className="md-rumus">
                <span>Jika jabatan <code>{lihat.jabatan_pola}</code> dan <b>{kalimatSyarat(lihat)}</b>, maka
                  {lihat.jenis === "penalty" ? " dipotong " : " ditambah "}<b>{num(lihat.persen)}%</b> dari nominal dasar insentif.</span>
              </div>
              <p className="muted md-cat">
                KPI per produk dihitung seperti di mesin insentif: jumlah skor terbobot × 100 ÷ maksimal(100, jumlah bobot yang bernilai), khusus indikator berperan KPI.
                Efek = jumlah nominal dasar semua produk PIC itu × persen.
              </p>
              {rinci === null ? <p className="muted">Memuat…</p> : (
                <div className="pr-scroll md-tabel">
                  <table className="pa-tabel pr-tbl">
                    <thead><tr><th className="pr-pic">PIC</th><th>Jabatan</th><th>KPI per produk</th>
                      <th className="r">Nominal dasar</th><th className="r">Efek</th></tr></thead>
                    <tbody>
                      {rinci.map((b, i) => (
                        <Fragment key={b.nik + i}>
                          <tr>
                            <td className="pr-pic"><div className="pr-nama">{b.nama ?? "—"}</div><div className="pr-nik num">{b.nik} · {b.cabang ?? "—"}</div></td>
                            <td>{b.jabatan}</td><td className="num">{b.kpi_produk ?? "—"}</td>
                            <td className="r num">{rp(Number(b.nominal_dasar))}</td>
                            <td className="r num"><b className={lihat.jenis === "penalty" ? "pr-bad" : ""}>{lihat.jenis === "penalty" ? "−" : "+"}{rp(Number(b.efek))}</b></td>
                          </tr>
                        </Fragment>
                      ))}
                      {!rinci.length && <tr><td colSpan={5} className="empty">Tidak ada PIC yang memenuhi syarat</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="modal-kaki"><button className="btn" onClick={() => setLihat(null)}>Selesai</button></div>
          </div>
        </div>
      )}

      {form && (
        <div className="modal-latar" onMouseDown={(e) => { if (e.target === e.currentTarget && !sibuk) setForm(null); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ak-form" style={{ maxWidth: 640 }}>
            <div className="modal-kepala">
              <div className="modal-judul"><h2 id="ak-form">{form.id ? "Ubah aturan" : "Aturan baru"}</h2></div>
              <button className="pa-tutup" onClick={() => setForm(null)} disabled={sibuk} aria-label="Tutup">×</button>
            </div>
            <div className="modal-isi">
              <div className="ak-form">
                <label className="field ak-lebar"><span>Nama aturan</span>
                  <input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} placeholder="Penalty MIX" /></label>
                <label className="field"><span>Jenis</span>
                  <select value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as any })}>
                    <option value="penalty">Penalty (pemotongan)</option><option value="reward">Reward (tambahan)</option></select></label>
                <label className="field"><span>Persen dari nominal dasar</span>
                  <input type="number" min={0} max={100} step="0.5" value={form.persen} onChange={(e) => setForm({ ...form, persen: Number(e.target.value) })} /></label>
                <label className="field"><span>Pola jabatan</span>
                  <input value={form.jabatan_pola} onChange={(e) => setForm({ ...form, jabatan_pola: e.target.value.toUpperCase() })} placeholder="%MIX" />
                  <small className="faint">% = sembarang teks, mis. %MIX = semua jabatan berakhiran MIX</small></label>
                <label className="field"><span>Syarat</span>
                  <select value={form.kondisi} onChange={(e) => setForm({ ...form, kondisi: e.target.value as any })}>
                    <option value="produk_kurang">KPI satu produk di bawah ambang</option>
                    <option value="semua_produk_lolos">KPI semua produk ≥ ambang</option></select></label>
                {form.kondisi === "produk_kurang" ? (
                  <label className="field"><span>Kode produk</span>
                    <input value={form.produk ?? ""} onChange={(e) => setForm({ ...form, produk: e.target.value.toUpperCase() })} placeholder="R2" /></label>
                ) : (
                  <label className="field"><span>Minimal jumlah produk</span>
                    <input type="number" min={1} value={form.min_produk ?? 2} onChange={(e) => setForm({ ...form, min_produk: Number(e.target.value) })} /></label>
                )}
                <label className="field"><span>Ambang KPI</span>
                  <input type="number" min={0} max={5} step="0.1" value={form.ambang_kpi ?? 3} onChange={(e) => setForm({ ...form, ambang_kpi: Number(e.target.value) })} /></label>
                <label className="field"><span>Berlaku mulai (tgl 1)</span>
                  <input type="date" value={form.berlaku_mulai ?? ""} onChange={(e) => setForm({ ...form, berlaku_mulai: e.target.value })} /></label>
                <label className="field"><span>Berlaku sampai (kosong = seterusnya)</span>
                  <input type="date" value={form.berlaku_sampai ?? ""} onChange={(e) => setForm({ ...form, berlaku_sampai: e.target.value || null })} /></label>
                <label className="field ak-lebar"><span>Keterangan</span>
                  <input value={form.keterangan ?? ""} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} /></label>
                <label className="ak-cek"><input type="checkbox" checked={form.aktif !== false} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} /> Aktif</label>
              </div>
              <div className="md-rumus"><span>
                Pratinjau: jabatan <code>{form.jabatan_pola || "…"}</code> dengan <b>{kalimatSyarat({ kondisi: form.kondisi, produk: form.produk ?? null, ambang_kpi: form.ambang_kpi ?? 3, min_produk: form.min_produk ?? 1 })}</b> →
                {form.jenis === "penalty" ? " dipotong " : " ditambah "}<b>{num(form.persen || 0)}%</b> dari nominal dasar.
              </span></div>
            </div>
            <div className="modal-kaki">
              <button className="btn ghost" disabled={sibuk} onClick={() => setForm(null)}>Batal</button>
              <button className="btn" disabled={sibuk} onClick={async () => { if (await simpan(form)) setForm(null); }}>{sibuk ? "Menyimpan…" : "Simpan"}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
