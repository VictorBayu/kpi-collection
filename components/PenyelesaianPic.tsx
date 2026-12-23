import type { ReactNode } from "react";
import Ikon from "./Ikon";
import PengajuanPic from "./PengajuanPic";
import { Kontrak, STATUS_PERIODE, jam, n, tgl } from "./PenyelesaianRincian";
import { rp, namaPeriode, namaTahap, rentangTgl } from "@/lib/format";
import type { KontrakPic, PenyelesaianPic as Data, TahapPic } from "@/lib/penyelesaian-pic";

/**
 * Insentif Penyelesaian satu PIC internal: kontrak yang sudah terealisasi dan,
 * terpisah, RAL aktif yang belum ada realisasinya. Tanpa state, jadi dipakai
 * halaman server (Data KPI, KPI Harian, Dasbor saya) maupun Tracing KPI.
 */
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

/** `ajukan` = PIC memilih dan mengajukan kontraknya sendiri; `aksiKontrak` = tolak per kontrak oleh HO. */
export default function PenyelesaianPic({ data, bentang = false, ajukan = false, aksiKontrak }: {
  data: Data | null; bentang?: boolean; ajukan?: boolean; aksiKontrak?: (k: KontrakPic) => ReactNode;
}) {
  if (!data) return null;
  const lolos = data.kontrak.filter((k) => k.berhak && n(k.insentif_akhir) > 0 && k.validasi !== "ditolak");
  const berhak = lolos.filter((k) => k.dipilih);
  const lepas = lolos.filter((k) => !k.dipilih);
  const tidak = data.kontrak.filter((k) => !lolos.includes(k));
  const total = berhak.reduce((a, k) => a + n(k.insentif_akhir), 0);
  const jejak: [string, string | null, string][] = [];
  if (data.diajukanPada && data.status !== "estimasi") jejak.push(["Diajukan", null, jam(data.diajukanPada)]);
  if (data.disetujuiPada) jejak.push(["Disetujui", data.disetujuiNama, jam(data.disetujuiPada)]);
  if (data.dibayarPada) jejak.push(["Dibayar", data.dibayarNama, jam(data.dibayarPada)]);
  const st = STATUS_PERIODE[data.status];
  const perTahap = data.tahap === 0 && data.tahapan.length > 0;
  const terpotong = total - data.total;
  return (
    <>
      <section className="card rk-kartu ps-kartu">
        <div className="rk-kartu-kepala">
          <span className="km-ikon good"><Ikon nama="wallet" ukuran={20} /></span>
          <div>
            <h2>Insentif penyelesaian</h2>
            <p className="muted small">{namaPeriode(data.periode)}{data.dari && data.sampai ? ` · ${namaTahap(data.tahap)}, ${rentangTgl(data.dari, data.sampai)}` : ""}</p>
          </div>
          {!ajukan && <span className={"pa-status " + st.nada}>{st.label}</span>}
        </div>
        <dl className={"ps-ringkas" + (!ajukan && perTahap && terpotong > 0 ? " empat" : "")}>
          <div><dt>{data.status === "estimasi" || data.status === "diajukan" ? perTahap ? "Perkiraan sebulan" : "Perkiraan" : "Nominal"}</dt><dd className="num">{rp(total)}</dd></div>
          <div><dt>Kontrak berhasil</dt><dd className="num">{berhak.length}</dd></div>
          <div><dt>Tarik · Lunas</dt><dd className="num">{berhak.filter((k) => k.kategori === "tarik").length} · {berhak.filter((k) => k.kategori === "lunas").length}</dd></div>
          {!ajukan && perTahap && terpotong > 0 && <div><dt>Sudah disetujui · sisa</dt><dd className="num">{rp(terpotong)} · {rp(data.total)}</dd></div>}
        </dl>
        {!ajukan && <LuarRange t={data} />}
        {data.alasanKembali && !ajukan && <div className="alert-box warn ps-kabar"><span className="alert-ikon">!</span><span><b>Dikembalikan HO:</b> {data.alasanKembali}</span></div>}
        {jejak.length > 0 && !ajukan && <div className="ps-aksi"><ul className="ps-jejak">{jejak.map(([l, siapa, w]) => <li key={l}><b>{l}</b>{siapa && <> oleh <span className="num">{siapa}</span></>}<span className="muted"> · {w}</span></li>)}</ul></div>}
        {ajukan && lolos.length > 0 ? <PengajuanPic data={data} /> : berhak.length > 0
          ? <div className="ps-daftar">{berhak.map((k) => <Kontrak key={k.agreement_no} k={k} buka={bentang} aksi={aksiKontrak} {...(n(k.dibayar_awal) > 0 ? { nominal: n(k.bayar), ket: n(k.bayar) > 0 ? "kekurangan progresif" : "sudah disetujui di tahap sebelumnya" } : {})} />)}</div>
          : <p className="ps-kosong muted">{data.dihitungPada ? "Belum ada penyelesaian yang berhasil di periode ini." : "Insentif penyelesaian periode ini belum dihitung."}</p>}
        {!ajukan && lepas.length > 0 && (
          <details className="rk-nol">
            <summary><Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" />{lepas.length} kontrak tidak ikut tahap ini</summary>
            <div className="ps-daftar dalam">{lepas.map((k) => <Kontrak key={k.agreement_no} k={k} />)}</div>
          </details>
        )}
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
              <thead><tr><th>Kontrak</th><th>RAL</th><th className="r">Umur RAL</th><th className="r">OVD awal</th><th>OD Movement</th><th className="r">Outstanding Principal</th></tr></thead>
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
