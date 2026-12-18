"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Ikon from "@/components/Ikon";
import KotakCari from "@/components/KotakCari";
import Pilih from "@/components/Pilih";
import PratinjauRumus from "@/components/PratinjauRumus";
import {
  type BarisLaporan, type RumusTampil, type MekanismeTarget, type AturanLaporan, polaJabatanCocok, kalimatAturan, PERAN_LABEL, STATUS_LABEL, labelPeran, normPeran, saring,
  statusDari, teksEfek, totalBobot, kunciBobot, labelBulan,
} from "@/lib/laporan-indikator";

/** Urutan & label peran di tabel: KPI insentif dulu, pendukung terakhir. */
const URUT_PERAN = ["kpi", "tier", "nominal", "reward", "penalty", "pendukung"];
const LABEL_TABEL: Record<string, string> = {
  kpi: "KPI insentif", tier: "Penentu tier", nominal: "Nominal bersyarat",
  reward: "Reward", penalty: "Penalty", pendukung: "Pendukung",
};
const fmt = (n: number) => n.toLocaleString("id-ID");
const persen = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("id-ID")}%`);

const NADA_STATUS = { aktif: "good", daftar_nonaktif: "warn", indikator_nonaktif: "bad" } as const;

export default function Client({ baris, rumus, mekanisme, aturan, periode, periodeOpsi }: {
  baris: BarisLaporan[]; rumus: Record<string, RumusTampil>; mekanisme: Record<string, MekanismeTarget>; aturan: AturanLaporan[]; periode: string; periodeOpsi: { nilai: string; label: string }[];
}) {
  const router = useRouter();
  const semuaPeriode = periode === "semua";
  const [cari, setCari] = useState("");
  const [jabatan, setJabatan] = useState("");
  const [produk, setProduk] = useState("");
  const [peran, setPeran] = useState("");
  const [status, setStatus] = useState("");

  const ubah = <T,>(set: (v: T) => void) => (v: T) => { set(v); };

  const daftarJabatan = useMemo(() => [...new Set(baris.map((b) => b.jabatan))].sort(), [baris]);
  const daftarProduk = useMemo(() => {
    const m = new Map<string, string | null>();
    baris.forEach((b) => m.set(b.produk, b.produkNama));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [baris]);
  const total = useMemo(() => totalBobot(baris), [baris]);

  const saringan = useMemo(() => ({ cari, jabatan, produk, peran, status }),
    [cari, jabatan, produk, peran, status]);
  const tampil = useMemo(() => saring(baris, saringan), [baris, saringan]);

  // Aturan kebijakan (Pengaturan Kebijakan) dipasangkan ke jabatan yang cocok
  // dengan polanya, lalu disaring dengan saringan yang sama seperti indikator.
  const aturanTampil = useMemo(() => {
    const k = cari.trim().toLowerCase();
    const hasil: { a: AturanLaporan; jabatan: string }[] = [];
    for (const a of aturan) {
      if (peran && peran !== a.jenis) continue;
      if (status && status !== "aktif" && status !== "nonaktif") continue;
      if (status === "aktif" && !a.aktif) continue;
      if (status === "nonaktif" && a.aktif) continue;
      if (produk && a.produk && a.produk !== produk) continue;
      for (const j of daftarJabatan) {
        if (!polaJabatanCocok(a.jabatanPola, j)) continue;
        if (jabatan && j !== jabatan) continue;
        if (k && ![a.nama, j, a.produk ?? "", "pengaturan kebijakan", "aturan kebijakan"].some((t) => t.toLowerCase().includes(k))) continue;
        hasil.push({ a, jabatan: j });
      }
    }
    return hasil;
  }, [aturan, daftarJabatan, cari, jabatan, produk, peran, status]);

  // Susunan bertingkat: jabatan → produk (· periode bila semua periode) → indikator.
  const grup = useMemo(() => {
    const m = new Map<string, Map<string, BarisLaporan[]>>();
    for (const b of tampil) {
      const kp = `${b.produk}|${semuaPeriode ? b.periode : ""}`;
      if (!m.has(b.jabatan)) m.set(b.jabatan, new Map());
      const pm = m.get(b.jabatan)!;
      if (!pm.has(kp)) pm.set(kp, []);
      pm.get(kp)!.push(b);
    }
    const urut = (p: string) => { const i = URUT_PERAN.indexOf(normPeran(p)); return i < 0 ? 99 : i; };
    for (const { jabatan: j } of aturanTampil) if (!m.has(j)) m.set(j, new Map());
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([jab, pm]) => ({
      jabatan: jab,
      aturan: aturanTampil.filter((x) => x.jabatan === jab).map((x) => x.a),
      produk: [...pm.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([kp, isi]) => ({
        kunci: kp, b0: isi[0],
        isi: isi.sort((x, y) => urut(x.peran) - urut(y.peran) || x.indikator.localeCompare(y.indikator)),
      })),
    }));
  }, [tampil, semuaPeriode, aturanTampil]);

  // Tautan unduh memakai saringan yang sama persis dengan yang di layar.
  const hrefEkspor = `/api/admin/laporan-indikator/export?${new URLSearchParams({ ...saringan, periode })}`;
  const adaSaringan = !!(cari || jabatan || produk || peran || status);

  return (
    <section className="card pa-tabel-kartu li-kartu">
      <div className="pa-alat">
        <div className="pa-alat-cari">
          <KotakCari nilai={cari} onUbah={ubah(setCari)} lebar={360}
                     placeholder="Cari indikator, jabatan, atau produk…" />
        </div>
        <div className="ri-saring li-saring">
          <Pilih nilai={periode} cari={false}
                 onPilih={(v) => router.push(`/admin/laporan-indikator?periode=${v}`)}
                 opsi={[...(periodeOpsi.some((o) => o.nilai === periode) || semuaPeriode ? [] : [{ nilai: periode, label: `${labelBulan(periode)} · belum ada` }]),
                        ...periodeOpsi, { nilai: "semua", label: "Semua periode" }]} />
          <Pilih nilai={jabatan} onPilih={ubah(setJabatan)}
                 opsi={[{ nilai: "", label: "Semua jabatan" },
                        ...daftarJabatan.map((j) => ({ nilai: j, label: j }))]} />
          <Pilih nilai={produk} onPilih={ubah(setProduk)}
                 opsi={[{ nilai: "", label: "Semua produk" },
                        ...daftarProduk.map(([k, nm]) => ({ nilai: k, label: nm ? `${k} · ${nm}` : k }))]} />
          <Pilih nilai={peran} onPilih={ubah(setPeran)} cari={false}
                 opsi={[{ nilai: "", label: "Semua peran" },
                        ...Object.entries(PERAN_LABEL).map(([k, v]) => ({ nilai: k, label: v }))]} />
          <Pilih nilai={status} onPilih={ubah(setStatus)} cari={false}
                 opsi={[{ nilai: "", label: "Semua status" },
                        { nilai: "aktif", label: "Aktif" },
                        { nilai: "nonaktif", label: "Nonaktif (semua)" },
                        { nilai: "daftar_nonaktif", label: STATUS_LABEL.daftar_nonaktif },
                        { nilai: "indikator_nonaktif", label: STATUS_LABEL.indikator_nonaktif }]} />
        </div>
        <div className="ri-alat-kanan">
          {adaSaringan && (
            <button className="btn ghost sm" onClick={() => {
              setCari(""); setJabatan(""); setProduk(""); setPeran(""); setStatus("");
            }}>Hapus saringan</button>
          )}
          <a className="btn sm" href={hrefEkspor} download
             title="Unduh baris yang sedang tersaring di layar sebagai berkas Excel">
            <Ikon nama="download" ukuran={14} /> Ekspor Excel
          </a>
        </div>
      </div>

      <div className="li-ringkas">
        <span className="muted">{fmt(grup.length)} jabatan · {fmt(grup.reduce((a, g) => a + g.produk.length, 0))} jabatan·produk · {fmt(tampil.length)} pendaftaran{aturanTampil.length > 0 && ` · ${fmt(aturanTampil.length)} aturan kebijakan`}</span>
        <span className="li-legenda" aria-label="Keterangan peran">
          {URUT_PERAN.map((k) => <span key={k} className={"li-peran " + k}>{LABEL_TABEL[k]}</span>)}
        </span>
      </div>

      <div className="pr-scroll li-scroll">
        <table className="pa-tabel pr-tbl li-tbl">
          <thead>
            <tr>
              <th className="pr-pic">Indikator</th>
              <th>Peran</th>
              <th className="r">Bobot KPI</th>
              <th className="r">Bobot insentif</th>
              <th className="r">Faktor pengakuan</th>
              <th>Status</th>
              <th className="pr-lebar">Efek / keterangan</th>
            </tr>
          </thead>
          <tbody>
            {grup.map((g) => (
              <Fragment key={g.jabatan}>
                <tr className="pr-grup li-g-jabatan">
                  <td colSpan={7}><Ikon nama="badge" ukuran={14} /> {g.jabatan}
                    <span className="muted"> · {g.produk.length} produk · {g.produk.reduce((a, p) => a + p.isi.length, 0)} indikator{g.aturan.length > 0 && ` · ${g.aturan.length} aturan kebijakan`}</span></td>
                </tr>
                {g.produk.map(({ kunci, b0, isi }) => {
                  const t = total.get(kunciBobot(b0));
                  const beda = t && Math.abs(t.kpi - 100) > 0.001;
                  return (
                    <Fragment key={kunci}>
                      <tr className="li-g-produk">
                        <td colSpan={7}>
                          <span className="li-produk-kode">{b0.produk}</span>
                          {b0.produkNama && <span className="muted"> {b0.produkNama}</span>}
                          {semuaPeriode && <span className="muted"> · {labelBulan(b0.periode)}</span>}
                          {t && (
                            <span className={"li-sigma" + (beda ? " beda" : "")}
                                  title="Jumlah bobot seluruh indikator KPI insentif aktif di jabatan·produk ini; idealnya 100%">
                              Σ KPI {t.kpi.toLocaleString("id-ID")}% · Σ insentif {t.ins.toLocaleString("id-ID")}%
                            </span>
                          )}
                        </td>
                      </tr>
                      {isi.map((b) => {
                        const st = statusDari(b);
                        const p = normPeran(b.peran);
                        const efek = teksEfek(b);
                        return (
                          <tr key={b.id} className={st !== "aktif" ? "li-mati" : undefined}>
                            <td className="pr-pic li-ind-sel">
                              <div className="li-indikator"><PratinjauRumus rumus={rumus[b.indikatorId]} mekanisme={mekanisme[b.id]} semuaRumus={rumus}>{b.indikator}</PratinjauRumus></div>
                              {(b.satuan || b.adaPita) && (
                                <div className="pr-nik">{b.satuan ?? ""}{b.satuan && b.adaPita ? " · " : ""}{b.adaPita ? "pakai pita" : ""}</div>
                              )}
                            </td>
                            <td><span className={"li-peran " + p}>{LABEL_TABEL[p] ?? labelPeran(b.peran)}</span></td>
                            <td className="r num">{p === "kpi" ? persen(b.bobotKpi) : <span className="muted">—</span>}</td>
                            <td className="r num">{p === "kpi" ? persen(b.bobotInsentif) : <span className="muted">—</span>}</td>
                            <td className={"r num" + (b.faktorPengakuan !== 100 ? " li-faktor" : "")}>{persen(b.faktorPengakuan)}</td>
                            <td><span className={"pa-status " + NADA_STATUS[st]}>{STATUS_LABEL[st]}</span></td>
                            <td className="pr-lebar muted">{efek || "—"}</td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
                {g.aturan.length > 0 && (
                  <>
                    <tr className="li-g-produk li-g-kebijakan">
                      <td colSpan={7}>
                        <span className="li-produk-kode">Kebijakan</span>
                        <span className="muted"> Aturan reward &amp; penalty persen · diatur di </span>
                        <Link href="/admin/kebijakan" className="li-sumber-tautan">Pengaturan Kebijakan</Link>
                      </td>
                    </tr>
                    {g.aturan.map((a) => (
                      <tr key={a.id} className={a.aktif ? undefined : "li-mati"}>
                        <td className="pr-pic li-ind-sel">
                          <div className="li-indikator">{a.nama}</div>
                          <div className="pr-nik">Sumber: Pengaturan Kebijakan</div>
                        </td>
                        <td><span className={"li-peran " + a.jenis}>{a.jenis === "reward" ? "Reward" : "Penalty"}</span></td>
                        <td className="r num"><span className="muted">—</span></td>
                        <td className="r num"><span className="muted">—</span></td>
                        <td className="r num"><span className="muted">—</span></td>
                        <td><span className={"pa-status " + (a.aktif ? "good" : "warn")}>{a.aktif ? "Aktif" : "Nonaktif (aturan)"}</span></td>
                        <td className="pr-lebar">
                          <b className={a.jenis === "penalty" ? "pr-bad" : ""}>{a.jenis === "penalty" ? "−" : "+"}{a.persen.toLocaleString("id-ID")}% × nominal dasar</b>
                          <div className="muted">{kalimatAturan(a)}</div>
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </Fragment>
            ))}
            {!grup.length && (
              <tr><td colSpan={7} className="empty">
                {baris.length
                  ? "Tidak ada pendaftaran yang cocok dengan pencarian atau saringan."
                  : `Belum ada indikator terdaftar${semuaPeriode ? "" : ` untuk ${labelBulan(periode)}. Duplikasi dari bulan lain di Create Indicator`}.`}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
