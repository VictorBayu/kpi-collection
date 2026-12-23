import { perluSpPercepatan } from "@/lib/format";
import * as XLSX from "xlsx";
import { requireMenu, handler } from "@/lib/auth";
import { periodeSah } from "@/lib/periode-indikator";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { STATUS_PERIODE } from "@/components/PenyelesaianRincian";
import { muatHasil } from "@/lib/penyelesaian-hitung";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const nn = (v: any) => (v === null || v === undefined ? "" : Number(v));

const LABEL_VALIDASI: Record<string, string> = { valid: "Disetujui", menunggu: "Belum diputuskan", cek_ulang: "Cek ulang", ditolak: "Ditolak", tidak_berhak: "Tidak berhak" };

export const GET = handler(async (req: Request) => {
  await requireMenu("admin_penyelesaian");
  const periode = periodeSah(new URL(req.url).searchParams.get("periode")) ?? periodeBerjalan();
  const { rekap, rinci } = await muatHasil(periode);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rekap.map((r: any) => ({
    NIK: r.nik, NAMA: r.nama, JABATAN: r.jabatan ?? "", CABANG: r.cabang ?? "", "KONTRAK DIBAYAR": r.kontrak,
    TARIK: r.tarik, LUNAS: r.lunas, "TOTAL INSENTIF": Number(r.total), STATUS: STATUS_PERIODE[r.status as keyof typeof STATUS_PERIODE].label,
  }))), "Rekap per PIC");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rinci.map((r: any) => ({
    "AGREEMENT NO": r.agreement_no, KATEGORI: r.kategori, SKEMA: r.skema, ANGKE: r.angke === "ge7" ? ">=7" : "1-6",
    KENDARAAN: r.kendaraan, PRODUK: r.produk, "OVD AWAL": nn(r.ovd_awal), "ANGKE AWAL": nn(r.angke_awal),
    "NIK PENERIMA": r.nik ?? "", "NAMA PENERIMA": r.nama_karyawan ?? r.nama_collector ?? "", "COLLECTOR RAL": r.nama_collector ?? "",
    "PENERIMA": r.peran_penerima === "internal_porsi" ? "RAL internal (porsi)" : r.peran_penerima ?? "",
    "JML PROGRESIF": nn(r.jml_progresif), PITA: r.band ?? "", TARIF: r.tarif_dipakai ?? "",
    "CASH IN": nn(r.cash_in), OSP: nn(r.osp), "PERSEN": nn(r.persen), MAKS: nn(r.maks), "INSENTIF AWAL": nn(r.insentif_awal),
    "RASIO PELUNASAN KHUSUS": nn(r.rasio_khusus), "NOMINAL BIAYA": nn(r.nominal_biaya), "FAKTOR BIAYA (%)": nn(r.faktor_biaya),
    "TAMBAHAN PD": nn(r.tambahan_pd), "COLLECTION SCORE": r.collection_score ?? "", "PORSI (%)": nn(r.porsi),
    "OD MOVEMENT": r.od_movement ?? "", "TANGGAL TARIK": r.tgl_tarik ?? "", "TANGGAL BAYAR TERAKHIR": r.kategori === "lunas" ? r.tanggal ?? "" : "", "STATUS KONTRAK": r.status_kontrak ?? "", "NO RAL": r.ral_no ?? "", "STATUS RAL": r.ral_status ?? "",
    "TGL KLAIM ASURANSI": r.tgl_klaim ?? "", "POTONG FUNDING - KONTRAK BARU": r.funding_kontrak ?? "", "POTONG FUNDING - TGL CAIR": r.funding_tgl ?? "",
    "CEK SP PERCEPATAN": r.berhak && perluSpPercepatan(r) ? "Ya" : "",
    "KEPUTUSAN HO": LABEL_VALIDASI[r.validasi] ?? r.validasi, "DIPUTUSKAN OLEH": r.validasi_oleh ?? "", "ALASAN KEPUTUSAN": r.alasan_validasi ?? "",
    "INSENTIF AKHIR": Number(r.insentif_akhir), "TAHAP TENGAH BULAN": r.tahap_ke ?? "", "NOMINAL TAHAP": nn(r.tahap_nominal), "STATUS TAHAP": r.tahap_ke ? STATUS_PERIODE[r.tahap_status as keyof typeof STATUS_PERIODE].label : "", "SISA AKHIR BULAN": nn(r.bayar), "KELEBIHAN BAYAR": nn(r.lebih), BERHAK: r.berhak ? "Ya" : "Tidak", KETERANGAN: r.alasan ?? "",
  }))), "Rincian per kontrak");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new Response(buf, { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename="insentif-penyelesaian-${periode.slice(0, 7)}.xlsx"`,
  } });
});
