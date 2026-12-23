import Ikon from "./Ikon";
import { STATUS_PERIODE, tgl } from "./PenyelesaianRincian";
import { namaPeriode, rp } from "@/lib/format";
import type { BtcPic as Data, KontrakBtc } from "@/lib/insentif-btc";

/** Insentif BTC & Partial satu PIC: total, jarak ke progresif, dan kontraknya. */
export default function BtcPic({ data }: { data: Data | null }) {
  if (!data) return null;
  const kontrak = data.kontrak ?? [];
  return (
    <section className="card rk-kartu ps-kartu">
      <div className="rk-kartu-kepala">
        <span className="km-ikon good"><Ikon nama="wallet" ukuran={20} /></span>
        <div><h2>Insentif BTC</h2><p className="muted small">{namaPeriode(data.periode)}</p></div>
        <span className={"pa-status " + STATUS_PERIODE.estimasi.nada}>{STATUS_PERIODE.estimasi.label}</span>
      </div>
      <dl className="ps-ringkas">
        <div><dt>Perkiraan sebulan</dt><dd className="num">{rp(data.insentif)}</dd></div>
        <div><dt>Dasar</dt><dd className="num">{rp(data.dasar)}<small>{data.btc} BTC · {data.partial} Partial</small></dd></div>
        <div><dt>Progresif</dt><dd className="num">{rp(data.progresif)}<small>kontrak BTC R2</small></dd></div>
      </dl>
      <ul className="bt-bucket" aria-label="Progresif per bucket">
        {data.bucket.map((b) => (
          <li key={b.nama}>
            <span>SA {b.nama}</span>
            <b className="num">{b.jumlah} <small>kontrak</small></b>
            <span className="rk-m-bar" aria-hidden><i className={b.tambah ? "good" : ""} style={{ width: `${Math.min(100, (b.jumlah / b.ambang[1]) * 100)}%` }} /></span>
            <small>{b.tambah > 0 && <>+{b.tambah.toLocaleString("id-ID")} per kontrak{b.kurang ? " · " : ""}</>}{b.kurang ? `${b.kurang.kontrak} lagi untuk +${b.kurang.tambah.toLocaleString("id-ID")}` : ""}</small>
          </li>
        ))}
      </ul>
      {data.menunggu.kontrak > 0 && (
        <div className="alert-box warn ps-kabar bt-kabar"><span className="alert-ikon">!</span><span><b>{data.menunggu.kontrak} kontrak ({rp(data.menunggu.nominal)}) menunggu LKH.</b> Input paling lambat 2 hari setelah tanggal bayar agar insentifnya dihitung.</span></div>)}
      {KELOMPOK.map(([k, judul]) => {
        const isi = kontrak.filter((x) => x.lkh === k);
        return isi.length > 0 && (
          <details key={k} className="rk-nol" open={k === "menunggu" || undefined}>
            <summary><Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" />{isi.length} {judul} · {rp(isi.reduce((a, x) => a + x.nominal, 0))}</summary>
            <Tabel isi={isi} />
          </details>);
      })}
      {!kontrak.length && <p className="ps-kosong muted">Belum ada kontrak yang menghasilkan insentif BTC.</p>}
    </section>
  );
}

const KELOMPOK: [KontrakBtc["lkh"], string][] = [["menunggu", "kontrak menunggu LKH"], ["lolos", "kontrak dihitung"], ["gagal", "kontrak tidak dibayar, tidak ada LKH di H-0 s.d. H+2"]];

function Tabel({ isi }: { isi: KontrakBtc[] }) {
  return (
    <div className="ps-scroll bt-scroll" tabIndex={0} role="region" aria-label="Kontrak insentif BTC">
      <table className="ps-tabel">
        <thead><tr><th>Kontrak</th><th>Jenis</th><th>Tanggal bayar</th><th>Input LKH</th><th className="r">Angsuran dibayar</th><th className="r">Outstanding Principal</th><th>PD</th><th className="r">Tarif</th><th className="r">Dasar</th></tr></thead>
        <tbody>{isi.map((k) => (
          <tr key={k.agreement_no}>
            <td><b className="num">{k.agreement_no}</b><small className="pn-sub">{k.produk} · SA {k.bucket}</small></td><td>{k.jenis}</td>
            <td className="num">{tgl(k.tglBayar)}</td>
            <td className="num">{k.tglLkh ? tgl(k.tglLkh) : "Belum ada"}{k.lkh !== "lolos" && <small className="pn-sub">batas {tgl(k.batasLkh)}</small>}</td>
            <td className="r num">{k.angsuran.toLocaleString("id-ID")}</td><td className="r num">{rp(k.osp)}</td><td>{k.pd ?? "—"}</td>
            <td className="r num">{rp(k.tarif)}{k.kali > 1 ? ` × ${k.kali}` : ""}</td><td className="r num"><b>{rp(k.nominal)}</b></td>
          </tr>))}</tbody>
      </table>
    </div>
  );
}
