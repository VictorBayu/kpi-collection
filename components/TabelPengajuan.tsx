import { n, ringkasHitung, tgl } from "./PenyelesaianRincian";
import { rp } from "@/lib/format";

export type KontrakAjuan = {
  nik: string; tahap: number; agreement_no: string; kategori: "tarik" | "lunas"; produk: string | null; tanggal: string | null; status_kontrak: string | null;
  cash_in: string | null; osp: string | null; ovd_awal: number | null; angke_awal: number | null; skema: string;
  ral_no: string | null; ral_status: string | null; ral_tanggal: string | null; persen: string | null; maks: string | null; insentif_awal: string | null; rasio_khusus: string | null;
  nominal_biaya: string | null; faktor_biaya: string | null; tambahan_pd: string | null; porsi: string; insentif_akhir: string; dibayar_awal: string; bayar: string;
  alasan: string | null; batas_sp: number | null; ditolak: boolean;
};

/** Baris kontrak di bawah satu pengajuan: tipe, tanggal, nilai, dan asal nominalnya. */
export function BarisKontrak({ k, centang }: { k: KontrakAjuan; centang?: React.ReactNode }) {
  const cek = (k.alasan ?? "").split("; ").filter((x) => x.startsWith("catatan: ")).map((x) => x.slice(9));
  if (k.batas_sp) cek.unshift(`OVD di bawah ${k.batas_sp} hari, cek SP percepatan`);
  return (
    <tr className={k.ditolak ? "ditolak" : undefined}>
      <td className="pj-cek">{centang}</td>
      <td className="pj-kontrak-kol"><b className="num">{k.agreement_no}</b><small className="pn-sub">{[k.produk, `skema ${k.skema}`].filter(Boolean).join(" · ")}</small></td>
      <td><span className={"pn-kat " + k.kategori}>{k.kategori === "tarik" ? "Tarik" : "Lunas"}</span></td>
      <td className="num">{tgl(k.tanggal)}<small className="pn-sub">status {k.status_kontrak ?? "—"}</small></td>
      <td className="r num">{k.kategori === "lunas" && k.cash_in !== null ? rp(n(k.cash_in)) : "—"}</td>
      <td className="r num">{k.osp === null ? "—" : rp(n(k.osp))}</td>
      <td className="r num">{k.ovd_awal ?? "—"}<small className="pn-sub">angsuran ke-{k.angke_awal ?? "—"}</small></td>
      <td className="num">{k.ral_no ?? "—"}<small className="pn-sub">{[k.ral_status, tgl(k.ral_tanggal)].filter(Boolean).join(" · ")}</small></td>
      <td className="pj-hitung">{ringkasHitung(k)}{cek.map((c) => <small className="pn-sub pn-cek" key={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</small>)}</td>
      <td className="r num pj-akhir"><b>{rp(k.ditolak ? 0 : n(k.bayar))}</b>{k.ditolak && <small className="pn-sub pj-tolak">Ditolak</small>}</td>
    </tr>
  );
}
