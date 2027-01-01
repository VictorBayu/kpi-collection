"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Ikon from "@/components/Ikon";
import JudulMenu from "@/components/JudulMenu";
import KotakCari from "@/components/KotakCari";
import Pilih from "@/components/Pilih";
import { namaPeriode, waktu } from "@/lib/format";
import {
  bacaIsian, berangka, berlaku, kolomBeku, KUNCI_RPK, opsiIsian, penghitung, statusIsian, susunSalin, tampilSel, uraiTempel, wajibUntuk,
  type KolomRpk, type Sel,
} from "@/lib/rpk";
import type { IsianRpk, LembarRpk } from "@/lib/rpk-db";
import Editor from "./Editor";
import { alirkanExcel, KOLOM_JEJAK, NAMA_STATUS, namaBerkas, TIPE_XLSX } from "@/lib/excel-rpk";
import AturTampil, { useSembunyi } from "./AturTampil";
import IsiMassal from "./IsiMassal";
import AlihTampilan from "./AlihTampilan";
import PilihRpk, { type RpkRingkas } from "./PilihRpk";
import Unduh from "./Unduh";
import { gayaRumus, kategoriPenanda, pemeriksa, type KodePenanda } from "@/lib/rpk-penanda";
import PopPenanda, { IkonPenanda, usePenanda, type HitungPenanda } from "./PenandaKolom";
import SaringKolom, { lolosSaring, type Saring } from "./SaringKolom";

const TINGGI = 36, KEPALA = 48, LEBAR_NO = 52, CADANGAN = 8;
type Titik = { r: number; c: number };
type Ubah = { a: string; k: string; v: Sel };
type Status = "semua" | "belum" | "lengkap";

/**
 * Lembar rencana cabang, dipakai seperti Google Sheets: pilih sel, ketik,
 * tempel, tarik ke bawah, urungkan. Hanya baris yang terlihat yang digambar,
 * jadi ribuan kontrak tetap ringan. Isian tersimpan sendiri per sel.
 */
export default function RpkClient({ awal, saya, bolehIsi, pilihan, nasional, kelompok, rpk }: {
  awal: LembarRpk; saya: string; bolehIsi: boolean; pilihan: string[]; nasional: boolean; kelompok: RpkRingkas[]; rpk: string;
}) {
  const { baris, medan, hariIni } = awal;
  // Kolom menurut pengaturan, lalu yang tidak disembunyikan di perangkat ini. Filter,
  // pencarian, status lengkap, dan Excel tetap memakai semuanya.
  const kategori = useMemo(() => kategoriPenanda(awal.tampilan), [awal.tampilan]);
  // Kolom yang punya penanda dilebarkan supaya namanya tidak terpotong ikonnya.
  const semuaKolom = useMemo(() => awal.kolom.filter((k) => k.tampil).map((k) => kategori[k.kode] ? { ...k, lebar: Math.max(k.lebar, 190) } : k), [awal.kolom, kategori]);
  const [sembunyi, setSembunyi] = useSembunyi();
  const kolom = useMemo(() => semuaKolom.filter((k) => k.kode === KUNCI_RPK || !sembunyi.has(k.kode)), [semuaKolom, sembunyi]);
  const wajib = useMemo(() => semuaKolom.filter((k) => k.asal === "isian" && k.wajib), [semuaKolom]);

  // Kolom wajib tiap kontrak mengikuti RPK-nya; kombinasinya sedikit, jadi disusun sekali.
  const rpkDari = useMemo(() => {
    const m = new Map<number, { id: number[]; wajib: KolomRpk[] }>();
    for (const b of new Set(awal.rpkBaris)) { const id = awal.rpk.filter((_, n) => b & (1 << n)).map((g) => g.id); m.set(b, { id, wajib: wajibUntuk(wajib, id) }); }
    return (r: number) => m.get(awal.rpkBaris[r])!;
  }, [awal, wajib]);
  const luar = (r: number, k: KolomRpk) => k.asal === "isian" && !berlaku(k, rpkDari(r).id);

  const [isian, setIsian] = useState<Record<string, IsianRpk>>(awal.isian);
  const kini = useRef(isian); kini.current = isian;
  const [saring, setSaring] = useState<Record<string, Saring>>({});
  const [urut, setUrut] = useState<{ kode: string; turun: boolean } | null>(null);
  // Objek baru setiap dipilih, jadi memilih kategori yang sama menyaring ulang.
  const [tanda, setTanda] = useState<{ kolom: string; kode: KodePenanda } | null>(null);
  const pop = usePenanda();
  const [cari, setCari] = useState("");
  const [status, setStatus] = useState<Status>("semua");
  const [aktif, setAktif] = useState<Titik>({ r: 0, c: 0 });
  const [ujung, setUjung] = useState<Titik>({ r: 0, c: 0 });
  const [sunting, setSunting] = useState<{ kotak: DOMRect; awal: string | null } | null>(null);
  const [bukaSaring, setBukaSaring] = useState<{ kode: string; kotak: DOMRect } | null>(null);
  const [isiSampai, setIsiSampai] = useState<number | null>(null);
  const [gulir, setGulir] = useState({ atas: 0, tinggi: 600, lebar: 1200 });
  const [pesan, setPesan] = useState<{ teks: string; buruk?: boolean; urung?: boolean } | null>(null);
  const [massal, setMassal] = useState(false);
  const [simpan, setSimpan] = useState<{ st: "diam" | "proses" | "ok" | "gagal"; teks?: string }>({ st: "diam" });

  const wadah = useRef<HTMLDivElement>(null);
  const seret = useRef<"pilih" | "isi" | null>(null);

  // — nilai sel —
  const letak = useMemo(() => new Map(medan.map((m, i) => [m, i])), [medan]);
  const rumus = useMemo(() => penghitung(awal.kolom, awal.jenisLoc, hariIni), [awal, hariIni]);
  const peta = useMemo(() => new Map(awal.kolom.map((k) => [k.kode, k])), [awal.kolom]);
  const nilai = useCallback((r: number, kode: string): Sel => {
    const dasar = (c: string): Sel => peta.get(c)?.asal === "isian"
      ? kini.current[baris[r][0] as string]?.nilai[c] ?? null
      : letak.has(c) ? baris[r][letak.get(c)!] : null;
    return peta.get(kode)?.asal === "rumus" ? rumus(kode, dasar) : dasar(kode);
  }, [baris, letak, peta, rumus]);
  const tampil = useCallback((r: number, k: KolomRpk) => tampilSel(nilai(r, k.kode), k.tipe), [nilai]);

  // — penanda isian yang perlu dicek —
  const periksa = useMemo(() => pemeriksa(medan, baris, hariIni, awal.tampilan), [medan, baris, hariIni, awal.tampilan]);
  const nomorBaris = useMemo(() => new Map(baris.map((b, r) => [b[0] as string, r])), [baris]);
  const hitungTanda = useMemo(() => {
    const m = new Map<string, HitungPenanda>();
    for (const k of semuaKolom) {
      if (!kategori[k.kode]) continue;
      const h: HitungPenanda = { diisi: 0, total: 0, per: {} };
      for (const a in isian) {
        const r = nomorBaris.get(a), v = isian[a].nilai[k.kode];
        if (r === undefined || (v ?? "") === "" || luar(r, k)) continue;
        h.diisi++;
        const t = periksa(r, k.kode, v);
        if (t) { h.total++; h.per[t.kode] = (h.per[t.kode] ?? 0) + 1; }
      }
      m.set(k.kode, h);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isian, semuaKolom, kategori, periksa, nomorBaris, rpkDari]);
  /** Menyaring ke satu kategori. Filter lain dilepas supaya jumlah barisnya sama dengan angka yang diklik. */
  function pilihTanda(kolomTanda: string, kode: KodePenanda) {
    pop.tutup();
    setSaring({}); setCari(""); setStatus("semua");
    setTanda({ kolom: kolomTanda, kode });
    const c = kolom.findIndex((k) => k.kode === kolomTanda);
    if (c >= 0) { setAktif({ r: 0, c }); setUjung({ r: 0, c }); }
    fokus();
  }

  /**
   * Baris yang lolos saringan. Sengaja tidak ikut dihitung ulang saat sel
   * diisi, supaya baris yang sedang dikerjakan tidak melompat atau hilang.
   */
  const lolos = useCallback((kecuali?: string) => {
    const kata = cari.trim().toLowerCase();
    const aktifSaring = semuaKolom.filter((k) => saring[k.kode] && k.kode !== kecuali);
    const hasil: number[] = [], kolomTanda = tanda && semuaKolom.find((k) => k.kode === tanda.kolom);
    for (let r = 0; r < baris.length; r++) {
      if (status !== "semua" && (statusIsian(rpkDari(r).wajib, kini.current[baris[r][0] as string]?.nilai) === "lengkap") !== (status === "lengkap")) continue;
      if (kolomTanda && (luar(r, kolomTanda) || periksa(r, kolomTanda.kode, kini.current[baris[r][0] as string]?.nilai[kolomTanda.kode])?.kode !== tanda!.kode)) continue;
      if (!aktifSaring.every((k) => lolosSaring(saring[k.kode], nilai(r, k.kode), tampil(r, k)))) continue;
      if (kata && !semuaKolom.some((k) => tampil(r, k).toLowerCase().includes(kata))) continue;
      hasil.push(r);
    }
    return hasil;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris, cari, semuaKolom, nilai, saring, tanda, periksa, status, tampil, rpkDari]);

  const daftar = useMemo(() => {
    const hasil = lolos();
    const k = urut && semuaKolom.find((x) => x.kode === urut.kode);
    if (!k) return hasil;
    const kunci = new Map(hasil.map((r) => [r, nilai(r, k.kode)]));
    const nomor = (v: Sel) => berangka(k.tipe) && v !== null ? Number(v) : NaN;
    return hasil.sort((x, y) => {
      const a = kunci.get(x) ?? "", b = kunci.get(y) ?? "";
      // Yang kosong selalu di bawah, ke arah mana pun diurutkan.
      if (a === "" || b === "") return a === b ? x - y : a === "" ? 1 : -1;
      const m = nomor(a), n = nomor(b);
      const d = !Number.isNaN(m) && !Number.isNaN(n) ? m - n : String(a).localeCompare(String(b), "id", { numeric: true });
      return (urut!.turun ? -d : d) || x - y;
    });
  }, [lolos, urut, semuaKolom, nilai]);

  useEffect(() => { setAktif((a) => ({ r: 0, c: a.c })); setUjung((a) => ({ r: 0, c: a.c })); wadah.current?.scrollTo({ top: 0 }); }, [saring, tanda, urut, cari, status]);

  const lengkap = useMemo(() => baris.filter((b, r) => statusIsian(rpkDari(r).wajib, isian[b[0] as string]?.nilai) === "lengkap").length, [baris, isian, rpkDari]);

  /** Excel berisi baris dan urutan yang sedang tampil, termasuk isian yang baru diketik. */
  const buatExcel = () => {
    function* isi() {
      for (let i = 0; i < daftar.length; i += 500) yield daftar.slice(i, i + 500).map((r): Sel[] => {
        const x = kini.current[baris[r][0] as string];
        return [...semuaKolom.map((k) => nilai(r, k.kode)), NAMA_STATUS[statusIsian(rpkDari(r).wajib, x?.nilai)], x?.oleh ?? null, x?.pada ?? null];
      });
    }
    const alir = alirkanExcel({ nama: `RPK ${awal.cabang}`, beku: awal.beku, isi: isi(),
      kolom: [...semuaKolom.map((k) => ({ label: k.label, lebar: k.lebar, tipe: k.tipe, isian: k.asal === "isian" })), ...KOLOM_JEJAK] });
    return new Response(alir, { headers: { "content-type": TIPE_XLSX } }).blob();
  };

  // — simpan otomatis —
  const antre = useRef(new Map<string, Ubah>());
  const jam = useRef<ReturnType<typeof setTimeout>>(undefined);
  const kirimJalan = useRef(false);
  const sejak = useRef(awal.waktu);

  const kirim = useCallback(async () => {
    clearTimeout(jam.current);
    if (kirimJalan.current || !antre.current.size) return;
    kirimJalan.current = true;
    const bawa = [...antre.current].slice(0, 5000);
    bawa.forEach(([k]) => antre.current.delete(k));
    setSimpan({ st: "proses" });
    // Yang gagal dikembalikan ke antrean, kecuali selnya sudah diisi lagi.
    const kembalikan = () => bawa.forEach(([k, u]) => { if (!antre.current.has(k)) antre.current.set(k, u); });
    try {
      const res = await fetch("/api/rpk", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ periode: awal.periode, sel: bawa.map(([, u]) => u) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { kembalikan(); setSimpan({ st: "gagal", teks: j.error ?? "Gagal menyimpan." }); return; }
      if (j.ditolak?.length) {
        setPesan({ teks: j.ditolak.length === 1 ? j.ditolak[0].pesan : `${j.ditolak.length} sel tidak tersimpan. ${j.ditolak[0].pesan}`, buruk: true });
        setIsian((s) => {
          const n = { ...s };
          for (const d of j.ditolak) if (n[d.a] && !antre.current.has(d.a + "|" + d.k)) n[d.a] = { ...n[d.a], nilai: { ...n[d.a].nilai, [d.k]: null } };
          return n;
        });
      }
      setSimpan({ st: "ok", teks: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) });
    } catch { kembalikan(); setSimpan({ st: "gagal", teks: "Koneksi terputus." }); }
    finally {
      kirimJalan.current = false;
      if (antre.current.size) jam.current = setTimeout(kirim, bawa.length === 5000 ? 0 : 5000);
    }
  }, [awal.periode]);

  useEffect(() => {
    const cegah = (e: BeforeUnloadEvent) => { if (antre.current.size || kirimJalan.current) { kirim(); e.preventDefault(); } };
    window.addEventListener("beforeunload", cegah);
    return () => { window.removeEventListener("beforeunload", cegah); kirim(); };
  }, [kirim]);

  /** Pindah cabang atau RPK sesudah isian terkirim, supaya lembar berikutnya sudah memuatnya. */
  async function buka(cabang: string, pilih: string) {
    for (let n = 0; n < 100 && kirimJalan.current; n++) await new Promise((r) => setTimeout(r, 100));
    await kirim();
    if (antre.current.size) { setPesan({ teks: "Isian terakhir belum tersimpan. Periksa koneksi, lalu coba lagi.", buruk: true }); return; }
    // Dimuat penuh: router.push ke halaman yang sama kadang berhenti sebelum layarnya berganti.
    window.location.assign("/rpk?" + new URLSearchParams({ ...(bolehIsi ? { tampil: "cabang" } : { cabang }), ...(pilih && { rpk: pilih }) }));
  }

  // Isian BCH lain di cabang yang sama diambil tiap menit selama layar terlihat.
  useEffect(() => {
    let hidup = true;
    const ambil = async () => {
      if (document.hidden || antre.current.size || kirimJalan.current) return;
      const j = await fetch(`/api/rpk?${new URLSearchParams({ sejak: sejak.current, cabang: awal.cabang })}`, { cache: "no-store" })
        .then((r) => r.ok ? r.json() : null).catch(() => null);
      if (!hidup || !j) return;
      if (j.periode !== awal.periode) { setPesan({ teks: "Bulan sudah berganti. Muat ulang halaman untuk mengisi rencana bulan ini.", buruk: true }); return; }
      sejak.current = j.waktu;
      if (Object.keys(j.isian).length) setIsian((s) => {
        const n = { ...s };
        for (const [a, x] of Object.entries(j.isian as Record<string, IsianRpk>)) {
          const jaga = Object.fromEntries([...antre.current.values()].filter((u) => u.a === a).map((u) => [u.k, u.v]));
          n[a] = { ...x, nilai: { ...x.nilai, ...jaga } };
        }
        return n;
      });
    };
    const t = setInterval(ambil, 60000);
    document.addEventListener("visibilitychange", ambil);
    return () => { hidup = false; clearInterval(t); document.removeEventListener("visibilitychange", ambil); };
  }, [awal.cabang, awal.periode]);

  // — mengubah sel, dengan urungkan/ulangi —
  const riwayat = useRef<{ mundur: Ubah[][]; maju: Ubah[][] }>({ mundur: [], maju: [] });
  const pasang = useCallback((ubah: Ubah[]) => {
    const balik: Ubah[] = [];
    const n = { ...kini.current };
    for (const u of ubah) {
      const lama = n[u.a]?.nilai[u.k] ?? null;
      if (lama === u.v) continue;
      balik.push({ ...u, v: lama });
      n[u.a] = { oleh: saya, pada: new Date().toISOString(), nilai: { ...n[u.a]?.nilai, [u.k]: u.v } };
      antre.current.set(u.a + "|" + u.k, u);
    }
    if (!balik.length) return balik;
    kini.current = n;
    setIsian(n);
    clearTimeout(jam.current);
    jam.current = setTimeout(kirim, 700);
    return balik.reverse();
  }, [kirim, saya]);

  const khusus = (k: KolomRpk) => `${k.label} hanya untuk RPK ${awal.rpk.filter((g) => k.di?.includes(g.id)).map((g) => g.nama).join(", ")}.`;

  /** Mengisi beberapa sel sekaligus; yang tidak sah dilewati dan diberitahukan. */
  const isi = useCallback((sel: { r: number; k: KolomRpk; teks: string }[]) => {
    if (!bolehIsi) return;
    const ubah: Ubah[] = [], salah: string[] = [];
    let terkunci = 0, lain: KolomRpk | null = null;
    for (const s of sel) {
      if (s.k.asal !== "isian") { terkunci++; continue; }
      if (luar(s.r, s.k)) { if (s.teks) lain = s.k; continue; }
      const h = bacaIsian(s.k, s.teks, hariIni);
      if (h.ok) ubah.push({ a: baris[s.r][0] as string, k: s.k.kode, v: h.nilai }); else salah.push(h.pesan);
    }
    const balik = pasang(ubah);
    if (balik.length) { riwayat.current.mundur.push(balik); riwayat.current.mundur.splice(0, riwayat.current.mundur.length - 100); riwayat.current.maju = []; }
    if (salah.length) setPesan({ teks: salah.length === 1 ? salah[0] : `${salah.length} sel dilewati. ${salah[0]}`, buruk: true });
    else if (lain) setPesan({ teks: khusus(lain), buruk: true });
    else if (terkunci) setPesan({ teks: "Kolom dari LOC dan rumus tidak bisa diubah.", buruk: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baris, bolehIsi, hariIni, pasang, rpkDari]);

  function urungkan(ke: "mundur" | "maju") {
    const x = riwayat.current[ke].pop();
    if (x) riwayat.current[ke === "mundur" ? "maju" : "mundur"].push(pasang(x));
  }

  function isiMassal(sel: { r: number; k: string; v: Sel }[], kontrak: number) {
    setMassal(false);
    const balik = pasang(sel.map((s) => ({ a: baris[s.r][0] as string, k: s.k, v: s.v })));
    if (balik.length) { riwayat.current.mundur.push(balik); riwayat.current.maju = []; }
    setPesan({ teks: `${kontrak.toLocaleString("id-ID")} kontrak diisi.`, urung: true });
    fokus();
  }
  /** Mengganti kolom yang tampil; pilihan sel dikembalikan ke kolom pertama karena nomor kolomnya berubah. */
  const aturTampil = (s: Set<string>) => { setSunting(null); setAktif((a) => ({ r: a.r, c: 0 })); setUjung((a) => ({ r: a.r, c: 0 })); setSembunyi(s); };

  useEffect(() => { if (!pesan) return; const t = setTimeout(() => setPesan(null), pesan.urung ? 12000 : 6000); return () => clearTimeout(t); }, [pesan]);

  // — ukuran dan posisi —
  const kiri = useMemo(() => { let x = LEBAR_NO; return kolom.map((k) => { const y = x; x += k.lebar; return y; }); }, [kolom]);
  const lebarTotal = LEBAR_NO + kolom.reduce((a, k) => a + k.lebar, 0);
  const templat = `${LEBAR_NO}px ${kolom.map((k) => k.lebar + "px").join(" ")}`;
  const beku = kolomBeku(kolom, semuaKolom.slice(0, awal.beku).filter((k) => kolom.includes(k)).length, gulir.lebar);
  const lebarBeku = LEBAR_NO + kolom.slice(0, beku).reduce((a, k) => a + k.lebar, 0);
  const kelasBeku = (c: number) => c < beku ? (c === beku - 1 ? " beku batas" : " beku") : "";
  const gayaBeku = (c: number) => c < beku ? { left: kiri[c] } : undefined;

  useLayoutEffect(() => {
    const ukur = () => {
      const w = wadah.current;
      if (!w) return;
      w.style.height = Math.max(320, window.innerHeight - (w.getBoundingClientRect().top + window.scrollY) - 20) + "px";
      setGulir((g) => ({ atas: w.scrollTop, tinggi: w.clientHeight || g.tinggi, lebar: w.clientWidth || g.lebar }));
    };
    ukur();
    const o = new ResizeObserver(ukur);
    if (wadah.current?.previousElementSibling) o.observe(wadah.current.previousElementSibling);
    window.addEventListener("resize", ukur);
    return () => { o.disconnect(); window.removeEventListener("resize", ukur); };
  }, []);

  function tengok({ r, c }: Titik) {
    const w = wadah.current;
    if (!w) return;
    const atas = r * TINGGI, x = kiri[c] ?? 0, lebar = kolom[c]?.lebar ?? 0, bekuX = lebarBeku;
    if (atas < w.scrollTop) w.scrollTop = atas;
    else if (atas + TINGGI > w.scrollTop + w.clientHeight - KEPALA) w.scrollTop = atas + TINGGI - w.clientHeight + KEPALA;
    if (c < beku) return;
    if (x < w.scrollLeft + bekuX) w.scrollLeft = x - bekuX;
    else if (x + lebar > w.scrollLeft + w.clientWidth) w.scrollLeft = Math.min(x - bekuX, x + lebar - w.clientWidth);
  }
  const batasi = (t: Titik): Titik => ({ r: Math.max(0, Math.min(daftar.length - 1, t.r)), c: Math.max(0, Math.min(kolom.length - 1, t.c)) });
  function pindah(t: Titik, luas = false) {
    const b = batasi(t);
    if (!luas) setAktif(b);
    setUjung(b);
    tengok(b);
  }

  const kotak = { r1: Math.min(aktif.r, ujung.r), r2: Math.max(aktif.r, ujung.r), c1: Math.min(aktif.c, ujung.c), c2: Math.max(aktif.c, ujung.c) };
  const idSel = (r: number, c: number) => `rpk-${r}-${c}`;

  function mulaiSunting(t: Titik, teks: string | null = null) {
    const k = kolom[t.c];
    if (!bolehIsi || !k || daftar[t.r] === undefined) return;
    if (k.asal !== "isian") { if (teks !== null) setPesan({ teks: "Kolom dari LOC dan rumus tidak bisa diubah.", buruk: true }); return; }
    if (luar(daftar[t.r], k)) { setPesan({ teks: khusus(k), buruk: true }); return; }
    tengok(t);
    const el = document.getElementById(idSel(t.r, t.c));
    if (el) setSunting({ kotak: el.getBoundingClientRect(), awal: teks });
  }
  const fokus = () => wadah.current?.focus({ preventScroll: true });
  function selesai(teks: string | null, arah: "bawah" | "kanan" | "kiri" | "diam") {
    setSunting(null);
    if (teks !== null) isi([{ r: daftar[aktif.r], k: kolom[aktif.c], teks }]);
    if (arah === "bawah") pindah({ r: aktif.r + 1, c: aktif.c });
    if (arah === "kanan") pindah({ r: aktif.r, c: aktif.c + 1 });
    if (arah === "kiri") pindah({ r: aktif.r, c: aktif.c - 1 });
    if (teks === null || arah !== "diam") fokus();
  }

  /** Sel dalam pilihan, atau baris sasaran saat menarik gagang isi. */
  const selKotak = (r1: number, r2: number, c1: number, c2: number, teks: (dr: number, dc: number) => string) => {
    const s: { r: number; k: KolomRpk; teks: string }[] = [];
    for (let r = r1; r <= Math.min(r2, daftar.length - 1); r++)
      for (let c = c1; c <= Math.min(c2, kolom.length - 1); c++) s.push({ r: daftar[r], k: kolom[c], teks: teks(r - r1, c - c1) });
    return s;
  };
  const asli = (r: number, c: number) => String(nilai(daftar[r], kolom[c].kode) ?? "");

  function tombol(e: React.KeyboardEvent) {
    // Tombol di kepala kolom memakai Enter dan Spasi untuk dirinya sendiri.
    if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).closest(".rpk-kol button")) return;
    if (sunting || !daftar.length) return;
    const cmd = e.ctrlKey || e.metaKey, h = Math.max(1, Math.floor((gulir.tinggi - KEPALA) / TINGGI) - 1);
    const dari = e.shiftKey ? ujung : aktif;
    const arah: Record<string, Titik> = {
      ArrowDown: { r: cmd ? daftar.length : dari.r + 1, c: dari.c }, ArrowUp: { r: cmd ? 0 : dari.r - 1, c: dari.c },
      ArrowRight: { r: dari.r, c: cmd ? kolom.length : dari.c + 1 }, ArrowLeft: { r: dari.r, c: cmd ? 0 : dari.c - 1 },
      PageDown: { r: dari.r + h, c: dari.c }, PageUp: { r: dari.r - h, c: dari.c },
      Home: { r: cmd ? 0 : dari.r, c: 0 }, End: { r: cmd ? daftar.length : dari.r, c: kolom.length },
    };
    const ya = (f: () => void) => { e.preventDefault(); f(); };
    if (arah[e.key]) return ya(() => pindah(arah[e.key], e.shiftKey));
    if (e.key === "Tab") {
      // Di ujung lembar, Tab keluar dari tabel supaya papan ketik tidak terjebak.
      const c = aktif.c + (e.shiftKey ? -1 : 1);
      if (c >= 0 && c < kolom.length) ya(() => pindah({ r: aktif.r, c }));
      return;
    }
    if (e.key === "Enter" || e.key === "F2") return ya(() => mulaiSunting(aktif));
    if (e.key === "Delete" || e.key === "Backspace") return ya(() => isi(selKotak(kotak.r1, kotak.r2, kotak.c1, kotak.c2, () => "").filter((s) => s.k.asal === "isian")));
    if (cmd) {
      const t = e.key.toLowerCase();
      if (t === "z") return ya(() => urungkan(e.shiftKey ? "maju" : "mundur"));
      if (t === "y") return ya(() => urungkan("maju"));
      if (t === "a") return ya(() => { setAktif({ r: 0, c: 0 }); setUjung({ r: daftar.length - 1, c: kolom.length - 1 }); });
      if (t === "d" && kotak.r2 > kotak.r1) return ya(() => isi(selKotak(kotak.r1 + 1, kotak.r2, kotak.c1, kotak.c2, (_, dc) => asli(kotak.r1, kotak.c1 + dc)).filter((s) => s.k.asal === "isian")));
      return;
    }
    if (e.key.length === 1 && !e.altKey) ya(() => mulaiSunting(aktif, e.key));
  }

  function salin(e: React.ClipboardEvent) {
    if (sunting || !daftar.length) return;
    e.preventDefault();
    const t: string[][] = [];
    for (let r = kotak.r1; r <= kotak.r2; r++) t.push(kolom.slice(kotak.c1, kotak.c2 + 1).map((k) => tampil(daftar[r], k)));
    e.clipboardData.setData("text/plain", susunSalin(t));
  }
  function tempel(e: React.ClipboardEvent) {
    if (sunting || !daftar.length) return;
    e.preventDefault();
    const t = uraiTempel(e.clipboardData.getData("text/plain"));
    const th = t.length, tw = Math.max(...t.map((b) => b.length));
    // Seperti Sheets: isi yang lebih kecil diulang memenuhi pilihan.
    const ph = kotak.r2 - kotak.r1 + 1, pw = kotak.c2 - kotak.c1 + 1;
    const nh = ph % th === 0 ? Math.max(ph, th) : th, nw = pw % tw === 0 ? Math.max(pw, tw) : tw;
    isi(selKotak(kotak.r1, kotak.r1 + nh - 1, kotak.c1, kotak.c1 + nw - 1, (dr, dc) => t[dr % th][dc % tw] ?? ""));
    setAktif({ r: kotak.r1, c: kotak.c1 });
    setUjung(batasi({ r: kotak.r1 + nh - 1, c: kotak.c1 + nw - 1 }));
  }

  // — tetikus: klik memilih, seret meluaskan, gagang mengisi ke bawah —
  const titikDari = (e: { clientX: number; clientY: number }): Titik | null => {
    const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-sel]");
    if (!el) return null;
    const [r, c] = el.dataset.sel!.split(",").map(Number);
    return { r, c };
  };
  function tekan(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".rpk-gagang")) { seret.current = "isi"; e.preventDefault(); return; }
    const t = titikDari(e);
    if (!t) return;
    const sama = t.r === aktif.r && t.c === aktif.c && ujung.r === t.r && ujung.c === t.c;
    if (e.shiftKey) { setUjung(t); return; }
    setAktif(t); setUjung(t);
    const pilihanSel = ["pilihan", "daftar_tanggal"].includes(kolom[t.c].tipe);
    if ((sama && pilihanSel && e.pointerType === "mouse") || (e.target as HTMLElement).closest(".rpk-panah")) { e.preventDefault(); setTimeout(() => mulaiSunting(t), 0); return; }
    if (sama && e.pointerType !== "mouse") { setTimeout(() => mulaiSunting(t), 0); return; }
    if (e.pointerType === "mouse") seret.current = "pilih";
  }
  useEffect(() => {
    const gerak = (e: PointerEvent) => {
      if (!seret.current) return;
      const t = titikDari(e);
      if (!t) return;
      if (seret.current === "pilih") setUjung(t); else setIsiSampai(Math.max(t.r, kotak.r2));
    };
    const lepas = () => {
      if (seret.current === "isi" && isiSampai !== null && isiSampai > kotak.r2) {
        const n = kotak.r2 - kotak.r1 + 1;
        isi(selKotak(kotak.r2 + 1, isiSampai, kotak.c1, kotak.c2, (dr, dc) => asli(kotak.r1 + (dr % n), kotak.c1 + dc)));
        setUjung({ r: isiSampai, c: kotak.c2 }); setAktif({ r: kotak.r1, c: kotak.c1 });
      }
      seret.current = null; setIsiSampai(null);
    };
    window.addEventListener("pointermove", gerak);
    window.addEventListener("pointerup", lepas);
    return () => { window.removeEventListener("pointermove", gerak); window.removeEventListener("pointerup", lepas); };
  });

  const dariR = Math.max(0, Math.floor(gulir.atas / TINGGI) - CADANGAN);
  const sampaiR = Math.min(daftar.length, Math.ceil((gulir.atas + gulir.tinggi) / TINGGI) + CADANGAN);
  const tersaring = semuaKolom.filter((k) => saring[k.kode]);
  const adaSaring = tersaring.length > 0 || !!tanda || !!cari || status !== "semua";
  const bersihkan = () => { setSaring({}); setTanda(null); setCari(""); setStatus("semua"); };
  const gagangBoleh = bolehIsi && kolom.slice(kotak.c1, kotak.c2 + 1).every((k) => k.asal === "isian");
  const persen = baris.length ? Math.round((lengkap / baris.length) * 100) : 0;

  return (
    <>
      <div className="rpk-atas">
        <div className="rpk-kepala">
          <div>
            <h1><JudulMenu asli="Rencana Penanganan Kontrak" /></h1>
            <p>{namaPeriode(awal.periode)} · {bolehIsi ? awal.cabang : "hanya baca"}{awal.ditarikPada && <> · Data LOC {waktu(awal.ditarikPada)}</>}</p>
          </div>
          {nasional && <AlihTampilan kini="cabang" labelCabang={bolehIsi ? awal.cabang : "Per cabang"} />}
          {pilihan.length > 0 && <div className="rpk-cabang"><Pilih opsi={pilihan.map((c) => ({ nilai: c, label: c }))} nilai={awal.cabang} onPilih={(c) => buka(c, rpk)} /></div>}
          <PilihRpk kelompok={kelompok} nilai={rpk} onPilih={(v) => buka(awal.cabang, v)} />
          {bolehIsi && (
            <div className={"rpk-simpan " + simpan.st} role="status">
              {simpan.st === "proses" && "Menyimpan…"}
              {simpan.st === "ok" && <><Ikon nama="check" ukuran={15} tebal={2.4} /> Tersimpan {simpan.teks}</>}
              {simpan.st === "gagal" && <><Ikon nama="alert" ukuran={15} /> {simpan.teks} <button className="btn ghost sm" onClick={kirim}>Coba lagi</button></>}
            </div>
          )}
          <div className="rpk-progres" role="img" aria-label={`${lengkap} dari ${baris.length} kontrak lengkap`}>
            <span><b className="num">{lengkap.toLocaleString("id-ID")}</b> dari <span className="num">{baris.length.toLocaleString("id-ID")}</span> lengkap</span>
            <i><i style={{ width: persen + "%" }} /></i>
          </div>
        </div>

        <div className="rpk-alat">
          <div className="rpk-segmen" role="group" aria-label="Status pengisian">
            {([["semua", "Semua", baris.length], ["belum", "Belum lengkap", baris.length - lengkap], ["lengkap", "Lengkap", lengkap]] as const).map(([v, l, n]) => (
              <button key={v} aria-pressed={status === v} onClick={() => setStatus(v)}>{l} <span className="num">{n.toLocaleString("id-ID")}</span></button>
            ))}
          </div>
          <KotakCari nilai={cari} onUbah={setCari} lebar={260} placeholder="Cari di semua kolom" />
          {tanda && (
            <span className="rpk-chip tanda">
              <button title="Saring ulang" onClick={() => setTanda({ ...tanda })}>{kategori[tanda.kolom].find((x) => x.kode === tanda.kode)!.ringkas}</button>
              <button aria-label="Hapus filter penanda" onClick={() => setTanda(null)}>×</button>
            </span>
          )}
          {tersaring.map((k) => (
            <span className="rpk-chip" key={k.kode}>
              <button onClick={(e) => setBukaSaring({ kode: k.kode, kotak: e.currentTarget.getBoundingClientRect() })}>{k.label}</button>
              <button aria-label={`Hapus filter ${k.label}`} onClick={() => setSaring(({ [k.kode]: _, ...s }) => s)}>×</button>
            </span>
          ))}
          {adaSaring && <button className="rpk-bersih" onClick={bersihkan}>Hapus filter</button>}
          <span className="rpk-jumlah num" role="status">{daftar.length.toLocaleString("id-ID")} kontrak</span>
          {bolehIsi && <button type="button" className="rpk-unduh" disabled={!daftar.length || !semuaKolom.some((k) => k.asal === "isian")} onClick={() => setMassal(true)}><Ikon nama="pencil" ukuran={16} /> Penginputan Cepat</button>}
          <AturTampil kolom={semuaKolom} sembunyi={sembunyi} onUbah={aturTampil} />
          <Unduh jumlah={daftar.length} nama={namaBerkas("RPK", awal.cabang, kelompok.find((k) => k.id === rpk)?.nama, awal.periode.slice(0, 7))} buat={buatExcel} onGalat={(teks) => setPesan({ teks, buruk: true })} />
        </div>
      </div>

      <div className="rpk-lembar" ref={wadah} tabIndex={0} role="grid" aria-label="Rencana penanganan kontrak" aria-readonly={!bolehIsi}
           aria-rowcount={daftar.length + 1} aria-colcount={kolom.length + 1} aria-activedescendant={daftar.length ? idSel(aktif.r, aktif.c) : undefined}
           onScroll={(e) => { const w = e.currentTarget; setGulir({ atas: w.scrollTop, tinggi: w.clientHeight, lebar: w.clientWidth }); setBukaSaring(null); pop.tutup(); }}
           onKeyDown={tombol} onCopy={salin} onPaste={tempel} onPointerDown={tekan}
           onDoubleClick={(e) => { const t = titikDari(e); if (t) mulaiSunting(t); }}>
        <div className="rpk-baris kepala" role="row" aria-rowindex={1} style={{ ...gayaRumus(awal.tampilan.warnaRumus), gridTemplateColumns: templat, width: lebarTotal, height: KEPALA }}>
          <div className="rpk-no" role="columnheader" aria-label="Nomor" />
          {kolom.map((k, c) => (
            <div key={k.kode} role="columnheader" aria-colindex={c + 2} aria-sort={urut?.kode === k.kode ? (urut.turun ? "descending" : "ascending") : undefined}
                 className={"rpk-kol " + k.asal + kelasBeku(c)} style={gayaBeku(c)}>
              <span title={k.label}>{k.label}{k.asal === "isian" && k.wajib && <em title="Wajib diisi">{"\u00a0"}*</em>}</span>
              {(hitungTanda.get(k.kode)?.total ?? 0) > 0 && <IkonPenanda kode={k.kode} label={k.label} jumlah={hitungTanda.get(k.kode)!.total} terbuka={pop.buka?.kode === k.kode} aksi={pop} />}
              <button className={saring[k.kode] || urut?.kode === k.kode ? "on" : ""} aria-label={`Filter dan urutkan ${k.label}`} aria-haspopup="dialog"
                      onClick={(e) => { const kt = e.currentTarget.getBoundingClientRect(); pop.tutup(); setBukaSaring((b) => b?.kode === k.kode ? null : { kode: k.kode, kotak: kt }); }}>
                {urut?.kode === k.kode && !saring[k.kode] ? (urut.turun ? "↓" : "↑") : <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><path d="M2 4h10M4 7h6M6 10h2" /></svg>}
              </button>
            </div>
          ))}
        </div>

        <div style={{ height: daftar.length * TINGGI, width: lebarTotal, position: "relative" }} role="presentation">
          {daftar.slice(dariR, sampaiR).map((r, i) => {
            const n = dariR + i, no = baris[r][0] as string, x = isian[no], st = statusIsian(rpkDari(r).wajib, x?.nilai);
            return (
              <div key={no} className="rpk-baris" role="row" aria-rowindex={n + 2} style={{ gridTemplateColumns: templat, width: lebarTotal, height: TINGGI, top: n * TINGGI }}>
                <div className={"rpk-no " + st} role="rowheader" title={x ? `Terakhir diubah ${x.oleh}, ${waktu(x.pada)}` : undefined}>
                  {st === "lengkap" ? <><Ikon nama="check" ukuran={15} tebal={2.6} /><span className="rpk-sr">Lengkap</span></> : <span className="num">{n + 1}</span>}
                </div>
                {kolom.map((k, c) => {
                  const v = nilai(r, k.kode), t = tampilSel(v, k.tipe);
                  const pilih = n >= kotak.r1 && n <= kotak.r2 && c >= kotak.c1 && c <= kotak.c2;
                  const akanIsi = isiSampai !== null && n > kotak.r2 && n <= isiSampai && c >= kotak.c1 && c <= kotak.c2;
                  const fokusSel = n === aktif.r && c === aktif.c;
                  const lain = luar(r, k);
                  const cek = kategori[k.kode] && !lain ? periksa(r, k.kode, v) : null;
                  const daftarSel = !lain && k.asal === "isian" && (k.tipe === "pilihan" || k.tipe === "daftar_tanggal");
                  return (
                    <div key={k.kode} id={idSel(n, c)} role="gridcell" data-sel={`${n},${c}`} aria-colindex={c + 2} aria-selected={pilih}
                         aria-readonly={!bolehIsi || k.asal !== "isian" || lain} title={cek ? `${t} · ${cek.ket}` : t || (lain ? khusus(k) : undefined)}
                         className={["rpk-sel", k.asal, berangka(k.tipe) && "kanan", kelasBeku(c).trim(), pilih && "pilih", fokusSel && "fokus", akanIsi && "akan",
                           lain && "luar", cek && "cek", st === "sebagian" && rpkDari(r).wajib.includes(k) && k.asal === "isian" && t === "" && "kurang", t.startsWith("#") && k.asal === "rumus" && "galat"].filter(Boolean).join(" ")}
                         style={gayaBeku(c)}>
                      <span className={daftarSel && t ? "rpk-pil" : undefined}>{t}</span>
                      {daftarSel && bolehIsi && <span className="rpk-panah" aria-hidden><Ikon nama="chevronDown" ukuran={14} tebal={2.2} /></span>}
                      {gagangBoleh && n === kotak.r2 && c === kotak.c2 && <span className="rpk-gagang" aria-hidden />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {!daftar.length && (
          <div className="rpk-kosong">
            <b>{baris.length ? "Tidak ada kontrak yang cocok" : "Belum ada kontrak untuk direncanakan"}</b>
            {baris.length > 0 && <button className="btn ghost sm" onClick={bersihkan}>Hapus filter</button>}
          </div>
        )}
      </div>

      {sunting && kolom[aktif.c] && daftar[aktif.r] !== undefined && (
        <Editor key={`${aktif.r},${aktif.c}`} kolom={kolom[aktif.c]} kotak={sunting.kotak} awalan={sunting.awal} opsi={opsiIsian(kolom[aktif.c], hariIni)}
                nilai={nilai(daftar[aktif.r], kolom[aktif.c].kode)} hariIni={hariIni} onSelesai={selesai} />
      )}
      {bukaSaring && (() => {
        const k = semuaKolom.find((x) => x.kode === bukaSaring.kode)!;
        return <SaringKolom key={k.kode} kolom={k} kotak={bukaSaring.kotak} nilai={saring[k.kode]} arah={urut?.kode === k.kode ? (urut.turun ? "turun" : "naik") : null}
          baris={lolos(k.kode).map((r) => ({ v: nilai(r, k.kode), t: tampil(r, k) }))}
          onUrut={(a) => { setUrut(a ? { kode: k.kode, turun: a === "turun" } : null); setBukaSaring(null); fokus(); }}
          onTerap={(s) => { setSaring(({ [k.kode]: _, ...x }) => s ? { ...x, [k.kode]: s } : x); setBukaSaring(null); fokus(); }}
          onTutup={() => { setBukaSaring(null); fokus(); }} />;
      })()}
      {pop.buka && (hitungTanda.get(pop.buka.kode)?.total ?? 0) > 0 && (
        <PopPenanda label={peta.get(pop.buka.kode)!.label} buka={pop.buka} kategori={kategori[pop.buka.kode]} hitung={hitungTanda.get(pop.buka.kode)!} aksi={pop}
          aktif={tanda?.kolom === pop.buka.kode ? tanda.kode : null} onPilih={(kode) => pilihTanda(pop.buka!.kode, kode)} />
      )}
      {massal && <IsiMassal kolom={semuaKolom.filter((k) => k.asal === "isian")} baris={daftar} hariIni={hariIni} disaring={adaSaring} nilai={nilai}
        boleh={(r, k) => !luar(r, k)} onIsi={isiMassal} onTutup={() => setMassal(false)} />}
      {pesan && <div className={"rpk-pesan" + (pesan.buruk ? " buruk" : "")} role="alert"><span>{pesan.teks}</span>{pesan.urung && <button className="urung" onClick={() => { urungkan("mundur"); setPesan(null); }}>Urungkan</button>}<button aria-label="Tutup pesan" onClick={() => setPesan(null)}>×</button></div>}
    </>
  );
}
