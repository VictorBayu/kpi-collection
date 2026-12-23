import type { ReactNode } from "react";
import Ikon from "./Ikon";
import { perluSpPercepatan, rp } from "@/lib/format";
import type { KontrakPic, PenyelesaianPic as Data } from "@/lib/penyelesaian-pic";

/** Bagian bersama kartu Insentif penyelesaian: status, baris kontrak, dan langkah hitungnya. */
export const STATUS_PERIODE: Record<Data["status"], { label: string; nada: string }> = {
  estimasi: { label: "Estimasi", nada: "warn" }, diajukan: { label: "Menunggu persetujuan HO", nada: "warn" },
  disetujui: { label: "Disetujui", nada: "good" }, dibayar: { label: "Dibayar", nada: "good" },
};
export const STATUS_VALIDASI: Record<KontrakPic["validasi"], { label: string; nada: string }> = {
  valid: { label: "Disetujui", nada: "good" }, menunggu: { label: "Menunggu persetujuan", nada: "warn" }, cek_ulang: { label: "Cek ulang", nada: "warn" },
  ditolak: { label: "Ditolak", nada: "bad" }, tidak_berhak: { label: "Tidak berhak", nada: "bad" },
};

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const tgl = (s: string | null) => { if (!s) return "—"; const [y, m, d] = s.split("-").map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };
export const jam = (s: string | null) => (s ? new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "");
export const n = (v: unknown) => Number(v) || 0;

const persenRasio = (v: unknown) => `${(n(v) * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
type Hitung = Pick<KontrakPic, "kategori" | "persen" | "maks" | "insentif_awal" | "rasio_khusus" | "faktor_biaya" | "tambahan_pd" | "porsi" | "dibayar_awal">;
/** Perhitungan satu kontrak dalam satu baris, untuk tabel. */
export const ringkasHitung = (k: Hitung) => [
  k.kategori === "lunas" ? `${n(k.persen)}% × Cash In${k.maks !== null ? ` (maks ${rp(n(k.maks))})` : ""}` : `Nominal tetap ${rp(n(k.insentif_awal))}`,
  k.rasio_khusus !== null && n(k.rasio_khusus) < 1 && `× ${persenRasio(k.rasio_khusus)} pelunasan khusus`,
  k.faktor_biaya !== null && `× ${n(k.faktor_biaya)}% faktor biaya`,
  n(k.tambahan_pd) > 0 && `+ ${rp(n(k.tambahan_pd))} PD`,
  n(k.porsi) !== 100 && `× ${n(k.porsi)}% porsi RAL internal`,
  n(k.dibayar_awal) > 0 && `− ${rp(n(k.dibayar_awal))} tahap sebelumnya`,
].filter(Boolean).join(" ");

/** Rantai perhitungan satu kontrak: realisasi → penerima → tarif → nominal → validasi. */
export function LangkahPenyelesaian({ k }: { k: KontrakPic }) {
  const ubah: { label: string; ket: string; nilai: string }[] = [];
  if (k.rasio_khusus !== null && n(k.rasio_khusus) < 1) ubah.push({ label: "Pelunasan khusus", ket: `Cash In ${rp(n(k.cash_in))} ÷ Outstanding Principal ${rp(n(k.osp))}`, nilai: `× ${persenRasio(k.rasio_khusus)}` });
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
      <li>
        <span className="ps-l">{k.kategori === "lunas" ? "Nilai pelunasan" : "Nilai kontrak"}</span>
        <span>{k.kategori === "lunas" && <>Cash In <b className="num">{k.cash_in === null ? "—" : rp(n(k.cash_in))}</b> · </>}Outstanding Principal <b className="num">{k.osp === null ? "—" : rp(n(k.osp))}</b></span>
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
      {k.berhak && perluSpPercepatan(k) && <li><span className="ps-l">SP percepatan</span><span>OVD awal di bawah 15 hari. Bukti SP percepatan belum ada di sistem, cek dari laporan tiket cabang.</span></li>}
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

/** Satu kontrak, dibuka untuk melihat hitungannya. `nominal` menggantikan insentif penuh bila yang diajukan hanya kekurangannya. */
export function Kontrak({ k, buka, aksi, nominal, ket }: { k: KontrakPic; buka?: boolean; aksi?: (k: KontrakPic) => ReactNode; nominal?: number; ket?: string }) {
  const st = STATUS_VALIDASI[k.validasi];
  return (
    <details className="ps-kontrak" open={buka || undefined}>
      <summary>
        <Ikon nama="chevronRight" ukuran={14} className="rk-nol-panah" />
        <span className="ps-utama"><b className="num">{k.agreement_no}</b>
          <small>{[k.produk, k.kategori === "tarik" ? `ditarik ${tgl(k.tgl_tarik)}` : k.tanggal ? `bayar terakhir ${tgl(k.tanggal)}` : null, k.kategori === "lunas" ? `Cash In ${rp(n(k.cash_in))}` : null, ket].filter(Boolean).join(" · ")}</small></span>
        <span className={"pn-kat " + k.kategori}>{k.kategori === "tarik" ? "Tarik" : "Lunas"}</span>
        {k.tgl_klaim && <span className="pn-kat khusus">Klaim asuransi</span>}
        {k.funding_kontrak && <span className="pn-kat khusus">Potong funding</span>}
        {k.berhak && perluSpPercepatan(k) && <span className="pn-kat partial">OVD &lt; 15</span>}
        {(k.validasi === "valid" || k.validasi === "ditolak" || !k.berhak) && <span className={"pa-status " + st.nada}>{st.label}</span>}
        <b className="num ps-n">{k.berhak ? rp(nominal ?? n(k.insentif_akhir)) : "—"}</b>
      </summary>
      <LangkahPenyelesaian k={k} />
      {aksi?.(k)}
    </details>
  );
}
