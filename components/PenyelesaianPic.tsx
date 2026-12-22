import type { ReactNode } from "react";
import Ikon from "./Ikon";
import AjukanPenyelesaian from "./AjukanPenyelesaian";
import { rp, namaPeriode, namaTahap, rentangTgl } from "@/lib/format";
import type { KontrakPic, PenyelesaianPic as Data, TahapPic } from "@/lib/penyelesaian-pic";

/**
 * Insentif Penyelesaian satu PIC internal: kontrak yang sudah terealisasi dan,
 * terpisah, RAL aktif yang belum ada realisasinya. Tanpa state, jadi dipakai
 * halaman server (Data KPI, KPI Harian, Dasbor saya) maupun Tracing KPI.
 */

export const STATUS_PERIODE: Record<Data["status"], { label: string; nada: string }> = {
  estimasi: { label: "Estimasi", nada: "warn" }, diajukan: { label: "Menunggu persetujuan HO", nada: "warn" },
  disetujui: { label: "Disetujui", nada: "good" }, dibayar: { label: "Dibayar", nada: "good" },
};
export const STATUS_VALIDASI: Record<KontrakPic["validasi"], { label: string; nada: string }> = {
  valid: { label: "Disetujui", nada: "good" }, menunggu: { label: "Menunggu persetujuan", nada: "warn" }, cek_ulang: { label: "Cek ulang", nada: "warn" },
  ditolak: { label: "Ditolak", nada: "bad" }, tidak_berhak: { label: "Tidak berhak", nada: "bad" },
};

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tgl = (s: string | null) => { if (!s) return "—"; const [y, m, d] = s.split("-").map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };
const jam = (s: string | null) => (s ? new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "");
const n = (v: unknown) => Number(v) || 0;

/** Rantai perhitungan satu kontrak: realisasi → penerima → tarif → nominal → validasi. */
export function LangkahPenyelesaian({ k }: { k: KontrakPic }) {
  const ubah: { label: string; ket: string; nilai: string }[] = [];
  if (k.rasio_khusus !== null && n(k.rasio_khusus) < 1) ubah.push({ label: "Pelunasan khusus", ket: "Cash In ÷ OSP", nilai: `× ${(n(k.rasio_khusus) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%` });
  if (k.faktor_biaya !== null) ubah.push({ label: "Faktor biaya", ket: `total biaya ${rp(n(k.nominal_biaya))}`, nilai: `× ${n(k.faktor_biaya)}%` });
  if (n(k.tambahan_pd) > 0) ubah.push({ label: "Tambahan PD", ket: `Collection Score ${k.collection_score ?? "—"}`, nilai: `+ ${rp(n(k.tambahan_pd))}` });
  if (n(k.porsi) !== 100) ubah.push({ label: "Porsi RAL internal", ket: "RAL terakhir eksternal", nilai: `× ${n(k.porsi)}%` });
  // Klaim asuransi dan potong funding sudah punya barisnya sendiri.
  const catatan = (k.alasan ?? "").split("; ").filter((c) => c && !/^(klaim asuransi|potong funding) \(E/.test(c));
  return (
    <ol className="ps-langkah">
      <li>
        <span className="ps-l">Realisasi</span>
        <span>OD Movement <b>{k.od_movement ?? "—"}</b>
          {k.kategori === "tarik" ? <> · Tanggal Tarik <b>{tgl(k.tgl_tarik)}</b></> : k.tanggal ? <> · bayar terakhir <b>{tgl(k.tanggal)}</b></> : null} · status kontrak <b>{k.status_kontrak ?? "—"}</b></span>
      </li>
      {k.tgl_klaim && <li className="gagal"><span className="ps-l">Klaim asuransi</span><span>Tanggal klaim <b>{tgl(k.tgl_klaim)}</b></span></li>}
      {k.funding_kontrak && <li className="gagal"><span className="ps-l">Potong funding</span><span>Unit yang sama dibiayai lagi di kontrak <b className="num">{k.funding_kontrak}</b> · cair <b>{tgl(k.funding_tgl)}</b></span></li>}
      <li>
        <span className="ps-l">Penerima</span>
        <span>{k.nama_collector ? <>{k.nama_collector} · RAL <b className="num">{k.ral_no ?? "—"}</b> · {k.ral_status ?? "—"} · {tgl(k.ral_tanggal)}</> : "Tidak ditemukan di RAL"}</span>
      </li>
      <li>
        <span className="ps-l">Tarif</span>
        <span>Skema <b>{k.skema}</b> · OVD awal <b className="num">{k.ovd_awal ?? "—"}</b> · Angke <b className="num">{k.angke_awal ?? "—"}</b> · {k.kendaraan}
          {k.berhak && <> · {k.tarif_dipakai} · pita <b>{k.band ?? "—"}</b>{k.tahap > 0 ? " · tarif dasar, progresif dihitung setelah akhir bulan" : ` dari ${k.jml_progresif} kontrak ${k.kendaraan}`}</>}</span>
      </li>
      {k.berhak && (
        <li>
          <span className="ps-l">Nominal awal</span>
          <span>{k.kategori === "lunas"
            ? <>{n(k.persen)}% × Cash In {rp(n(k.cash_in))}{k.maks !== null ? `, maksimal ${rp(n(k.maks))}` : ""}</> : "Nominal tetap penarikan"}</span>
          <b className="num ps-n">{rp(n(k.insentif_awal))}</b>
        </li>
      )}
      {k.berhak && ubah.map((u) => (
        <li key={u.label}><span className="ps-l">{u.label}</span><span>{u.ket}</span><b className="num ps-n">{u.nilai}</b></li>
      ))}
      {catatan.length > 0 && (
        <li className={k.berhak ? "" : "gagal"}><span className="ps-l">{k.berhak ? "Perhatian" : "Tidak berhak"}</span><span>{catatan.map((c) => c.replace(/^catatan: /, "")).join(" · ")}</span></li>
      )}
      {k.berhak && <li className="hasil"><span className="ps-l">Insentif</span><span /><b className="num ps-n">{rp(n(k.insentif_akhir))}</b></li>}
      {n(k.dibayar_awal) > 0 && <li><span className="ps-l">Sudah disetujui</span><span>di tahap tengah bulan</span><b className="num ps-n">− {rp(n(k.dibayar_awal))}</b></li>}
      {n(k.dibayar_awal) > 0 && (n(k.lebih) > 0
        ? <li className="gagal"><span className="ps-l">Kelebihan bayar</span><span>Nominal akhir lebih kecil dari yang sudah disetujui</span><b className="num ps-n">{rp(n(k.lebih))}</b></li>
        : <li className="hasil"><span className="ps-l">Sisa akhir bulan</span><span /><b className="num ps-n">{rp(n(k.bayar))}</b></li>)}
      {k.validasi !== "tidak_berhak" && k.validasi !== "menunggu" && (
        <li><span className="ps-l">Keputusan HO</span>
          <span><span className={"pa-status " + STATUS_VALIDASI[k.validasi].nada}>{STATUS_VALIDASI[k.validasi].label}</span>
            {k.validasi_oleh && <> oleh <span className="num">{k.validasi_oleh}</span></>}{k.alasan_validasi && <> · {k.alasan_validasi}</>}</span></li>
      )}
    </ol>
  );
}

function Kontrak({ k, buka, aksi }: { k: KontrakPic; buka?: boolean; aksi?: (k: KontrakPic) => ReactNode }) {
  const st = STATUS_VALIDASI[k.validasi];
  return (
    <details className="ps-kontrak" open={buka || undefined}>
      <summary>
        <Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" />
        <span className="ps-utama"><b className="num">{k.agreement_no}</b>
          <small>{[k.produk, k.kategori === "tarik" ? `ditarik ${tgl(k.tgl_tarik)}` : k.tanggal ? `bayar terakhir ${tgl(k.tanggal)}` : null, k.kategori === "lunas" ? `Cash In ${rp(n(k.cash_in))}` : null].filter(Boolean).join(" · ")}</small></span>
        <span className={"pn-kat " + k.kategori}>{k.kategori === "tarik" ? "Tarik" : "Lunas"}</span>
        {k.tgl_klaim && <span className="pn-kat khusus">Klaim asuransi</span>}
        {k.funding_kontrak && <span className="pn-kat khusus">Potong funding</span>}
        {(k.validasi === "valid" || k.validasi === "ditolak" || !k.berhak) && <span className={"pa-status " + st.nada}>{st.label}</span>}
        <b className="num ps-n">{k.berhak ? rp(n(k.insentif_akhir)) : "—"}</b>
      </summary>
      <LangkahPenyelesaian k={k} />
      {aksi?.(k)}
    </details>
  );
}

/** Info kontrak yang belum bisa diajukan karena tanggalnya di luar range. */
function LuarRange({ t }: { t: TahapPic }) {
  if (!t.luar.length || !t.dari || !t.sampai) return null;
  return (
    <details className="ps-luar">
      <summary><Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" /><span><b>{t.luar.length} kontrak</b> tanggalnya di luar {rentangTgl(t.dari, t.sampai)}, jadi tidak ikut {namaTahap(t.tahap).toLowerCase()}</span></summary>
      <ul>{t.luar.map((k) => <li key={k.agreement_no}><b className="num">{k.agreement_no}</b><span>{k.kategori === "tarik" ? "Tarik" : "Lunas"} {tgl(k.tanggal)}</span></li>)}</ul>
    </details>
  );
}

/** Tahap pembayaran milik PIC, masing-masing dengan pengajuannya sendiri. */
function DaftarTahap({ data }: { data: Data }) {
  const baris = (t: TahapPic, ket: string) => (
    <div className="ps-tahap" key={t.tahap}>
      <div className="ps-tahap-atas">
        <span className="ps-utama"><b>{namaTahap(t.tahap)}{t.dari && t.sampai ? ` · ${rentangTgl(t.dari, t.sampai)}` : ""}</b><small>{ket}</small></span>
        {t.status !== "estimasi" && <span className={"pa-status " + STATUS_PERIODE[t.status].nada}>{STATUS_PERIODE[t.status].label}</span>}
        <b className="num ps-n">{rp(t.total)}</b>
        <AjukanPenyelesaian periode={data.periode} t={{ tahap: t.tahap, dari: t.dari, sampai: t.sampai, status: t.status, siap: t.siap, tutup: t.tutup, total: t.total }} adaTahap />
      </div>
      {t.alasanKembali && <div className="alert-box warn ps-kabar"><span className="alert-ikon">!</span><span><b>Dikembalikan HO:</b> {t.alasanKembali}</span></div>}
      <LuarRange t={t} />
    </div>
  );
  return (
    <div className="ps-tahapan" role="group" aria-label="Tahap pembayaran">
      {data.tahapan.map((t) => baris(t, `${t.kontrak.filter((k) => n(k.bayar) > 0).length} kontrak · tarif dasar`))}
      {baris(data, "Seluruh kontrak, dikurangi yang sudah disetujui")}
    </div>
  );
}

/** `ajukan` = tampilkan tombol pengajuan PIC; `aksiKontrak` = tolak per kontrak oleh HO. */
export default function PenyelesaianPic({ data, bentang = false, ajukan = false, aksiKontrak }: {
  data: Data | null; bentang?: boolean; ajukan?: boolean; aksiKontrak?: (k: KontrakPic) => ReactNode;
}) {
  if (!data) return null;
  const berhak = data.kontrak.filter((k) => k.berhak && n(k.insentif_akhir) > 0 && k.validasi !== "ditolak");
  const tidak = data.kontrak.filter((k) => !berhak.includes(k));
  const total = berhak.reduce((a, k) => a + n(k.insentif_akhir), 0);
  const jejak: [string, string | null, string][] = [];
  if (data.diajukanPada && data.status !== "estimasi") jejak.push(["Diajukan", null, jam(data.diajukanPada)]);
  if (data.disetujuiPada) jejak.push(["Disetujui", data.disetujuiNama, jam(data.disetujuiPada)]);
  if (data.dibayarPada) jejak.push(["Dibayar", data.dibayarNama, jam(data.dibayarPada)]);
  const st = STATUS_PERIODE[data.status];
  const perTahap = data.tahap === 0 && data.tahapan.length > 0;
  const aksi = ajukan && !perTahap && data.status === "estimasi" && data.total > 0;
  const terpotong = total - data.total;
  return (
    <>
      <section className="card rk-kartu ps-kartu">
        <div className="rk-kartu-kepala">
          <span className="km-ikon good"><Ikon nama="wallet" ukuran={20} /></span>
          <div>
            <h2>Insentif penyelesaian</h2>
            <p className="muted small">{namaPeriode(data.periode)}{data.dari && data.sampai ? ` · ${namaTahap(data.tahap)}, ${rentangTgl(data.dari, data.sampai)}` : ""} · {berhak.length} kontrak berhasil</p>
          </div>
          {!(perTahap && ajukan) && <span className={"pa-status " + st.nada}>{st.label}</span>}
        </div>
        <dl className="ps-ringkas">
          <div><dt>{data.status === "estimasi" || data.status === "diajukan" ? perTahap ? "Perkiraan sebulan" : "Perkiraan" : "Nominal"}</dt><dd className="num">{rp(total)}</dd></div>
          <div><dt>Kontrak berhasil</dt><dd className="num">{berhak.length}</dd></div>
          <div><dt>Tarik · Lunas</dt><dd className="num">{berhak.filter((k) => k.kategori === "tarik").length} · {berhak.filter((k) => k.kategori === "lunas").length}</dd></div>
          {perTahap && terpotong > 0 && <div><dt>Sudah disetujui · sisa</dt><dd className="num">{rp(terpotong)} · {rp(data.total)}</dd></div>}
        </dl>
        {perTahap && ajukan && <DaftarTahap data={data} />}
        <LuarRange t={data} />
        {data.alasanKembali && !(perTahap && ajukan) && <div className="alert-box warn ps-kabar"><span className="alert-ikon">!</span><span><b>Dikembalikan HO:</b> {data.alasanKembali}</span></div>}
        {(jejak.length > 0 || aksi) && <div className="ps-aksi"><ul className="ps-jejak">{jejak.map(([l, siapa, w]) => <li key={l}><b>{l}</b>{siapa && <> oleh <span className="num">{siapa}</span></>}<span className="muted"> · {w}</span></li>)}</ul>{aksi && <AjukanPenyelesaian periode={data.periode} t={{ tahap: data.tahap, dari: data.dari, sampai: data.sampai, status: data.status, siap: data.siap, tutup: data.tutup, total: data.total }} adaTahap={false} />}</div>}
        {berhak.length > 0
          ? <div className="ps-daftar">{berhak.map((k) => <Kontrak key={k.agreement_no} k={k} buka={bentang} aksi={aksiKontrak} />)}</div>
          : <p className="ps-kosong muted">{data.dihitungPada ? "Belum ada penyelesaian yang berhasil di periode ini." : "Insentif penyelesaian periode ini belum dihitung."}</p>}
        {tidak.length > 0 && (
          <details className="rk-nol" open={bentang || undefined}>
            <summary><Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" />{tidak.length} kontrak tidak menghasilkan insentif</summary>
            <div className="ps-daftar dalam">{tidak.map((k) => <Kontrak key={k.agreement_no} k={k} buka={bentang} aksi={aksiKontrak} />)}</div>
          </details>
        )}
      </section>

      <section className="card rk-kartu ps-kartu">
        <div className="rk-kartu-kepala">
          <span className="km-ikon accent"><Ikon nama="clock" ukuran={20} /></span>
          <div>
            <h2>RAL aktif, belum ada realisasi</h2>
            <p className="muted small">{data.ral.length} kontrak belum Tarik atau Lunas</p>
          </div>
        </div>
        {data.ral.length ? (
          <div className="ps-scroll" tabIndex={0} role="region" aria-label="Daftar RAL aktif">
            <table className="ps-tabel">
              <thead><tr><th>Kontrak</th><th>RAL</th><th className="r">Umur RAL</th><th className="r">OVD awal</th><th>OD Movement</th><th className="r">OSP</th></tr></thead>
              <tbody>
                {data.ral.map((r) => (
                  <tr key={r.agreement_no}>
                    <td><b className="num">{r.agreement_no}</b><small className="pn-sub">{[r.produk, r.asset].filter(Boolean).join(" · ") || "—"}</small></td>
                    <td className="num">{r.ral_no ?? "—"}<small className="pn-sub">{tgl(r.tanggal)}</small></td>
                    <td className="r num">{r.hari} hari</td>
                    <td className="r num">{r.ovd ?? "—"}</td>
                    <td>{r.od_movement ?? "—"}</td>
                    <td className="r num">{r.osp === null ? "—" : rp(n(r.osp))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="ps-kosong muted">Tidak ada RAL aktif yang menunggu realisasi.</p>}
      </section>
    </>
  );
}
