import * as XLSX from "xlsx";
import { requireMenu, handler } from "@/lib/auth";
import { periodeSah } from "@/lib/periode-indikator";
import { periodeBerjalan } from "@/lib/hitung-indikator";
import { labelBulan } from "@/lib/laporan-indikator";
import { muatTarget, muatRiwayat } from "@/lib/target-indikator-db";
import { batasKpi, teksTarget, jenisTarget, LABEL_PERAN, LABEL_BUCKET } from "@/lib/target-indikator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const kosong = (v: number | null) => (v === null ? "" : Math.round(v * 100) / 100);
const waktu = (iso: string | null) => (iso ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "");

/** GET ?jenis=target|riwayat&periode=YYYY-MM-01|semua → .xlsx */
export const GET = handler(async (req: Request) => {
  await requireMenu("admin_target_indikator");
  const u = new URL(req.url).searchParams;
  const jenis = u.get("jenis") === "riwayat" ? "riwayat" : "target";
  const semua = u.get("periode") === "semua";
  const periode = periodeSah(u.get("periode")) ?? periodeBerjalan();
  const wb = XLSX.utils.book_new();
  let nama: string;

  if (jenis === "target") {
    const target = await muatTarget(periode);
    const ringkas = target.map((t) => {
      const j = jenisTarget(t.peran);
      return {
        PERIODE: labelBulan(t.periode), INDIKATOR: t.indikator, JABATAN: t.alias, PRODUK: t.produk,
        PERAN: LABEL_PERAN[t.peran] ?? t.peran, SATUAN: t.kaliSeratus ? "%" : (t.satuan ?? ""),
        SUMBER: t.sumber === "target_tier" ? `Target Tier (${LABEL_BUCKET[t.bucket ?? ""] ?? t.bucket ?? "-"})` : "Manual",
        "BATAS KPI 1": j === "pita" ? kosong(batasKpi(t.pita, 1)) : "",
        "BATAS KPI 2": j === "pita" ? kosong(batasKpi(t.pita, 2)) : "",
        "BATAS KPI 3": j === "pita" ? kosong(batasKpi(t.pita, 3)) : "",
        "BATAS KPI 4": j === "pita" ? kosong(batasKpi(t.pita, 4)) : "",
        "BATAS KPI 5": j === "pita" ? kosong(batasKpi(t.pita, 5)) : "",
        "PITA (TEKS)": teksTarget(j, j === "pita" ? t.pita : t.nominal, t.kaliSeratus),
        "TERAKHIR DIUBAH": waktu(t.diubahPada), "DIUBAH OLEH": t.diubahOleh ?? "", "JUMLAH PERUBAHAN": t.jmlUbah,
      };
    });
    const detail = target.flatMap((t) => {
      const j = jenisTarget(t.peran);
      const isi: any[] = j === "pita" ? t.pita : t.nominal;
      return isi.map((p, i) => ({
        PERIODE: labelBulan(t.periode), INDIKATOR: t.indikator, JABATAN: t.alias, PRODUK: t.produk,
        JENIS: j === "pita" ? "Pita poin" : "Pita nominal", URUTAN: i + 1,
        "NILAI DARI (>=)": p.nilai_min ?? "", "NILAI SAMPAI (<)": p.nilai_max ?? "",
        "POIN DARI": j === "pita" ? p.poin_min : "", "POIN SAMPAI": j === "pita" ? p.poin_max : "",
        "NOMINAL (RP)": j === "nominal" ? p.nominal : "",
      }));
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ringkas), "Ringkasan target");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detail), "Detail pita");
    nama = `target-indikator-${periode.slice(0, 7)}.xlsx`;
  } else {
    const riwayat = await muatRiwayat(semua ? null : periode, 10000);
    const data = riwayat.map((r) => ({
      WAKTU: waktu(r.diubahPada), PERIODE: labelBulan(r.periode), INDIKATOR: r.indikator, JABATAN: r.alias, PRODUK: r.produk,
      JENIS: r.jenis === "pita" ? "Pita poin" : "Pita nominal",
      "KPI 3 SEBELUM": r.jenis === "pita" ? kosong(batasKpi(r.sebelum, 3)) : "",
      "KPI 3 SESUDAH": r.jenis === "pita" ? kosong(batasKpi(r.sesudah, 3)) : "",
      SEBELUM: teksTarget(r.jenis, r.sebelum), SESUDAH: teksTarget(r.jenis, r.sesudah),
      ALASAN: r.alasan ?? "", SUMBER: r.sumber === "create_indicator" ? "Create Indicator" : "Target Indicator",
      "DIUBAH OLEH": r.diubahOleh ?? "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.length ? data : [{ KETERANGAN: "Belum ada riwayat perubahan." }]), "Riwayat target");
    nama = `riwayat-target-${semua ? "semua" : periode.slice(0, 7)}.xlsx`;
  }

  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new Response(buf, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${nama}"`,
    },
  });
});
